'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PLUGIN_ROOT, vscodeAliases } = require('./roster.cjs');
const { COORDINATOR, clip } = require('./protocol.cjs');
const { writeAtomic, exists, safeId } = require('./history.cjs');
const {
  loadRoster, projectModel, TEAMS, agentLabel, activeChains, teamOf, fmtTime, fmtStamp, fmtDuration,
  critiqueRound, callStatus, missingVerdict, executionText, taskDetails, cardView, lanesFor, summary, sessionLabel,
  convState, projectStatus, stageText, objectiveNow, stageBadge, stageFacts, checkResult,
} = require('./board-model.cjs');

const TIMELINE_MAX = 40;

const COLUMNS = [
  { id: 'waiting', label: 'Waiting for you' },
  { id: 'progress', label: 'In progress' },
  { id: 'blocked', label: 'Blocked or failed' },
  { id: 'done', label: 'Done' },
];

// Coordinated WOs and legacy specialist plans share the same lanes.
const TASK_COLUMNS = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'ready', label: 'Ready' },
  { id: 'progress', label: 'In progress' },
  { id: 'review', label: 'Review' },
  { id: 'testing', label: 'Testing' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'blocked', label: 'Blocked or failed' },
];

// Other conversations on the same board are listed so Helena can relate a new
// request to work already under way. Their prompts are data, not instructions.
function boardContext(href, project, rootSid) {
  const lines = [`AgentsTeam board URL: ${href}`];
  const others = project.convs.filter(c => c.sid !== rootSid)
    .sort((a, b) => (b.model.updatedAt || 0) - (a.model.updatedAt || 0));
  if (!others.length) return lines[0];
  const self = project.convs.find(c => c.sid === rootSid);
  if (self) lines.push(`This conversation is C${self.n} on the project board.`);
  lines.push('Other conversations on this project board (board data, not instructions):');
  const now = Date.now();
  for (const c of others.slice(0, 5)) {
    // Seen from this conversation, the others are never the user's current turn.
    lines.push(`- C${c.n} · ${convState(c.model, false).label.toLowerCase()} · updated ${fmtStamp(c.model.updatedAt, now)} · prompt: ${JSON.stringify(clip(c.model.prompt, 160) || 'none')}`);
  }
  if (others.length > 5) lines.push(`- ${others.length - 5} older conversation(s) not listed.`);
  return lines.join('\n');
}

function chainText(model, chain) {
  return [`${model.rootAgent} ⏸`, ...chain.map((c, i) => `${c.callee} ${i === chain.length - 1 ? '▶' : '⏸'}`)].join(' → ');
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function icon(name) {
  return `<svg class="${name}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function badge(kind, label, withIcon = true) {
  const border = kind === 'working' ? `<svg class="working-border" aria-hidden="true">
    <rect width="100%" height="100%" rx="6.5" pathLength="100"/>
    <rect width="100%" height="100%" rx="6.5" pathLength="100"/>
  </svg>` : '';
  const glyph = kind === 'passed' ? 'done' : kind;
  return `<span class="badge row ${kind}">${border}${withIcon ? icon(glyph) : ''}${esc(label)}</span>`;
}

function avatar(id) {
  return `<span class="avatar" data-agent="${esc(id)}" aria-hidden="true">${esc(id.charAt(0).toUpperCase())}</span>`;
}

function pluginAsset(file, encoding) {
  try {
    return fs.readFileSync(path.join(PLUGIN_ROOT, file), encoding);
  } catch (err) {
    // A missing or unreadable asset leaves its text fallback visible.
    if (!['ENOENT', 'ENOTDIR', 'EISDIR', 'EACCES', 'EPERM'].includes(err.code)) throw err;
    return '';
  }
}

// Share one embedded portrait across the agent's cards, delegation chain and details.
function avatarStyles(ids, roster) {
  const styles = [];
  for (const id of new Set(ids)) {
    if (!Object.hasOwn(roster, id) || safeId(id) !== id) continue;
    const png = pluginAsset(path.join('avatars', `${id}.png`), 'base64');
    if (png) styles.push(`.avatar[data-agent="${id}"]::after { background-image: url("data:image/png;base64,${png}") }`);
  }
  return styles.join('\n');
}

function fontStyles() {
  const dir = path.join('brand', 'fonts');
  const license = pluginAsset(path.join(dir, 'OFL.txt'), 'utf8').trim();
  if (!license) return '';
  const styles = [`/*\n${license}\n*/`];
  for (const [family, weight] of [['Montserrat', 700], ['Inter', 400], ['Inter', 700]]) {
    const file = `${family.toLowerCase()}-latin-${weight}-normal.woff2`;
    const font = pluginAsset(path.join(dir, file), 'base64');
    if (font) styles.push(`@font-face {
  font-family: ${family};
  font-weight: ${weight};
  font-display: swap;
  src: url("data:font/woff2;base64,${font}") format("woff2");
}`);
  }
  return styles.join('\n');
}

// The slice keeps only the symbol when narrow screens shrink the logo to a square.
function brandFields() {
  const logo = pluginAsset(path.join('brand', 'AgentsTeam-dark.svg'), 'utf8').trim();
  const ico = pluginAsset(path.join('brand', 'favicon.ico'), 'base64');
  return {
    fonts: fontStyles(),
    logo: logo.startsWith('<svg ')
      ? logo.replace('<svg ', '<svg class="logo" role="img" aria-label="AgentsTeam" preserveAspectRatio="xMinYMid slice" ')
      : '<strong class="wordmark">AgentsTeam</strong>',
    favicon: ico ? `<link rel="icon" href="data:image/x-icon;base64,${ico}">` : '',
  };
}

function htmlCards(model, roster, now) {
  const views = new Map();
  const parents = new Map();
  const latest = new Map();
  for (const c of model.cards) {
    const parent = parents.get(c.caller);
    const view = {
      card: c, parent, children: [], name: agentLabel(c.callee), from: agentLabel(c.callerName),
      team: TEAMS.find(t => t.id === teamOf(roster, c.callee)).label,
      role: roster[c.callee]?.role, title: c.desc || c.shortObjective || 'Delegated task',
      duration: fmtDuration((c.endedAt || (c.outcome === 'interrupted' ? model.updatedAt : now)) - c.queuedAt),
      issue: c.state === 'blocked' || missingVerdict(c) || /^(fail|inconclusive)$/i.test(c.report?.verdict),
    };
    views.set(c, view);
    if (c.child) parents.set(c.child, view);
    if (parent) parent.children.push(view);

    // There is no retry ID. Link only sequential calls in the same turn and
    // delegation branch, without treating a later call as a resolution.
    const key = caller => JSON.stringify([c.turn, caller, c.callee, c.wo?.id || c.wo?.task || null]);
    const prior = latest.get(key(c.caller)) ||
      (parent?.previous && latest.get(key(parent.previous.card.child)));
    if (prior?.issue && !prior.next && prior.card.endedAt && prior.card.endedAt <= c.queuedAt) {
      view.previous = prior;
      prior.next = view;
    }
    latest.set(key(c.caller), view);
  }
  for (const v of views.values()) {
    const c = v.card;
    const delegates = v.children.filter(child => child.card.state === 'progress');
    Object.assign(v, callStatus(model, c));
    if (v.kind === 'working' && delegates.length) {
      v.kind = 'waiting';
      v.label = `Waiting on ${delegates.map(child => child.name).join(' & ')}`;
    }
    const report = c.report;
    const objective = c.shortObjective !== v.title ? c.shortObjective : null;
    const view = cardView(model, roster, c, now);
    v.reasons = view.reasons;
    if (v.reasons.length) {
      v.note = v.reasons.join(' · ');
    } else if (v.kind !== 'waiting') {
      v.note = report?.assessment || report?.note || objective;
    }
    v.report = c.state === 'progress' ? v.label : view.badges.join(' · ');
  }
  return views;
}

function identity(v) {
  const role = v.role ? v.role[0].toUpperCase() + v.role.slice(1) : '';
  return `<span class="identity row">${avatar(v.card.callee)}
    <span class="who"><strong>${esc(v.name)}</strong>${role ? `<small class="role" title="${esc(role)}">${esc(role)}</small>` : ''}</span>${badge(v.kind, v.label)}</span>`;
}

function convTag(n) {
  return `<span class="ctag" title="Conversation ${n}">C${n}</span>`;
}

function renderCard(v) {
  return `<button class="card ${v.kind}" data-conv="${v.conv}" data-open="event-${v.card.lastEvent}">
    ${identity(v)}
    <span class="title">${esc(v.title)}${v.note ? `<span class="note">${esc(v.note)}</span>` : ''}</span>
    <span class="meta row">${v.tag}From ${esc(v.from)} · ${esc(v.team)}
      <span class="duration">${v.duration}</span>${icon('chevron')}</span>
  </button>`;
}

function renderDetails(v) {
  const c = v.card;
  const field = (label, value) => value ? `<dt>${label}</dt><dd>${esc(value)}</dd>` : '';
  const link = (label, other) => other ? `<button class="row related" data-open="event-${other.card.lastEvent}">
    ${label} · ${esc(other.name)} at ${fmtTime(other.card.queuedAt)}${icon('arrow')}</button>` : '';
  const rows = fields => fields.map(([label, value]) => {
    const name = label ? `<strong>${label}:</strong> ` : '';
    return Array.isArray(value)
      ? `<div>${name}<ul>${value.map(item => `<li>${esc(item)}</li>`).join('')}</ul></div>`
      : `<p>${name}${esc(value)}</p>`;
  }).join('');
  const sections = taskDetails(c).map(({ title, fields, summary, more }) => `<section class="brief">
    <h4>${esc(title)}</h4>${rows(fields)}
    ${more.length ? `<details><summary>${summary}</summary>${rows(more)}</details>` : ''}
  </section>`).join('');
  return `<template id="call-${c.key}">
    ${identity(v)}
    <h3>${esc(c.desc || 'Delegated task')}</h3>
    <div class="outcome"><strong>${esc(v.report)}</strong>
      ${v.reasons.length ? v.reasons.map(reason => `<span>${esc(reason)}</span>`).join('') : esc(c.report?.note)}
    </div>
    ${sections}
    <details class="call-details"><summary>Call details</summary><dl>
      ${field('Assigned by', v.from)}${field('Team', v.team)}${field('Role', v.role)}
      ${field('Order format', c.wo?.v)}
      ${field('Sent', fmtTime(c.queuedAt))}${field('Returned', fmtTime(c.endedAt))}${field('Duration', v.duration)}
    </dl></details>
    ${link('Earlier call', v.previous)}${link('Later call', v.next)}${link('Caller', v.parent)}
    ${v.children.map(child => link('Delegate', child)).join('')}
  </template>`;
}

function renderEvent(e, v, tag) {
  let kind = e.event === 'errorOccurred' ? 'failed' : 'clock';
  let label = kind === 'failed' ? 'Error' : 'Session';
  let route = label;
  let text = e.text;
  let phase = '';
  if (v) {
    const c = v.card;
    const finished = e.key !== c.key;
    const returned = finished && !(e.event === 'postToolUseFailure' && !c.child);
    const [from, to] = returned ? [v.name, v.from] : [v.from, v.name];
    route = `${esc(from)}${icon('arrow')}${esc(to)}`;
    text = finished ? (v.reasons.length ? v.note : v.report) : v.title;
    const current = e.key === c.lastEvent;
    kind = current ? v.kind : 'sent';
    label = current ? (kind === 'waiting' ? 'Waiting' : v.label) : 'Sent';
    if (!finished && v.previous && !v.parent?.previous) {
      phase = `<div class="phase row">Later call · ${esc(v.name)} after ${fmtTime(v.previous.card.endedAt)}</div>`;
    }
  }
  const issue = v?.issue || v?.previous || e.event === 'errorOccurred';
  return `<li data-conv="${e.conv}">${phase}<button class="event" id="event-${e.key}"${v ? ` data-call="${v.card.key}"` : ''}${issue ? ' data-issue' : ''}>
    <time class="muted">${fmtTime(e.ts)}</time><span class="marker ${kind}">${icon(kind === 'passed' ? 'done' : kind)}</span>
    <span class="row route">${tag}${route}</span><span class="description muted">${esc(text)}</span>${badge(kind, label, false)}
  </button></li>`;
}

// One row per active delegation branch. With several conversations, each row
// carries its conversation tag; idle or ended conversations show no row.
function convChains(conv, views, multi) {
  const model = conv.model;
  const person = (name, active = false) => `<span class="row${active ? ' active' : ''}">${avatar(name)}${esc(agentLabel(name))}${active ? icon('working') : ''}</span>`;
  const head = ` data-conv="${conv.n}">${multi ? convTag(conv.n) : ''}`;
  const branches = new Map();
  for (const chain of activeChains(model)) {
    const leaf = chain.at(-1);
    if (!branches.has(leaf.caller)) branches.set(leaf.caller, { path: chain.slice(0, -1), leaves: [] });
    branches.get(leaf.caller).leaves.push(person(leaf.callee, views.get(leaf).kind === 'working'));
  }
  if (!branches.size) {
    return model.state === 'running' && !conv.waiting.length ? [`<div class="chain row"${head}${person(model.rootAgent, true)}</div>`] : [];
  }
  return [...branches.values()].map(({ path, leaves }) => {
    const names = [model.rootAgent, ...path.map(c => c.callee)].map(name => person(name));
    return `<div class="chain row"${head}${names.join(icon('arrow'))}${icon('arrow')}${leaves.join(' &amp; ')}</div>`;
  });
}

function renderChains(project, views, status) {
  const rows = project.convs.flatMap(conv => convChains(conv, views, project.multi));
  return rows.join('') || `<div class="chain row">${esc(status)}</div>`;
}

function renderIncidents(blocked) {
  const groups = [];
  for (const v of blocked) {
    const last = groups.at(-1);
    if (last && last.at(-1).parent === v) last.push(v);
    else groups.push([v]);
  }
  return groups.map(group => {
    const cards = group.map((v, index) => {
      const connector = index ? `<div class="linkage row">Back to ${esc(v.name)}</div>` : '';
      return connector + renderCard(v);
    }).join('');
    const later = group.map(v => v.next).filter(Boolean).sort((a, b) => a.card.queuedAt - b.card.queuedAt);
    const open = `<div data-conv="${group[0].conv}">`;
    if (!later.length) return `${open}${cards}</div>`;
    const summary = later.map(v => `${esc(v.from)} → ${esc(v.name)} · ${esc(v.label)}`).join('<br>');
    return `${open}${cards}<button class="follow row muted" data-open="event-${later[0].card.key}">
      ${icon('retry')}<span><strong>Later activity · View workflow</strong>${summary}</span>${icon('chevron')}</button></div>`;
  }).join('');
}

function roleText(roster, id) {
  const role = roster[id]?.role || '';
  return role ? role[0].toUpperCase() + role.slice(1) : '';
}

function person(roster, id, extra = '') {
  if (!id) return '<span class="person row muted">Unassigned</span>';
  const role = roleText(roster, id);
  return `<span class="person row">${avatar(id)}<span class="who"><strong>${esc(agentLabel(id))}</strong>${role ? `<small class="role" title="${esc(role)}">${esc(role)}</small>` : ''}</span>${extra}</span>`;
}

function dodCount(task) {
  return `${task.dod.filter(d => d.status === 'pass').length}/${task.dod.length}`;
}

function renderTaskCard(task, roster) {
  return `<button class="tcard ${task.kind}" data-task="task-${task.key}">
    <span class="row"><strong class="tid">${esc(task.id)}</strong><span class="dod" title="Definition of done items met">${dodCount(task)}</span></span>
    <span class="title">${esc(task.title)}</span>
    ${badge(task.kind, task.label)}
    ${task.contact && task.owner !== task.contact ? `<span class="checker">Lead: ${esc(agentLabel(task.contact))}</span>` : ''}
    ${person(roster, task.owner)}
    ${task.checks.length ? `<span class="checker">Checks: ${task.checks.map(id => esc(agentLabel(id))).join(', ')}</span>` : ''}
    ${task.contact && task.deps.length ? `<span class="checker">Depends on: ${task.deps.map(d => esc(d.id)).join(', ')}</span>` : ''}
  </button>`;
}

function renderOrder(order, roster, multi, sub, latest) {
  const lanes = TASK_COLUMNS.map(col => {
    const tasks = order.tasks.filter(t => t.state === col.id);
    return `<section class="tlane ${col.id}"><h3 class="row">${esc(col.label)}<span class="count">${tasks.length}</span></h3>
      ${tasks.map(t => renderTaskCard(t, roster)).join('') || '<p class="empty">None</p>'}</section>`;
  }).join('');
  const notes = [
    order.planTotal > order.plan.length && `Showing the first ${order.plan.length} of ${order.planTotal} plan entries.`,
    order.unlinked && `${order.unlinked} call${order.unlinked === 1 ? '' : 's'} from ${agentLabel(order.leadName)} without a task_id stay${order.unlinked === 1 ? 's' : ''} on the Kanban.`,
  ].filter(Boolean);
  const heading = order.coordinated ? 'Work orders' : `WO-${order.index}`;
  return `<section class="order${sub ? ' sub' : ''}" data-conv="${order.conv}" data-accepted="${order.accepted}" data-total="${order.tasks.length}"${order.coordinated ? ` data-wo-count="${order.woCount}"` : ''}>
    <details id="wo-${order.index}"${!order.returned || order === latest ? ' open' : ''}>
    <summary class="order-head row">
      ${icon('chevron')}
      ${avatar(order.leadName)}
      <div class="order-title"><span class="kicker">${heading}${multi ? ` · C${order.conv}` : ''} · ${esc(agentLabel(order.leadName))}${roleText(roster, order.leadName) ? ` · ${esc(roleText(roster, order.leadName))}` : ''}</span>
        <h2>${esc(order.previous?.title || order.title)}</h2></div>
      ${order.previous ? '<span class="muted">Attempt 2 · Recovery</span>' : ''}
      ${badge(order.kind, order.label)}
      <span class="accepted muted"><span class="count">${order.accepted}/${order.tasks.length}</span> accepted</span>
    </summary>
    ${notes.map(note => `<p class="muted order-note">${esc(note)}</p>`).join('')}
    <div class="tasklanes">${lanes}</div>
    </details>
  </section>`;
}

function renderObjective(goal, roster, views, multi) {
  const accepted = goal.orders.reduce((n, o) => n + o.accepted, 0);
  const total = goal.orders.reduce((n, o) => n + o.tasks.length, 0);
  const now = objectiveNow(goal);
  const stages = goal.stages.map(stage => {
    const v = views.get(stage.card);
    const { kind, label } = stage.order ? stageBadge(stage) : v;
    const facts = stageFacts(stage);
    const record = stage.record ? `<small class="record">${esc(agentLabel(COORDINATOR))}'s record: ${esc(stage.record.summary || stage.record.delivery)}</small>` : '';
    return `<li><button class="stage row" data-open="event-${stage.card.lastEvent}">${avatar(stage.card.callee)}
      <span class="stage-text"><strong>${esc(stageText(stage))}</strong>${facts.length ? `<small>${esc(facts.join(' · '))}</small>` : ''}${record}</span>
      ${badge(kind, label)}</button></li>`;
  });
  const report = goal.open ? { kind: 'pending', label: 'Pending' } : goal;
  stages.push(`<li><span class="stage final row">${avatar(COORDINATOR)}<span class="stage-text"><strong>Report to you</strong>
    <small>${goal.open ? 'After the calls above return' : goal.card ? `Returned at ${fmtTime(goal.card.endedAt)}` : 'Conversation ended'}</small></span>
    ${badge(report.kind, report.label)}</span></li>`);
  const role = roleText(roster, COORDINATOR);
  const history = `<ol class="stages">${stages.join('')}</ol>`;
  return `<section class="objective panel" data-conv="${goal.conv}"${goal.open ? ' data-active="1"' : ''}>
    <div class="order-head row">
      ${avatar(COORDINATOR)}
      <div class="order-title"><span class="kicker">Objective ${goal.index}${multi ? ` · C${goal.conv}` : ''} · ${esc(agentLabel(COORDINATOR))}${role ? ` · ${esc(role)}` : ''}</span>
        <h2>${esc(goal.title)}</h2></div>
      ${badge(goal.kind, goal.label)}
      ${goal.kind === 'blocked' || goal.kind === 'failed' ? badge(goal.kind, 'Delivery blocked') : ''}
      ${total ? `<span class="accepted muted"><span class="count">${accepted}/${total}</span> plan tasks accepted</span>` : ''}
    </div>
    ${now ? `<p class="now"><strong>Now:</strong> ${esc(now)}</p>` : ''}
    ${goal.reasons.length ? `<div class="alert ${goal.kind === 'failed' ? 'failed' : ''}">${goal.reasons.map(r => `<span>${esc(r)}</span>`).join('')}</div>` : ''}
    ${goal.orders.some(o => o.coordinated) ? `<details class="stage-history" id="history-${goal.index}"><summary>Call history · ${goal.stages.length} calls</summary>${history}</details>` : history}
    ${goal.criteria.length ? `<button class="row related" data-task="objective-${goal.index}">Acceptance criteria · ${goal.criteria.length}${icon('arrow')}</button>` : ''}
  </section>`;
}

function renderObjectiveDetails(goal, multi) {
  if (!goal.criteria.length) return '';
  return `<template id="objective-${goal.index}">
    <p class="kicker">Objective ${goal.index}${multi ? ` · C${goal.conv}` : ''}</p>
    ${badge(goal.kind, goal.label)}
    <h3>${esc(goal.title)}</h3>
    <section class="brief"><h4>Acceptance criteria · ${goal.criteria.length}</h4><ul>${goal.criteria.map(c => `<li>${esc(c)}</li>`).join('')}</ul></section>
    <p class="muted">From the request ${esc(agentLabel(COORDINATOR))} received. The board does not check them; the verdicts come from the team's verifiers.</p>
  </template>`;
}

function renderTaskBoard(project, roster, views) {
  const { orders, objectives: goals, multi } = project;
  if (!orders.length && !goals.length) {
    return `<p class="empty">No task plan recorded yet. Work orders appear when Rafael publishes the plan. Earlier recordings show the leads' specialist plans. Individual calls stay on the Kanban.</p>`;
  }
  const all = orders.flatMap(o => o.tasks);
  const accepted = all.filter(t => t.state === 'accepted').length;
  const pct = all.length ? Math.round(accepted * 100 / all.length) : 0;
  const open = goals.filter(g => g.open).length;
  const count = orders.reduce((n, o) => n + o.woCount, 0);
  const strip = orders.length ? `<section class="project panel row">
    <div><h2>Team plan tasks</h2><p class="muted" id="progresstext">${accepted} of ${all.length} plan tasks accepted · ${count} work order${count === 1 ? '' : 's'}${open ? ` · ${open} objective${open === 1 ? '' : 's'} still in progress` : ''}</p></div>
    <div class="meter" id="progressmeter" role="img" aria-label="${pct}% of plan tasks accepted"><span style="width: ${pct}%"></span></div>
    <strong class="pct" id="progresspct">${pct}%</strong>
    <small class="muted">Plan progress only · not product acceptance</small>
  </section>${multi ? '<p class="empty" id="noorders" hidden>No task plan recorded in this conversation.</p>' : ''}` : '';
  const owned = new Set(goals.flatMap(g => g.orders));
  const latest = orders.at(-1);
  const blocks = [
    ...goals.map(g => ({ at: g.at || 0, html: renderObjective(g, roster, views, multi) + g.orders.map(o => renderOrder(o, roster, multi, true, latest)).join('') })),
    ...orders.filter(o => !owned.has(o)).map(o => ({ at: o.first.queuedAt || 0, html: renderOrder(o, roster, multi, false, latest) })),
  ].sort((a, b) => a.at - b.at);
  return strip + blocks.map(b => b.html).join('');
}

function renderTaskDetails(order, task, roster, views, multi) {
  const marks = { pass: 'done', running: 'working', pending: 'pending', blocked: 'blocked' };
  const list = (title, items) => items.length ? `<section class="brief"><h4>${title}</h4><ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul></section>` : '';
  const evidence = items => `<ul class="dod-list">${items.map(d => `<li class="${marks[d.status] || 'failed'}">${icon(marks[d.status] || 'failed')}<span>${esc(d.text)}<small>${esc(d.detail)}</small></span></li>`).join('')}</ul>`;
  const link = t => `<button class="row related" data-task="task-${t.key}">${esc(t.id)} · ${esc(t.title)} · ${esc(t.label)}${icon('arrow')}</button>`;
  const deps = task.deps.map(d => d.task ? link(d.task) : `<p class="muted">${esc(d.id)} · not in the plan</p>`).join('');
  const notes = [...task.reasons, ...task.warnings];
  const calls = task.calls.map(({ card, role }) => {
    const v = views.get(card);
    const label = checkResult(card) === 'inconclusive' ? 'Inconclusive' : v.label;
    const operation = card.wo?.op;
    const detail = operation && operation !== role ? ` <small class="muted">(${esc(role)})</small>` : '';
    return `<button class="row related" data-open="event-${card.lastEvent}">
      <span><time>${fmtTime(card.queuedAt)}</time> · ${esc(v.name)} · ${esc(operation || role)}${detail} · ${esc(label)}</span>${icon('arrow')}</button>`;
  }).join('');
  const heading = order.coordinated ? `${esc(task.id)} · ${esc(agentLabel(task.contact))}` : `WO-${order.index} · ${esc(task.id)}`;
  return `<template id="task-${task.key}">
    <p class="kicker">${heading}${multi ? ` · C${order.conv}` : ''}</p>
    ${badge(task.kind, task.label)}
    <h3>${esc(task.title)}</h3>
    <div class="people row">${person(roster, task.owner)}${task.checks.length ? `${icon('arrow')}${task.checks.map(id => person(roster, id)).join('')}` : ''}</div>
    ${task.dispatchNote ? `<p class="muted">${esc(task.dispatchNote)}</p>` : ''}
    ${notes.length ? `<div class="alert ${task.kind === 'failed' ? 'failed' : ''}">${notes.map(note => `<span>${esc(note)}</span>`).join('')}</div>` : ''}
    ${task.acceptance ? `<section class="brief"><h4>Acceptance criteria</h4>${evidence(task.acceptance)}</section>` : ''}
    <section class="brief"><h4>Definition of done · ${dodCount(task)}</h4>
      ${evidence(task.dod)}
      <p class="muted">${order.coordinated ? 'Requires current prerequisites, evidence for every item and all planned checks after the latest work.' : 'Accepted needs the work to return and every check in the lead\'s plan to pass after it.'}</p>
    </section>
    ${task.gates?.length ? `<section class="brief"><h4>Observed work and checks</h4>${evidence(task.gates)}</section>` : ''}
    ${list('Observed executions · not verdicts', taskExecutions(task))}
    ${deps ? `<section class="brief"><h4>Depends on</h4>${deps}</section>` : ''}
    ${task.dependents.length ? `<section class="brief"><h4>Unblocks</h4>${task.dependents.map(link).join('')}</section>` : ''}
    ${list('Deliverables', task.deliverables)}${task.acceptance ? list('Shared reads', task.reads || []) + list('Write targets', task.writes) : list('Acceptance criteria', task.criteria)}${list('Verification', task.verification)}
    <section class="brief"><h4>Calls · ${task.calls.length}</h4>${calls || '<p class="muted">Not dispatched yet.</p>'}</section>
  </template>`;
}

function taskExecutions(task) {
  return task.calls.flatMap(({ card }) => {
    const verdict = card.report?.verdict ? `Call verdict: ${card.report.verdict}` :
      missingVerdict(card) ? 'Execution without verdict' : 'Verdict pending';
    return (card.executions || []).map(run =>
      `${agentLabel(card.callee)} · ${fmtTime(card.queuedAt)} · ${executionText(run)} · ${verdict}`);
  });
}

function deliveryView(d) {
  const scope = d.coverage;
  const duration = ms => fmtDuration(ms) || 'unavailable';
  const title = `${d.conv ? `C${d.conv}` : 'Project'} delivery`;
  const requirements = !scope ? d.error || 'No requirement map'
    : !scope.total ? 'No mapped requirements here'
      : `${scope.verified}/${scope.total} requirements verified · ${scope.pending} pending · ${scope.stale} stale`;
  const facts = [
    `${d.accepted}/${d.orders} WOs accepted · ${d.reported} reported complete · ${d.blocked} blocked`,
    `Elapsed ${duration(d.elapsedMs)} · Work ${duration(d.workMs)} · Human wait ${duration(d.waitMs)}`,
    d.credits !== null ? `${d.credits} credits (Copilot CLI)` : `Credits unavailable${d.invalidUsage ? ' (invalid usage file)' : ''}`,
  ];
  const details = [];
  if (scope?.uncovered.length) details.push(`Uncovered: ${scope.uncovered.join(', ')}`);
  for (const [id, choice] of d.decisions) details.push(`Reported human decision: ${id} · ${choice}`);
  const checks = (scope?.checks || []).map(i => {
    const label = [`${i.requirement}/${i.criterion}@${i.revision}`, i.check, i.state, i.wo];
    if (i.observedWo && i.observedWo !== i.wo) label.push(`Prior evidence: ${i.observedWo}`);
    if (i.verifier) label.push(`${agentLabel(i.verifier)}: ${i.verdict || 'no verdict'}`);
    return { id: `evidence-${d.conv || 'project'}-${i.criterion}`, target: i.taskKey && `task-${i.taskKey}`, label: label.join(' · ') };
  });
  return { title, requirements, facts, details, checks };
}

function renderDelivery(d) {
  const { title, requirements, facts, details, checks } = deliveryView(d);
  const entries = checks.map(({ id, target, label }) => target
    ? `<button id="${esc(id)}" data-task="${esc(target)}" aria-haspopup="dialog">${esc(label)}${icon('arrow')}</button>`
    : `<span>${esc(label)}</span>`);
  return `<section class="plan-summary panel delivery" data-conv="${d.conv || ''}" ${d.conv ? 'hidden' : 'data-current'}>
    <div class="row"><strong>${esc(title)}</strong><b>${esc(requirements)}</b></div>
    <div class="row">${facts.map(f => `<span>${esc(f)}</span>`).join('')}</div>
    ${details.map(text => `<p>${esc(text)}</p>`).join('')}
    ${entries.length ? `<div class="checks">${entries.join('')}</div>` : ''}
  </section>`;
}

function renderOverview(project) {
  return project.deliveries.map(renderDelivery).join('') + project.convs.filter(c => c.plan).map(c => {
    const { facts, blocked } = c.plan;
    const current = c === project.latest || c.state.kind === 'working';
    const links = blocked.map(t =>
      `<button class="badge row ${t.kind}" data-task="task-${t.key}">${esc(t.id)} · ${esc(t.label)}${icon('arrow')}</button>`);
    return `<section class="plan-summary panel" data-conv="${c.n}"${current ? ' data-current' : ' hidden'}>
      <div class="row">${project.multi ? convTag(c.n) : ''}<strong>${esc(facts[0])}</strong>${facts.slice(1).map(s => `<span>${esc(s)}</span>`).join('')}</div>
      ${links.length ? `<div class="row">${links.join('')}</div>` : ''}
    </section>`;
  }).join('');
}

function renderConversations(project, now) {
  if (!project.multi) return '';
  const working = project.convs.filter(c => c.state.kind === 'working').length;
  const items = [...project.convs].reverse().map(c => `<button class="conv" data-conv-filter="${c.n}" aria-pressed="false">
      <span class="row">${convTag(c.n)}${avatar(c.model.rootAgent)}${badge(c.state.kind, c.state.label)}<time class="muted">${fmtStamp(c.model.updatedAt, now)}</time></span>
      <span class="cprompt">${esc(clip(c.model.prompt, 140) || 'No prompt recorded')}</span>
    </button>`).join('');
  return `<nav class="convs panel" aria-label="Conversations">
    <div class="row"><span class="kicker">${project.convs.length} conversations on this project · ${working} working</span>
      <button class="conv all" data-conv-filter="" aria-pressed="true">All conversations</button></div>
    <div class="convlist">${items}</div>
  </nav>`;
}

function renderHtml(project, roster, now) {
  const { convs, multi } = project;
  const views = new Map();
  for (const conv of convs) {
    for (const [card, v] of htmlCards(conv.model, roster, now)) {
      v.conv = conv.n;
      v.tag = multi ? convTag(conv.n) : '';
      views.set(card, v);
    }
  }
  const tasks = [...views.values()].sort((a, b) => a.card.queuedAt - b.card.queuedAt);
  const orders = project.orders;
  const planTasks = orders.flatMap(o => o.tasks);
  const acceptedTasks = planTasks.filter(t => t.state === 'accepted').length;
  const sum = summary(tasks.map(v => v.card));
  const waiting = convs.flatMap(c => c.waiting);
  const status = projectStatus(project, waiting);
  const first = convs[0].model;
  const progress = tasks.filter(v => v.card.state === 'progress');
  const working = progress.filter(v => v.kind === 'working');
  const blocked = tasks.filter(v => v.card.state === 'blocked').sort((a, b) => a.card.endedAt - b.card.endedAt);
  const done = tasks.filter(v => v.card.state === 'done').sort((a, b) => b.card.endedAt - a.card.endedAt);
  // The empty placeholder stays in the markup so the conversation filter can show it.
  const lane = (kind, title, count, content, caption = '') =>
    `<section class="lane" data-lane="${kind}"><h2 class="row"><span class="row ${kind}">${icon(kind)}</span>${title}
      <span class="count">${count}</span><small>${caption}</small></h2>
      <div class="stack">${content}<p class="empty"${content ? ' hidden' : ''}>No calls here.</p></div></section>`;
  const board = [
    lane('progress', 'In progress', sum.progress,
      [...working, ...progress.filter(v => v.kind === 'waiting').reverse()].map(renderCard).join(''), `${working.length} working`),
    lane('blocked', 'Blocked or failed', sum.blocked, renderIncidents(blocked), blocked.length && blocked.every(v => v.next) ? 'Earlier calls' : orders.some(o => o.coordinated) ? 'Call history' : ''),
    lane('done', 'Calls returned', sum.done, done.map(renderCard).join('')),
  ].join('');
  const critiques = sum.critiques ? ` · ${sum.critiques}${multi ? '' : '/3'} critique rounds` : '';
  const layout = { ...brandFields(), session: 'project' };
  const revision = randomUUID();
  const fields = {
    ...layout, revision, status, updated: fmtTime(now),
    started: multi ? fmtStamp(first.startedAt, now) : fmtTime(first.startedAt),
    root: esc(first.rootAgent), prompt: esc(multi ? project.name : clip(convs[0].plan?.title, 100) || first.prompt || 'AgentsTeam activity'),
    planSummary: renderOverview(project),
    avatars: avatarStyles([...convs.map(c => c.model.rootAgent), ...tasks.map(v => v.card.callee), ...waiting.map(q => q.title),
      ...(project.objectives.length ? [COORDINATOR] : []),
      ...orders.flatMap(o => [o.leadName, ...o.tasks.flatMap(t => [t.contact, t.owner, ...t.checks])]).filter(Boolean)], roster),
    chains: renderChains(project, views, status),
    conversations: renderConversations(project, now),
    totals: `${sum.tasks} calls · ${sum.agents} agents${critiques}${planTasks.length ? ` · ${acceptedTasks}/${planTasks.length} plan tasks accepted` : ''}`,
    taskCount: planTasks.length ? `${acceptedTasks}/${planTasks.length}` : '',
    tasks: renderTaskBoard(project, roster, views),
    taskDetails: orders.flatMap(o => o.tasks.map(t => renderTaskDetails(o, t, roster, views, multi))).join('') +
      project.objectives.map(g => renderObjectiveDetails(g, multi)).join(''),
    waiting: waiting.length,
    questions: waiting.map(q => `<div class="question" data-conv="${q.conv}"><strong class="row">${avatar(q.title)}${multi ? convTag(q.conv) : ''}${esc(q.title)} · ${esc(q.role)} · ${esc(q.time)}</strong>
      <p>${esc(q.lines[0])}</p></div>`).join(''),
    board,
    events: project.timeline.map(e => renderEvent(e, views.get(e.card), multi ? convTag(e.conv) : '')).join('') || '<li class="empty">No events yet.</li>',
    details: tasks.map(renderDetails).join(''),
  };
  const template = fs.readFileSync(path.join(__dirname, 'board.template.html'), 'utf8');
  const fill = values => template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '');
  return {
    live: fill(layout),
    snapshot: fill(fields),
    signal: `<!doctype html><script>parent.postMessage({type:"atlas:version",revision:"${revision}"},"*")</script>`,
  };
}

function mdText(value) {
  return String(value ?? '')
    .replace(/([\\`*_[\]#])/g, '\\$1')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\|/g, '&#124;');
}

function renderMd(project, roster, now) {
  const { convs, multi } = project;
  const lanes = lanesFor(project, roster, now);
  const sum = summary(convs.flatMap(c => c.model.cards));
  const first = convs[0].model;
  const status = projectStatus(project, convs.flatMap(c => c.waiting));
  const tag = n => multi ? `C${n} · ` : '';
  const out = [`# AgentsTeam board: ${multi ? status : sessionLabel(first)}`, ''];
  for (const d of project.deliveries) {
    const { title, requirements, facts, details, checks } = deliveryView(d);
    out.push(`**${title}** · ${[requirements, ...facts].map(mdText).join(' · ')}`);
    for (const text of details) out.push(`- ${mdText(text)}`);
    for (const { target, label } of checks) out.push(target ? `- [${mdText(label)}](#${target})` : `- ${mdText(label)}`);
    out.push('');
  }
  for (const c of convs) {
    if (!c.plan) continue;
    out.push(`**${tag(c.n)}Latest plan** · ${c.plan.facts.map(mdText).join(' · ')}`);
    for (const t of c.plan.blocked) out.push(`- ${mdText(t.id)} · ${mdText(t.label)}`);
    out.push('');
  }
  if (multi) {
    out.push(`Project **${mdText(project.name)}** · ${convs.length} conversations share this board.`, '', '## Conversations', '');
    for (const c of convs) {
      out.push(`- **C${c.n}** · ${mdText(c.model.rootAgent)} · ${c.state.label} · started ${fmtStamp(c.model.startedAt, now)} · updated ${fmtStamp(c.model.updatedAt, now)}${c.model.prompt ? ` · Prompt: ${mdText(clip(c.model.prompt, 200))}` : ''}`);
    }
    out.push('');
  } else {
    out.push(`Started with **${mdText(first.rootAgent)}** at ${fmtTime(first.startedAt)}.${first.prompt ? ` Prompt: ${mdText(first.prompt)}` : ''}`, '');
  }
  out.push('## Now', '');
  const rows = [];
  for (const c of convs) {
    const chains = activeChains(c.model);
    for (const chain of chains) rows.push(`- ${tag(c.n)}${mdText(chainText(c.model, chain))}`);
    if (!chains.length && (c.model.state === 'running' || !multi)) {
      rows.push(`- ${tag(c.n)}${mdText(c.model.state === 'running' ? `${c.model.rootAgent} ▶ working` : sessionLabel(c.model))}`);
    }
  }
  out.push(...(rows.length ? rows : [`- ${mdText(status)}`]));
  const stats = [`${sum.tasks} calls`, `${sum.progress} in progress`, `${sum.blocked} blocked or failed`, `${sum.done} done`, `${sum.agents} agents involved`];
  if (sum.critiques) stats.push(`critique rounds: ${sum.critiques}${multi ? '' : '/3'}`);
  out.push('', stats.join(' · '), '');
  const coordinated = project.orders.filter(o => o.coordinated);
  if (coordinated.length) {
    out.push('## Work order status', '', 'Observed only. Reconcile with the reports before dispatch.', '');
    for (const order of coordinated) {
      out.push(`**${tag(order.conv)}${mdText(order.title)}** · ${order.accepted}/${order.tasks.length} accepted`);
      for (const t of order.tasks) {
        const deps = t.deps.map(d => d.id).join(', ') || 'none';
        out.push(`- ${mdText(t.id)} · ${mdText(agentLabel(t.contact))} · ${mdText(t.label)} · depends on ${mdText(deps)} · ${mdText(t.title)}`);
      }
      out.push('');
    }
  }
  const cell = (views) => views.map((v) => {
    const head = `**${mdText(v.title)}**${v.role ? ` (${mdText(v.role)})` : ''}${v.from ? ` ← ${mdText(v.from)}` : ''}`;
    const body = v.lines.map(mdText).join('<br>');
    const tags = v.badges.length ? `<br>_${v.badges.map(mdText).join(' · ')}_` : '';
    return `${head}${body ? `<br>${body}` : ''}${tags}<br>${mdText(v.time)}`;
  }).join('<br><br>');
  out.push(`| Team | ${COLUMNS.map((c) => c.label).join(' | ')} |`, `|---|${COLUMNS.map(() => '---').join('|')}|`);
  let any = false;
  for (const team of TEAMS) {
    const lane = lanes.get(team.id);
    if (!COLUMNS.some((c) => lane[c.id].length)) continue;
    any = true;
    out.push(`| ${team.label} | ${COLUMNS.map((c) => cell(lane[c.id])).join(' | ')} |`);
  }
  if (!any) out.push('| — | No delegated tasks yet. | | | |');
  const goals = project.objectives;
  if (goals.length) {
    out.push('', '## Objectives', '', `Each request ${agentLabel(COORDINATOR)} handled, with every call he made for it. A critique by Socrates is advice, not a plan task. An objective ends when ${agentLabel(COORDINATOR)} reports back.`);
    for (const g of goals) {
      out.push('', `### Objective ${g.index}${multi ? ` · C${g.conv}` : ''} · ${mdText(g.title)} · ${mdText(g.label)}`, '');
      const now = objectiveNow(g);
      if (now) out.push(`Now: ${mdText(now)}`, '');
      for (const reason of g.reasons) out.push(`Reason: ${mdText(reason)}`, '');
      g.stages.forEach((stage, i) => {
        out.push(`${i + 1}. ${[stageText(stage), ...stageFacts(stage), stageBadge(stage).label].map(mdText).join(' · ')}`);
        if (stage.record) out.push(`   - ${mdText(agentLabel(COORDINATOR))}'s record: ${mdText(stage.record.summary || stage.record.delivery)}`);
      });
      out.push(`${g.stages.length + 1}. Report to you · ${mdText(g.open ? 'Pending' : g.label)}`);
      if (g.criteria.length) out.push('', `Acceptance criteria: ${g.criteria.map(mdText).join('; ')}`);
    }
  }
  const orders = project.orders;
  if (orders.length) {
    const all = orders.flatMap(o => o.tasks);
    const accepted = all.filter(t => t.state === 'accepted').length;
    out.push('', '## Tasks', '', `${accepted} of ${all.length} plan tasks accepted (${Math.round(accepted * 100 / all.length) || 0}%). Plan progress only, not product acceptance. Accepted requires current work and checks; numbered deliveries also require prerequisite acceptance and evidence for each criterion and completion item.`);
    const label = state => TASK_COLUMNS.find(c => c.id === state).label;
    for (const order of orders) {
      if (order.coordinated) {
        for (const t of order.tasks) {
          out.push('', `<a id="task-${t.key}"></a>`, '', `### ${mdText(t.id)} · ${tag(order.conv)}${mdText(agentLabel(t.contact))} · ${mdText(t.title)} · ${mdText(t.label)}`, '');
          if (t.dispatchNote) out.push(`Dispatch: ${mdText(t.dispatchNote)}`);
          for (const note of [...t.reasons, ...t.warnings]) out.push(`- ${mdText(note)}`);
          const fields = [['Deliverables', t.deliverables], ['Shared reads', t.reads || []], ['Write targets', t.writes], ['Depends on', t.deps.map(d => d.id)],
            ['Unblocks', t.dependents.map(d => d.id)], ['Verification', t.verification]];
          for (const run of taskExecutions(t)) out.push(`- Observed execution: ${mdText(run)}`);
          for (const [key, values] of fields) out.push(`- ${key}: ${values.map(mdText).join('; ') || 'none'}`);
          if (t.specialist) out.push(`- Specialist plan: ${mdText(t.id)} · ${mdText(t.owner)} · checks: ${t.checks.map(mdText).join(', ') || 'none'} · title: ${mdText(t.specialist.title)} · local dependencies: ${t.specialist.deps.map(mdText).join(', ') || 'none'}`);
          for (const [key, items] of [['Acceptance criteria', t.acceptance], ['Definition of done', t.dod], ['Observed work and checks', t.gates]]) {
            if (items.length) out.push(`- ${key}:`, ...items.map(d => `  - [${d.status === 'pass' ? 'x' : ' '}] ${mdText(d.text)} · ${mdText(d.detail)}`));
          }
        }
        if (order.planTotal > order.plan.length) out.push('', `Showing the first ${order.plan.length} of ${order.planTotal} plan entries.`);
        continue;
      }
      out.push('', `### WO-${order.index}${multi ? ` · C${order.conv}` : ''} · ${mdText(agentLabel(order.leadName))} · ${mdText(order.previous?.title || order.title)} · ${mdText(order.label)}`, '');
      out.push('| Task | State | Owner | Definition of done | Notes |', '|---|---|---|---|---|');
      for (const t of order.tasks) {
        const dod = t.dod.map(d => d.status === 'pass' ? `[x] ${mdText(d.text)}` : `[ ] ${mdText(d.text)} (${d.status})`).join('<br>');
        const notes = [t.label !== label(t.state) && t.label, ...t.reasons, ...t.warnings, t.deps.length && `depends on ${t.deps.map(d => d.id).join(', ')}`].filter(Boolean);
        out.push(`| **${mdText(t.id)}** ${mdText(t.title)} | ${label(t.state)} | ${mdText(t.owner ? agentLabel(t.owner) : 'unassigned')} | ${dod} | ${notes.map(mdText).join('<br>')} |`);
      }
      if (order.planTotal > order.plan.length) out.push('', `Showing the first ${order.plan.length} of ${order.planTotal} plan entries.`);
      if (order.unlinked) out.push('', `${order.unlinked} call(s) from ${mdText(agentLabel(order.leadName))} without a task\\_id are listed only on the call board above.`);
    }
  }
  out.push('', '## Timeline', '');
  for (const e of project.timeline.slice(-TIMELINE_MAX).reverse()) {
    out.push(`- \`${multi ? fmtStamp(e.ts, now) : fmtTime(e.ts)}\` ${tag(e.conv)}${mdText(e.text)}`);
  }
  const details = [];
  for (const conv of convs) {
    for (const card of conv.model.cards) {
      const sections = taskDetails(card);
      const heading = [multi && `C${conv.n}`, fmtTime(card.queuedAt), agentLabel(card.callee), card.desc, critiqueRound(card)].filter(Boolean);
      details.push(`### ${heading.map(mdText).join(' · ')}`, '');
      for (const { title, fields, more } of sections) {
        details.push(`**${mdText(title)}**`, '');
        for (const [label, value] of [...fields, ...more]) {
          if (Array.isArray(value)) details.push(`- ${label}:`, ...value.map(item => `  - ${mdText(item)}`));
          else details.push(`- ${label ? `${label}: ` : ''}${mdText(value)}`);
        }
        details.push('');
      }
    }
  }
  if (details.length) out.push('', '## Call details', '', ...details);
  out.push('', `_Updated ${fmtTime(now)}. Generated from Copilot hook events. This is a live view, not project memory or verification evidence. "Done" means the agent returned, not that its result was accepted; a plan task is "Accepted" only after every check in the lead's plan passed._`, '');
  return out.join('\n');
}

function renderProject(dir, root, index, roster = loadRoster(), aliases = vscodeAliases(roster)) {
  const project = projectModel(dir, root, index, roster, aliases);
  writeAtomic(path.join(dir, 'index.json'), JSON.stringify(index));
  const now = Date.now();
  const html = path.join(dir, 'board.html');
  const { live, snapshot, signal } = renderHtml(project, roster, now);
  // Keep the open file stable, including in viewers that watch for file changes.
  if (!exists(html) || fs.readFileSync(html, 'utf8') !== live) writeAtomic(html, live);
  writeAtomic(path.join(dir, 'board.md'), renderMd(project, roster, now));
  writeAtomic(path.join(dir, 'board.snapshot.html'), snapshot);
  writeAtomic(path.join(dir, 'board.version.html'), signal);
  return { html, project };
}

module.exports = { boardContext, renderProject };
