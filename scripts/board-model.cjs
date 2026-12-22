'use strict';

const path = require('node:path');
const { loadAgents } = require('./roster.cjs');
const { loadRecords, safeId } = require('./history.cjs');
const {
  COORDINATOR, LEADS, WO_ID, BLOCKED_STATUS, DELIVERED, publicOrder, mergeReport, orderList, clip, displayName,
} = require('./protocol.cjs');
const { caseSensitive, resourceConflict } = require('./resources.cjs');
const { peakOrders } = require('./metrics.cjs');
const { coverage } = require('./trace.cjs');
const { deliveries } = require('./delivery.cjs');

const TEAMS = [
  { id: 'orchestrator', label: 'Coordination' },
  { id: 'support', label: 'Support' },
  { id: 'development', label: 'Development' },
  { id: 'infrastructure', label: 'Infrastructure and platform' },
  { id: 'security', label: 'Security' },
  { id: 'ai-data', label: 'AI and data' },
  { id: 'other', label: 'Other agents' },
];

function agentLabel(name) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// Team lanes follow the hierarchy of the agents shipped in this plugin.
function loadRoster() {
  const roster = {};
  for (const [id, info] of Object.entries(loadAgents())) {
    roster[id] = { team: TEAMS.some((t) => t.id === info.team) ? info.team : 'other',
      role: roleOf(info.description), description: info.description, file: info.file };
  }
  return roster;
}

function roleOf(description) {
  if (!description) return null;
  let role = description.replace(/^AgentsTeam\s+/, '').split(/\.\s|;/)[0];
  role = role.split(' on the ')[0];
  if (role.length > 44 && role.includes(' and ')) role = role.split(' and ')[0];
  return clip(role, 44);
}

function newCard(fields) {
  return {
    desc: null,
    wo: null,
    shortObjective: clip(fields.wo?.obj, 200),
    child: null,
    state: 'progress',
    outcome: null,
    report: null,
    startedAt: null,
    endedAt: null,
    ...fields,
  };
}

function terminalReport(card, report) {
  if (report?.v === 'agentsteam.handoff.v1' && report.status === 'blocked') return true;
  return report?.v === `${card.callee}.report.v1` &&
    (DELIVERED.has(report.status) || BLOCKED_STATUS.test(report.status));
}

function reduce(records, rootSid, rootAgent) {
  const model = {
    rootSid,
    rootAgent: rootAgent || 'main agent',
    prompt: null,
    state: 'running',
    startedAt: null,
    updatedAt: null,
    cards: [],
    asks: [],
    turns: [],
    timeline: [],
    unlinkedChildren: new Set(),
  };
  const byCall = new Map();
  const byChild = new Map();
  const launches = new Map();
  const collections = new Map();
  const nameOf = (rec) => (rec.aid ? rec.atype || byChild.get(rec.aid)?.callee || 'agent' : model.rootAgent);
  const callerId = (rec) => rec.aid || rootSid;
  const callKey = (caller, id) => JSON.stringify([caller, id]);
  // Start notifications can precede both the background handle and the child
  // prompt. Reconcile the same records again as those exact keys arrive.
  const assignments = new Map();
  const launchIds = new Map();
  for (const rec of records) {
    if (rec.ev === 'userPromptSubmitted' && rec.aid && rec.order && !assignments.has(rec.aid)) assignments.set(rec.aid, rec);
    if (rec.ev === 'postToolUse' && rec.kind === 'task' && rec.tcid && rec.handle) {
      launchIds.set(rec.handle, rec.tcid);
    }
  }
  let turn = 0;
  let turnAt = null;
  const push = (rec, text, card = null) => {
    // Parallel calls and returns can share a timestamp. Persist the hook sequence instead.
    const key = Number.isSafeInteger(rec.seq) ? rec.seq : `legacy-${safeId(rootSid)}-${model.timeline.length}`;
    if (card) {
      card.key ??= key;
      card.turn ??= turn;
      card.lastEvent = key;
      card.firstPos ??= model.timeline.length;
      card.lastPos = model.timeline.length;
    }
    model.timeline.push({ key, ts: rec.ts, text, card, event: rec.ev });
  };

  for (const rec of records) {
    model.updatedAt = rec.ts;
    if (!model.startedAt) model.startedAt = rec.ts;
    switch (rec.ev) {
      case 'sessionStart':
        if (!rec.aid) {
          model.prompt = model.prompt || rec.prompt;
          model.state = 'running';
          push(rec, `Session started${rec.source ? ` (${rec.source})` : ''}`);
        }
        break;
      case 'userPromptSubmitted':
        if (!rec.aid) {
          turn++;
          turnAt ??= rec.ts;
          model.requestAt ??= rec.ts;
          model.prompt = model.prompt || rec.prompt;
          model.state = 'running';
          for (const ask of model.asks) if (ask.open) {
            ask.open = false;
            ask.endedAt = rec.ts;
          }
          push(rec, `You → ${model.rootAgent}: ${rec.prompt || ''}`);
        }
        break;
      case 'preToolUse':
        if (rec.kind === 'task') {
          const card = newCard({
            id: rec.tcid || `seq-${rec.seq}`,
            caller: callerId(rec),
            callerName: nameOf(rec),
            callee: rec.callee || 'agent',
            desc: rec.desc,
            wo: rec.wo,
            assignmentBytes: rec.assignmentBytes,
            background: rec.background,
            queuedAt: rec.ts,
          });
          model.cards.push(card);
          byCall.set(callKey(card.caller, card.id), card);
          push(rec, `${card.callerName} → ${card.callee}: ${card.desc || card.shortObjective || 'new task'}`, card);
        } else if (rec.kind === 'collect') {
          if (rec.tcid && rec.handle) collections.set(callKey(callerId(rec), rec.tcid), rec.handle);
        } else if (rec.kind === 'ask') {
          model.asks.push({ id: rec.tcid || `seq-${rec.seq}`, caller: callerId(rec), by: nameOf(rec), q: rec.q, ts: rec.ts, open: true });
          push(rec, `${nameOf(rec)} asks you: ${rec.q || 'a question'}`);
        }
        break;
      case 'subagentStart': {
        const parent = rec.paid || rootSid;
        const tcid = rec.tcid || launchIds.get(rec.aid);
        const assignment = assignments.get(rec.aid);
        const open = model.cards.filter(c => !c.child && c.callee === rec.name && c.state === 'progress' &&
          (!rec.paid || c.caller === parent));
        const matches = open.filter(c => (!tcid || c.id === tcid) &&
          (!assignment || (c.wo?.id || c.wo?.task) === assignment.order) &&
          (!assignment?.activity || c.wo?.activity === assignment.activity));
        let card = matches.length === 1 ? matches[0] : null;
        if (!card && open.length) {
          model.unlinkedChildren.add(rec.aid);
          for (const c of open) c.linkIssue = 'No unambiguous child assignment for this call.';
          break;
        }
        if (!card) {
          card = newCard({
            id: `agent-${rec.aid}`,
            unlinked: true,
            caller: parent,
            callerName: byChild.get(parent)?.callee || model.rootAgent,
            callee: rec.name || 'agent',
            queuedAt: rec.ts,
          });
          model.cards.push(card);
          push(rec, `${card.callerName} → ${card.callee}: started`, card);
        }
        if (tcid || assignment) delete card.linkIssue;
        card.child = rec.aid;
        card.startedAt = rec.ts;
        if (rec.aid) byChild.set(rec.aid, card);
        break;
      }
      case 'subagentStop': {
        const card = byChild.get(rec.aid);
        if (card?.state === 'progress') {
          card.receipt = rec.receipt;
          card.reportBytes = rec.reportBytes;
          card.report = mergeReport(card.report, rec.rep);
          card.stopped = true;
          card.stoppedAt = rec.ts;
          if (card.unlinked || (card.background && terminalReport(card, rec.rep))) {
            finishCard(card, rec, 'success', null);
            push(rec, `${card.callee} → ${card.callerName}: ${outcomeText(card)}`, card);
          }
        }
        break;
      }
      case 'postToolUse':
      case 'postToolUseFailure':
        if (rec.kind === 'execution') {
          const card = byChild.get(rec.aid);
          if (card?.wo?.qa && card.wo.task === rec.execution.wo && card.state === 'progress') {
            (card.executions ??= []).push(rec.execution);
          }
        } else if (rec.kind === 'task') {
          let card = rec.tcid ? byCall.get(callKey(callerId(rec), rec.tcid)) : null;
          if (!rec.tcid) {
            const open = model.cards.filter(c => c.state === 'progress' && c.callee === rec.callee &&
              c.caller === callerId(rec) && (!rec.rep?.result?.id || c.wo?.id === rec.rep.result.id));
            if (open.length === 1) card = open[0];
            else for (const c of open) c.linkIssue = 'No unambiguous tool return for this call.';
          }
          if (card && card.state === 'progress') {
            // A successful background task call returns a handle, not the agent's report.
            if ((card.background || rec.handle) && rec.ev !== 'postToolUseFailure' && (!rec.rtype || /^success$/i.test(rec.rtype))) {
              card.background = true;
              if (rec.handle) {
                card.handle = rec.handle;
                launches.set(rec.handle, card);
              }
              break;
            }
            if (rec.preview || /^Output too large to read at once\b/.test(rec.rep?.note)) card.preview = true;
            else {
              card.report = mergeReport(card.report, rec.rep);
              card.reportBytes ??= rec.reportBytes;
            }
            finishCard(card, rec, rec.ev === 'postToolUseFailure' ? 'failure' : rec.rtype, rec.err);
            push(rec, rec.ev === 'postToolUseFailure' && !card.child
              ? `${card.callerName} → ${card.callee}: call ${outcomeText(card)}`
              : `${card.callee} → ${card.callerName}: ${outcomeText(card)}`, card);
          }
        } else if (rec.kind === 'collect') {
          const handle = rec.handle || collections.get(callKey(callerId(rec), rec.tcid));
          const card = launches.get(handle) || byChild.get(handle);
          if (!card?.background || card.caller !== callerId(rec)) break;
          if (rec.preview) {
            card.preview = true;
            card.previewSeq = rec.seq;
          }
          if (card.state !== 'progress') break;
          if (rec.workerStatus) {
            finishCard(card, rec, 'failure', `Background worker ${rec.workerStatus} without a final report.`);
          } else {
            if (rec.ev === 'postToolUse' && (!rec.rtype || /^success$/i.test(rec.rtype)) && !terminalReport(card, rec.rep)) break;
            card.report = mergeReport(card.report, rec.rep);
            card.reportBytes ??= rec.reportBytes;
            finishCard(card, rec, rec.rtype, rec.err);
          }
          push(rec, `${card.callee} → ${card.callerName}: ${outcomeText(card)}`, card);
        } else if (rec.kind === 'ask') {
          const ask = model.asks.find((a) => a.open && (!rec.tcid || a.id === rec.tcid));
          if (ask) {
            ask.open = false;
            ask.endedAt = rec.ts;
          }
          push(rec, `You answered ${nameOf(rec)}`);
        }
        break;
      case 'agentStop':
        if (!rec.aid) {
          if (turnAt !== null || !model.turns.length) model.turns.push([turnAt ?? model.startedAt, rec.ts]);
          turnAt = null;
          model.replyAt = rec.ts;
          model.state = 'idle';
          push(rec, `${model.rootAgent} finished its reply`);
        }
        break;
      case 'sessionEnd':
        if (!rec.aid) {
          model.closedAt = rec.ts;
          model.state = 'ended';
          push(rec, `Session ended${rec.reason ? ` (${rec.reason})` : ''}`);
        }
        break;
      case 'errorOccurred':
        push(rec, `Error in ${nameOf(rec)}: ${rec.err || 'unknown'}`);
        break;
      default:
        break;
    }
  }
  if (turnAt !== null) model.turns.push([turnAt, null]);
  if (model.state === 'idle' && model.cards.some(c => c.background && c.state === 'progress')) model.state = 'running';
  if (model.state === 'ended') {
    for (const ask of model.asks) ask.open = false;
    for (const card of model.cards) {
      if (card.state === 'progress') {
        card.state = 'blocked';
        card.outcome = 'interrupted';
      }
    }
  }
  return model;
}

function finishCard(card, rec, resultType, err) {
  card.endedAt = rec.ts;
  const failed = resultType && !/^success$/i.test(resultType);
  const status = card.report?.status || '';
  if (failed) {
    card.state = 'blocked';
    card.error = err;
    card.outcome = err ? 'failed' : `tool ${resultType}`;
  } else if (BLOCKED_STATUS.test(status)) {
    card.state = 'blocked';
    card.outcome = status;
  } else {
    card.state = 'done';
    card.outcome = status || 'returned';
  }
}

function outcomeText(card) {
  const parts = [card.error ? `failed: ${card.error}` : card.outcome];
  if (card.report?.verdict) parts.push(`verdict ${card.report.verdict}`);
  if (card.report?.assessment) parts.push(card.report.assessment);
  return parts.filter(Boolean).join(' · ');
}

function activeChains(model) {
  const running = model.cards.filter((c) => c.state === 'progress');
  const chains = [];
  const walk = (parentId, chain, depth) => {
    const kids = depth < 12 ? running.filter((c) => c.caller === parentId) : [];
    if (!kids.length) {
      if (chain.length) chains.push(chain);
      return;
    }
    for (const kid of kids) walk(kid.child || `pending-${kid.id}`, chain.concat(kid), depth + 1);
  };
  walk(model.rootSid, [], 0);
  return chains;
}

function isWaitingOnChild(model, card) {
  return Boolean(card.child) && model.cards.some((c) => c.state === 'progress' && c.caller === card.child);
}

function teamOf(roster, name) {
  return roster[name]?.team || 'other';
}

function fmtTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// Conversations can span days; add the date when it is not today.
function fmtStamp(ts, now) {
  if (!ts) return '';
  const d = new Date(ts);
  if (d.toDateString() === new Date(now).toDateString()) return fmtTime(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${fmtTime(ts)}`;
}

function fmtDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function callReasons(card) {
  const rep = card.report;
  if (card.state === 'progress') return [];
  const reasons = rep?.reasons || [];
  if (card.outcome === 'interrupted') return ['Session ended before the call returned.', ...reasons];
  if (card.error) return [...new Set([card.error, ...reasons])];
  if (reasons.length) return reasons;
  if (card.state === 'blocked' || rep?.blocking || /^fail$/i.test(rep?.verdict)) {
    return [rep?.note || 'No reason was recorded for this call.'];
  }
  return [];
}

function critiqueRound(card) {
  const round = card.report?.round || card.wo?.round;
  return card.callee === 'socrates' && round ? `critique round ${round}/3` : null;
}

// Status of one call as the Kanban shows it, before delegate details.
function callStatus(model, card) {
  if (card.state === 'progress') {
    if (card.background && card.stopped) return { kind: 'waiting', label: 'Awaiting report' };
    if (card.background && !card.startedAt) return { kind: 'waiting', label: 'Dispatched' };
    const asking = model.asks.some(a => a.open && a.caller === card.child);
    return asking || model.state === 'idle' ? { kind: 'waiting', label: 'Waiting for you' } : { kind: 'working', label: 'Working' };
  }
  if (missingVerdict(card)) return { kind: 'blocked', label: 'Execution without verdict' };
  if (card.state === 'blocked') {
    const kind = /^tool |fail|error/i.test(card.outcome) ? 'failed' : 'blocked';
    return { kind, label: card.outcome === 'interrupted' ? 'Interrupted' : agentLabel(kind) };
  }
  if (/^fail$/i.test(card.report?.verdict)) return { kind: 'failed', label: 'Verdict: fail' };
  if (card.report?.verdict === 'inconclusive') return { kind: 'blocked', label: 'Inconclusive' };
  if (card.callee === COORDINATOR && callReasons(card).length) {
    return { kind: 'blocked', label: 'Reported a blocker' };
  }
  const kind = /^pass$/i.test(card.report?.verdict) ? 'passed' : 'done';
  return { kind, label: agentLabel(kind) };
}

function missingVerdict(card) {
  return card.executions?.length && card.state !== 'progress' && !card.report?.verdict;
}

function executionText(run) {
  const summary = run.sha256 ? `${run.count} files · SHA-256 ${run.sha256}` :
    run.total ? `${run.passed}/${run.total}` : 'no counts';
  return `${run.stage} · ${summary} · exit ${run.exit}` +
    (run.total && run.passed !== run.total ? ' · failed assertions' : '');
}

function taskDetails(card) {
  const sections = [];
  const populated = ([, value]) => value?.length;
  const add = (title, rows, summary, extra = []) => {
    const fields = rows.filter(populated);
    const more = extra.filter(populated);
    if (fields.length || more.length) sections.push({ title, fields, summary, more });
  };
  const wo = card.wo || {};
  add('Work order', [
    ['WO', wo.id], ['Dispatch', wo.note], ['Operation', wo.op], ['Assignment', wo.assignment], ['Objective', wo.obj !== wo.assignment && wo.obj],
  ], 'Requirements', [
    ['Deliverables', wo.deliverables], ['Acceptance criteria', wo.criteria], ['Verification', wo.verification],
  ]);
  if (!sections.length) add('Work order', [['', 'No order details were recorded for this call.']]);

  if (card.linkIssue) add('Correlation', [['', card.linkIssue]]);
  if (card.executions?.length) add('Observed execution', [
    ['Runs', card.executions.map(executionText)],
    ['Verdict', card.report?.verdict || (missingVerdict(card) ? 'Execution without verdict' : 'Pending')],
  ]);
  const file = card.receipt?.issued;
  if (file) add('File handoff', [
    ['Artifact', `${file.wo}/${file.revision} by ${agentLabel(file.author)}`],
    ['Size', `${file.bytes} UTF-8 bytes`], ['SHA-256', file.sha256],
  ]);
  const report = card.receipt?.report;
  if (report) add('Report handoff', [
    ['Reported by', agentLabel(report.author)], ['Size', `${report.bytes} UTF-8 bytes`], ['SHA-256', report.sha256],
  ]);
  if (card.preview) add('Transport', [['', 'The caller received a preview, not the full response.']]);

  const rep = card.report;
  if (card.callee !== 'socrates' || !rep) return sections;
  const findings = rep.findingDetails || [];
  const prior = rep.priorFindings || [];
  for (const f of findings) {
    add([`Finding ${f.id}`, f.severity].filter(Boolean).join(' · '), [
      ['', f.claim || 'No claim recorded.'], ['Suggested change', f.suggested_change],
    ], 'Supporting details', [['Location', f.location], ['Evidence', f.evidence]]);
  }
  for (const f of prior) {
    add([`Prior finding ${f.id}`, f.status].filter(Boolean).join(' · '), [['Evidence', f.evidence || 'Not recorded.']]);
  }
  if (rep.findings > findings.length) add('Findings', [['', `Details recorded: ${findings.length} of ${rep.findings}.`]]);
  if (rep.priorCount > prior.length) add('Prior findings', [['', `Details recorded: ${prior.length} of ${rep.priorCount}.`]]);
  return sections;
}

function cardView(model, roster, card, now) {
  const lines = [];
  if (card.desc) lines.push(card.desc);
  const wo = card.wo || {};
  const order = [wo.op && `operation: ${wo.op}`, wo.v].filter(Boolean).join(' · ');
  if (order) lines.push(order);
  if (card.shortObjective && card.shortObjective !== card.desc) lines.push(`objective: ${card.shortObjective}`);
  const rep = card.report || {};
  const reasons = callReasons(card);
  if (reasons.length) lines.push(...reasons);
  else if (!rep.status && rep.note && card.state !== 'progress') lines.push(`reply: ${rep.note}`);
  const badges = [];
  if (card.state === 'progress') badges.push(isWaitingOnChild(model, card) ? 'waiting on a delegate' : callStatus(model, card).label.toLowerCase());
  else if (card.outcome) badges.push(card.outcome);
  if (rep.verdict) badges.push(`verdict: ${rep.verdict}`);
  if (rep.assessment) badges.push(rep.assessment);
  if (Number.isInteger(rep.findings)) badges.push(`${rep.findings} finding${rep.findings === 1 ? '' : 's'}`);
  if (rep.blocking) badges.push(`${rep.blocking} blocking question${rep.blocking === 1 ? '' : 's'}`);
  const round = critiqueRound(card);
  if (round) badges.push(round);
  const time = `${fmtTime(card.queuedAt)} · ${fmtDuration((card.endedAt || now) - card.queuedAt)}`;
  return { title: card.callee, role: roster[card.callee]?.role || null, from: card.callerName, lines, reasons, badges, time, state: card.state };
}

function waitingForUser(model, turn = true) {
  const waiting = model.asks.filter((a) => a.open).map((ask) => ({
    title: ask.by, role: 'asks you', from: null, lines: [ask.q || 'Answer the question in chat.'],
    badges: ['question'], time: fmtTime(ask.ts), state: 'waiting',
  }));
  if (turn && model.state === 'idle' && !waiting.length) {
    waiting.push({
      title: model.rootAgent, role: 'replied', from: null, lines: ['Your turn: read the reply in chat, then answer or approve.'],
      badges: ['turn finished'], time: fmtTime(model.updatedAt), state: 'waiting',
    });
  }
  return waiting;
}

function lanesFor(project, roster, now) {
  const lanes = new Map(TEAMS.map((t) => [t.id, { waiting: [], progress: [], blocked: [], done: [] }]));
  for (const conv of project.convs) {
    const tag = project.multi ? `C${conv.n} · ` : '';
    for (const card of conv.model.cards) {
      const view = cardView(conv.model, roster, card, now);
      lanes.get(teamOf(roster, card.callee))[card.state].push({ ...view, time: tag + view.time });
    }
    lanes.get(teamOf(roster, conv.model.rootAgent)).waiting.push(...conv.waiting.map(q => ({ ...q, time: tag + q.time })));
  }
  return lanes;
}

function summary(cards) {
  const count = (state) => cards.filter((c) => c.state === state).length;
  return {
    tasks: cards.length,
    progress: count('progress'),
    blocked: count('blocked'),
    done: count('done'),
    critiques: cards.filter((c) => c.callee === 'socrates').length,
    agents: new Set(cards.map((c) => c.callee)).size,
  };
}

function sessionLabel(model) {
  if (model.state === 'ended') return 'session ended';
  if (model.state === 'idle') return 'waiting for you';
  return 'working';
}

// Only the most recent conversation shows "Your turn"; an older one that replied
// may simply have been left for a newer conversation.
function convState(model, current) {
  if (model.asks.some(a => a.open)) return { kind: 'waiting', label: 'Waiting for you' };
  if (model.state === 'running') return { kind: 'working', label: 'Working' };
  if (model.state === 'ended') return { kind: 'done', label: 'Ended' };
  return current ? { kind: 'waiting', label: 'Your turn' } : { kind: 'clock', label: 'Replied' };
}

function projectStatus(project, waiting) {
  if (!project.multi) return waiting.length ? 'waiting for you' : sessionLabel(project.convs[0].model);
  if (waiting.length) return 'waiting for you';
  if (project.convs.some(c => c.model.state === 'running')) return 'working';
  if (project.convs.every(c => c.model.state === 'ended')) return 'conversations ended';
  return 'no active work';
}

// A coordinated plan is published by Rafael, not inferred from specialist calls.
// Keep the original definitions, joining later dispatches and fixes by WO ID.
function publishedPlan(calls) {
  const items = new Map();
  const activity = calls[0].wo.activity;
  for (const card of calls) {
    const wo = card.wo;
    const seen = new Set();
    for (const item of wo.orders) {
      // Old hook records omitted shared reads; treat that as an empty list.
      const entry = { reads: [], ...item };
      const prior = items.get(entry.id);
      if (!prior) items.set(entry.id, entry);
      else if (seen.has(entry.id)) prior.issues.push(`Duplicate ID ${entry.id} in the published plan.`);
      else if (!prior.issues.length) {
        // Discovery may add prerequisites, never remove one or rewrite the outcome.
        if (prior.deps.every(id => entry.deps.includes(id)) && JSON.stringify({ ...prior, deps: entry.deps }) === JSON.stringify(entry)) {
          items.set(entry.id, entry);
        } else prior.issues.push(`Conflicting definitions of ${entry.id}.`);
      }
      seen.add(entry.id);
    }
    const selected = items.get(wo.id);
    if (!selected) {
      const missing = publicOrder({ wo_id: wo.id, contact: card.callee }, items.size);
      missing.issues.push('The selected WO was not in the plan.');
      items.set(missing.id, missing);
    } else {
      if (wo.issue) selected.issues.push(wo.issue);
      if (wo.activity !== activity) selected.issues.push('Activity ID changed within the plan.');
      if (card.callee !== selected.contact) selected.issues.push(`Dispatched to ${card.callee} instead of ${selected.contact}.`);
    }
  }
  return [...items.values()];
}

function taskOrders(model, issued) {
  const byChild = new Map(model.cards.filter(c => c.child).map(c => [c.child, c]));
  const orders = new Map();
  const groups = new Map();
  for (const card of model.cards) {
    const wo = card.wo;
    const lead = byChild.get(card.caller) || null;
    if (model.unlinkedChildren.has(card.caller)) continue;
    if (wo?.orders && (lead?.callee || card.callerName) === COORDINATOR) {
      const key = lead?.id || `turn:${card.turn}`;
      if (!groups.has(key)) groups.set(key, {
        coordinated: true, first: card, lead, caller: card.caller, leadName: COORDINATOR,
        activity: wo.activity, calls: [],
      });
      groups.get(key).calls.push(card);
      continue;
    }
    // Legacy recordings used one WO per lead invocation. Never count the
    // children of a numbered WO a second time, including correction attempts.
    if (lead?.wo?.orders || (!wo?.task && !wo?.plan?.length)) continue;
    const key = lead ? lead.id : `session:${card.caller}`;
    let order = orders.get(key);
    if (!order) {
      order = { index: orders.size + 1, first: card, lead, caller: card.caller, leadName: lead ? lead.callee : card.callerName, plan: [], planTotal: 0, calls: [] };
      orders.set(key, order);
    }
    if (wo.plan?.length) {
      order.plan = wo.plan;
      order.planTotal = wo.planTotal || wo.plan.length;
    }
    if (wo.task) order.calls.push(card);
  }
  const priorCalls = new Map();
  for (const lead of model.cards) {
    if ((byChild.get(lead.caller)?.callee || lead.callerName) !== COORDINATOR) continue;
    const key = JSON.stringify([lead.turn, lead.caller, lead.callee]);
    const previous = priorCalls.get(key);
    priorCalls.set(key, lead);
    const order = orders.get(lead.id);
    const prior = previous && orders.get(previous.id);
    if (!order || !prior || prior.previous || previous.state !== 'blocked' || previous.lastPos >= lead.firstPos) continue;
    // Older hooks retained descriptions and reasons but not the recovery marker.
    const legacy = lead.wo?.v === 'rafael.work-order.v1' && /^Recuperar\b/i.test(lead.desc)
      && callReasons(previous).some(r => /recuperação procedural/i.test(r))
      && order.plan.length && order.plan.length === prior.plan.length
      && order.plan.every((t, i) => t.id === prior.plan[i].id && t.owner === prior.plan[i].owner);
    if (!lead.wo?.recovery && !legacy) continue;
    order.previous = buildOrder(model, prior);
    order.first = prior.first;
    orders.delete(previous.id);
  }
  for (const group of groups.values()) {
    group.plan = publishedPlan(group.calls);
    for (const item of group.plan) {
      if (issued.has(item.id)) item.issues.push(`Duplicate ID ${item.id} from another objective.`);
      issued.add(item.id);
    }
    group.planTotal = Math.max(group.plan.length, ...group.calls.map(c => c.wo.orderTotal || 0));
  }
  return [...orders.values(), ...groups.values()].map(order => buildOrder(model, order));
}

// Only old recordings need inferred numbers. A coordinated section groups
// multiple explicitly numbered WOs; its DOM key is not a WO number.
function numberOrders(orders) {
  const seq = card => typeof card.key === 'number' ? card.key : 0;
  let highest = 0;
  return orders.sort((a, b) => a.first.queuedAt - b.first.queuedAt || seq(a.first) - seq(b.first)).map(order => {
    if (order.coordinated) {
      order.index = `plan-${order.conv}-${order.first.key}`;
      for (const t of order.tasks) if (WO_ID.test(t.id)) highest = Math.max(highest, Number(t.id.slice(3)));
    } else order.index = ++highest;
    // Keyed by task ID so an open drawer survives a plan revision that reorders tasks.
    for (const task of order.tasks) task.key = `${order.index}-${Buffer.from(task.id).toString('hex')}`;
    return order;
  });
}

function resourceHolders(order, planned, entry, dispatch, sensitive) {
  const end = c => c.state === 'progress' || c.outcome === 'interrupted' ? Infinity : c.lastPos;
  const held = new Set();
  let active = 0;
  let duplicate = false;
  for (const call of order.calls) {
    if (call === dispatch) continue;
    if (dispatch && call.firstPos < dispatch.firstPos && dispatch.firstPos < end(call)) {
      active++;
      if (call.wo.id === entry.id) duplicate = true;
    }
    const other = planned.get(call.wo.id);
    if (!other || other.id === entry.id) continue;
    const overlaps = dispatch ? call.firstPos < end(dispatch) && dispatch.firstPos < end(call) : call.state === 'progress';
    if (overlaps && resourceConflict(entry, other, sensitive)) held.add(other.id);
  }
  return { conflicts: [...held], duplicate, exceeded: active >= dispatch?.wo.capacity };
}

function buildOrder(model, order) {
  const lead = order.lead;
  const returned = lead ? lead.state !== 'progress' : model.state === 'ended';
  const status = lead && returned ? lead.outcome : returned ? 'session ended' : null;
  const planned = new Map(order.plan.map(p => [p.id, p]));
  const ids = [...planned.keys()];
  if (!order.coordinated) {
    for (const c of order.calls) if (!ids.includes(c.wo.task)) ids.push(c.wo.task);
  }
  const tasks = new Map();
  const resolving = new Set();
  const ctx = {
    has: id => ids.includes(id),
    conflicts: (entry, dispatch) => resourceHolders(order, planned, entry, dispatch, model.caseSensitive),
    resolve(id) {
      if (tasks.has(id)) return tasks.get(id);
      if (resolving.has(id)) return null;
      resolving.add(id);
      const calls = order.calls.filter(c => (order.coordinated ? c.wo.id : c.wo.task) === id);
      const task = order.coordinated
        ? buildWorkOrder(model, planned.get(id), calls, ctx, returned)
        : buildTask(id, planned.get(id) || null, calls, ctx, returned, status);
      resolving.delete(id);
      tasks.set(id, task);
      return task;
    },
  };
  const list = ids.map(id => ctx.resolve(id));
  list.forEach(task => {
    task.dependents = list.filter(other => other.deps.some(d => d.id === task.id));
  });
  let kind = 'working';
  let label = 'In progress';
  if (returned) {
    kind = lead?.state === 'done' ? 'done' : /^tool |fail|error/i.test(status) ? 'failed' : 'blocked';
    label = lead?.state !== 'done' ? agentLabel(status || 'blocked') : status === 'returned' ? 'Lead returned' : `Lead reported ${status}`;
    if (order.coordinated) {
      kind = list.every(t => t.state === 'accepted') ? 'passed' : 'blocked';
      label = kind === 'passed' ? 'All WOs accepted' : 'Unaccepted work';
    }
  }
  return {
    ...order,
    returned,
    woCount: order.coordinated ? list.length : 1,
    status,
    kind,
    label,
    title: order.coordinated ? order.activity || 'Work orders' :
      lead ? lead.desc || lead.wo?.assignment || lead.shortObjective || 'Work order' : model.prompt || 'Work order',
    tasks: list,
    accepted: list.filter(t => t.state === 'accepted').length,
    unlinked: lead && !order.coordinated ? model.cards.filter(c => c.caller === order.caller && !c.wo?.task).length : 0,
  };
}

function planOverview(model, order) {
  const { tasks, calls, accepted } = order;
  const reported = tasks.filter(t => t.reported).length;
  const facts = [];
  if (reported !== accepted) facts.push(`${reported}/${tasks.length} reported complete (${Math.round(100 * reported / tasks.length)}%)`);
  facts.push(`${accepted}/${tasks.length} accepted with recorded evidence`);
  const started = calls.filter(c => c.startedAt && !c.linkIssue && c.outcome !== 'interrupted');
  const peak = peakOrders(started);
  if (peak) facts.push(`Peak: ${peak} WO${peak === 1 ? '' : 's'}`);
  for (const name of LEADS) {
    const count = peakOrders(started.filter(c => c.callee === name));
    if (count > 1) facts.push(`${agentLabel(name)} peak: ${count}`);
  }

  // The ledger is cumulative per request. Replies may arrive out of order.
  let used = -1;
  const exhausted = new Set();
  for (const call of calls) {
    if (call.callee !== 'bruno') continue;
    const ledger = call.report?.ledger;
    used = Math.max(used, ledger?.used ?? -1);
    for (const d of [...(call.wo.charges || []), ...(ledger?.defects || [])]) {
      if (d.used) used = Math.max(used, d.used);
      if (d.rounds === 3) exhausted.add(d.id);
    }
  }
  // Older recordings kept only the coordinator's summaries.
  for (const r of order.lead?.report?.responses || []) {
    if (r.contact !== 'bruno' || !r.summary) continue;
    const total = /\b(?:corrections|correções):?\s+(\d|[12]\d|30)\/30\b/i.exec(r.summary);
    if (!total) continue;
    used = Math.max(used, Number(total[1]));
    for (const match of r.summary.matchAll(/\b(D[1-9]\d*)\s+3\/3\b/g)) exhausted.add(match[1]);
  }
  if (used >= 0) facts.push(`${used}/30 corrections`);
  for (const id of exhausted) facts.push(`${id} 3/3`);
  const start = model.requestAt || model.startedAt;
  if (model.replyAt >= start) facts.push(`To last reply: ${fmtDuration(model.replyAt - start)}`);
  if (model.closedAt) facts.push(`Session closed: ${fmtTime(model.closedAt)}`);
  const blocked = tasks.filter(t => t.state === 'blocked').sort((a, b) => Number(b.kind === 'failed') - Number(a.kind === 'failed'));
  return { facts, blocked, title: order.lead?.wo?.obj || order.title };
}

// Rafael's handling of one request is an objective: the project level above the
// team work orders. Each call he makes is a stage; his return is the report to you.
function objectives(model, orders) {
  const runs = [];
  for (const card of model.cards) {
    if (card.callee !== COORDINATOR) continue;
    const prior = runs.at(-1)?.card;
    // Legacy hooks did not store consultation markers. A same-turn lookup
    // after a spilled report carries no new briefing, plan or delegations.
    const lookup = prior?.preview && prior.turn === card.turn && prior.caller === card.caller &&
      prior.lastPos < card.firstPos && !card.wo && !card.report?.v;
    if ((card.wo?.consultation || lookup) && !model.cards.some(c => c.caller === card.child)) continue;
    runs.push({ card, parent: card.child });
  }
  if (model.rootAgent === COORDINATOR) runs.unshift({ card: null, parent: model.rootSid });
  return runs.map(run => buildObjective(model, run, orders));
}

function buildObjective(model, { card, parent }, orders) {
  const responses = card?.report?.responses || [];
  const used = new Set();
  // Rafael records every call; a critique summary starts with its round.
  const record = call => {
    const round = call.callee === 'socrates' ? call.report?.round || call.wo?.round : null;
    const free = (r, k) => !used.has(k) && r.contact === call.callee && (!r.id || r.id === call.wo?.id);
    const ofRound = new RegExp(`^\\W*round\\s*${round}\\b`, 'i');
    let i = round ? responses.findIndex((r, k) => free(r, k) && ofRound.test(r.summary || '')) : -1;
    if (i < 0) i = responses.findIndex(free);
    if (i < 0) return null;
    used.add(i);
    return responses[i];
  };
  const stages = (parent ? model.cards.filter(c => c.caller === parent) : []).map(call => {
    const order = orders.find(o => o.lead === call || o.previous?.lead === call) || null;
    const attempt = order?.previous?.lead === call ? order.previous : order;
    const type = order ? 'order' : call.callee === 'socrates' ? 'critique' : 'call';
    return { card: call, type, order, attempt, status: callStatus(model, call), record: record(call) };
  });
  const open = card ? card.state === 'progress' : model.state !== 'ended';
  const state = objectiveState(model, card, open);
  if (!open && card?.wo?.requiredCritique && state.kind === 'done') {
    const last = Math.max(-1, ...stages.filter(s => s.card.wo?.id).map(s => s.card.lastPos));
    const critique = stages.findLast(s => s.type === 'critique')?.card;
    if (!critique || critique.firstPos <= last || critique.lastPos >= card.lastPos || critique.state !== 'done' ||
        critique.report?.v !== 'socrates.report.v1' || critique.report.status !== 'completed') {
      state.kind = 'blocked';
      state.label = 'Required critique missing or stale';
    }
  }
  return {
    card,
    stages,
    open,
    ...state,
    at: card ? card.queuedAt : model.startedAt,
    title: card?.wo?.obj || card?.desc || model.prompt || 'Objective',
    criteria: card?.wo?.criteria || [],
    orders: orders.filter(o => o.coordinated ? o.lead === card : stages.some(s => s.order === o && o.lead === s.card)),
    running: stages.filter(s => s.card.state === 'progress'),
    reasons: card && !open ? callReasons(card) : [],
  };
}

function objectiveState(model, card, open) {
  if (open) {
    const asking = model.asks.some(a => a.open && (!card || a.caller === card.child));
    return asking || model.state === 'idle' ? { kind: 'waiting', label: 'Waiting for you' } : { kind: 'working', label: 'In progress' };
  }
  if (!card) return { kind: 'done', label: 'Conversation ended' };
  if (card.state === 'blocked') return callStatus(model, card);
  if (/^(needs_clarification|awaiting_approval)$/.test(card.outcome)) {
    return { kind: 'done', label: `Returned: ${card.outcome.replace(/_/g, ' ')}` };
  }
  return callReasons(card).length ? { kind: 'blocked', label: 'Reported a blocker' } : { kind: 'done', label: 'Reported to you' };
}

function numberObjectives(list) {
  return list.sort((a, b) => (a.at || 0) - (b.at || 0)).map((goal, i) => Object.assign(goal, { index: i + 1 }));
}

function stageText(stage) {
  const { card, order, attempt } = stage;
  const suffix = order?.previous ? (attempt === order ? ' · Attempt 2 (recovery)' : ' · Attempt 1') : '';
  const what = order ? `WO-${order.index}${suffix} · ${attempt.accepted}/${attempt.tasks.length} tasks accepted`
    : card.wo?.id || critiqueRound(card) || (card.callee === 'socrates' ? 'critique' : card.desc || 'call');
  return `${agentLabel(card.callee)} · ${what}`;
}

function objectiveNow(goal) {
  if (!goal.open) return null;
  if (goal.kind === 'waiting') return 'waiting for you';
  return goal.running.length ? goal.running.map(stageText).join('; ') : `${agentLabel(COORDINATOR)} is coordinating; no call is running`;
}

function stageBadge(stage) {
  return stage.attempt ? { kind: stage.attempt.kind, label: stage.attempt.label } : stage.status;
}

function stageFacts(stage) {
  const rep = stage.card.report || {};
  const facts = stage.type === 'critique'
    ? [rep.assessment, Number.isInteger(rep.findings) && `${rep.findings} finding${rep.findings === 1 ? '' : 's'}`, 'advice, not a plan task']
    : [stage.attempt?.title, stage.card.wo?.id && stage.card.wo.assignment, stage.card.wo?.note];
  return facts.filter(Boolean);
}

function checkResult(card) {
  if (card.state === 'progress') return 'running';
  if (card.state === 'blocked') return 'blocked';
  const verdict = String(card.report?.verdict || '').toLowerCase();
  return ['pass', 'fail', 'inconclusive'].includes(verdict) ? verdict : 'none';
}

function checkName(card) {
  return card?.wo?.op === 'review' ? 'Review' : 'Verification';
}

function reportedItems(texts, evidence) {
  return texts.map((text, i) => {
    const item = evidence?.[i];
    const status = !item ? 'pending' : item.status === 'passed' && item.evidence ? 'pass' : 'fail';
    return { text, status, detail: item ? `${item.status || 'Unknown'} · ${item.evidence || 'Missing evidence'}` : 'No result yet' };
  });
}

const targetsFile = (order, file) => order?.refs?.length === 1 && order.refs[0] === file.id;

// A procedural recovery may carry the original read-only design, never an
// earlier verdict. The new call still has to supply every independent check.
function recoveryAuthor(entry, attempts, original, reviewers, deps) {
  if (attempts.length !== 2 || entry.writes.length || original.length !== 1 || !reviewers.length) return null;
  const [first, retry] = attempts;
  const work = original[0];
  const file = work.receipt?.issued;
  const plan = work.wo?.plan;
  const task = plan?.[0];
  const prior = first.report?.result;
  if (!retry.wo.recovery || first.wo.recovery || first.outcome !== 'blocked' || first.lastPos >= retry.firstPos ||
      first.report?.v !== `${entry.contact}.report.v1` || prior?.id !== entry.id) return null;
  if ((file && !targetsFile(retry.wo, file)) || work.state !== 'done' || work.lastPos >= first.lastPos ||
      work.report?.v !== `${work.callee}.report.v1` || work.report.status !== 'completed' ||
      work.wo?.task !== entry.id || plan?.length !== 1 || task.id !== entry.id || task.owner !== work.callee ||
      !task.checks.length || task.deps.length || task.issues.length || JSON.stringify(prior.plan) !== JSON.stringify(plan)) return null;
  const initial = first.wo.orders.find(item => item.id === entry.id);
  if (initial?.deps.length !== deps.length || deps.some(d => d.task?.acceptedPos == null || d.task.acceptedPos >= first.firstPos)) return null;
  return reviewers.every(c => task.checks.includes(c.callee) && c.wo?.task === entry.id &&
    JSON.stringify(c.wo.plan) === JSON.stringify(plan) && (!file || targetsFile(c.wo, file))) ? work : null;
}

const probeOnly = call => call?.wo.charges?.some(d => d.probe);

// A corrected probe changes no product. Carry only the original author, not
// any check, across consecutive probe-only calls on the same measured bytes.
function probeAuthor(entry, attempts, groups, deps) {
  const first = attempts.findLastIndex(c => !probeOnly(c));
  if (entry.contact !== 'bruno' || first < 0 ||
      deps.some(d => d.task?.acceptedPos == null || d.task.acceptedPos >= attempts[first].firstPos)) return null;
  const work = groups[first].findLast(c => ['implement', 'fix'].includes(c.wo?.op));
  const plan = work?.wo.plan;
  const task = plan?.[0];
  if (work?.state !== 'done' || work.wo.task !== entry.id || work.report?.status !== 'completed' ||
      work.report.v !== `${work.callee}.report.v1` || work.linkIssue || plan?.length !== 1 ||
      task.id !== entry.id || task.issues.length || task.deps.length || !task.checks.includes('pedro')) return null;
  const samePlan = candidate => JSON.stringify(candidate) === JSON.stringify(plan);
  let identity;
  for (let i = first; i < attempts.length; i++) {
    const call = attempts[i];
    if (call.linkIssue || (i > first && (attempts[i - 1].lastPos >= call.firstPos ||
        call.wo.charges.length !== 1 || call.wo.recovery))) return null;
    const checks = i === first ? groups[i].slice(groups[i].indexOf(work) + 1) : groups[i];
    if (checks.some(c => c.linkIssue || !task.checks.includes(c.callee) || c.wo?.task !== entry.id ||
        !['verify', 'review', 'assess'].includes(c.wo.op) || !samePlan(c.wo.plan) || c.firstPos <= work.lastPos)) return null;
    const qa = checks.findLast(c => c.callee === 'pedro');
    if (!qa?.wo.qa || (i > first && !qa.wo.correction)) return null;
    if (i < attempts.length - 1 && (call.report?.status !== 'verification_failed' ||
        call.report.result?.id !== entry.id || !samePlan(call.report.result.plan) ||
        qa.report?.v !== 'pedro.report.v1' || checkResult(qa) !== 'inconclusive' ||
        checks.some(c => c.lastPos >= call.lastPos || (c !== qa && checkResult(c) !== 'pass')))) return null;
    const markers = qa.executions?.filter(run => run.stage === 'identity');
    if (!markers?.length) return null;
    identity ??= markers[0];
    if (markers.some(m => m.exit !== 0 || !m.sha256 || m.sha256 !== identity.sha256 || m.count !== identity.count)) return null;
  }
  return work;
}

function buildWorkOrder(model, entry, attempts, ctx, closed) {
  const { id, contact } = entry;
  const dispatch = attempts.at(-1);
  const report = dispatch?.report;
  const result = report?.result?.id === id ? report.result : null;
  const integrity = require('./integrity.cjs');
  const strict = contact === 'bruno' && attempts.some(a => a.wo.integrity === 'v2');
  const associate = strict ? integrity.bind : reportedItems;
  const acceptance = associate(entry.criteria, result?.acceptance, 'AC');
  const dod = associate(entry.done, result?.done, 'DOD');
  const deps = entry.deps.map(dep => ({ id: dep, task: ctx.has(dep) ? ctx.resolve(dep) : undefined }));
  const waiting = deps.filter(d => d.task?.state !== 'accepted');
  const { conflicts, duplicate, exceeded } = ctx.conflicts(entry, dispatch);
  const reasons = [...entry.issues];
  for (const d of deps) {
    if (d.task === undefined) reasons.push(`Depends on ${d.id}, which is not in the plan.`);
    else if (d.task === null) reasons.push(`Dependency cycle through ${d.id}.`);
  }
  const invalid = reasons.length > 0;
  const stale = dispatch && deps.filter(d => d.task && (d.task.acceptedPos == null || d.task.acceptedPos >= dispatch.firstPos));
  for (const d of stale || []) reasons.push(`Started before the current acceptance of ${d.id}. Fresh work or verification is needed.`);

  // The drawer keeps every attempt. A correction cannot drop an earlier verifier.
  const calls = [];
  const required = new Set();
  const byAttempt = [];
  for (const [i, attempt] of attempts.entries()) {
    const children = attempt.child ? model.cards.filter(c => c.caller === attempt.child) : [];
    byAttempt.push(children);
    calls.push({ card: attempt, role: `attempt ${i + 1}` });
    for (const c of children) {
      calls.push({ card: c, role: c.wo?.op || 'specialist' });
      for (const check of c.wo?.plan?.find(p => p.id === id)?.checks || []) required.add(check);
    }
  }
  const latest = byAttempt.at(-1) || [];
  const probe = probeOnly(dispatch);
  const earlier = probe ? probeAuthor(entry, attempts, byAttempt, deps) : recoveryAuthor(entry, attempts, byAttempt[0], latest, deps);
  const unverified = !probe && earlier && !earlier.receipt?.issued;
  const children = earlier ? [earlier, ...latest] : latest;
  const assigned = children.filter(c => c.wo?.task === id);
  const local = assigned.at(-1)?.wo.plan?.find(p => p.id === id);
  const checks = [...required];
  const proof = local && buildTask(id, { ...local, deps: [], checks }, assigned, ctx, false, null);
  const current = proof?.calls.filter(c => c.current) || [];
  const checklist = result?.plan && acceptance.length === result.acceptance.length && dod.length === result.done.length &&
    [...acceptance, ...dod].every(item => item.status === 'pass');
  const task = {
    ...entry, strict, deps, checks, calls, acceptance, dod, gates: proof?.dod || [],
    owner: local?.owner || children[0]?.callee || contact, specialist: local, reasons, warnings: proof?.warnings || [],
    dispatchNote: dispatch?.wo.note, acceptedPos: null,
    reported: Boolean(checklist && dispatch.state === 'done' && report.v === `${contact}.report.v1` &&
      DELIVERED.has(report.status) && !report.blocking && !report.reasons?.length &&
      (!report.verdict || ['pass', 'not_applicable'].includes(report.verdict))),
  };
  const set = (state, kind, label) => Object.assign(task, { state, kind, label });
  if (!dispatch) {
    if (invalid) return set('blocked', 'blocked', 'Invalid plan');
    const held = waiting.filter(d => d.task.state === 'blocked');
    if (held.length) {
      const failed = held.filter(d => d.task.kind === 'failed');
      const primary = failed.length ? failed : held;
      return set('blocked', 'blocked', `Blocked by ${primary.map(d => d.id).join(', ')}`);
    }
    if (closed) {
      reasons.push('The objective closed before Rafael dispatched this WO.');
      return set('blocked', 'blocked', 'Not dispatched');
    }
    if (waiting.length) return set('backlog', 'clock', `Waits for ${waiting.map(d => d.id).join(', ')}`);
    if (conflicts.length) return set('backlog', 'clock', `Resource in use by ${conflicts.join(', ')}`);
    return set('ready', 'sent', 'Ready');
  }
  if (conflicts.length) reasons.push(`Conflicting resource access overlapped ${conflicts.join(', ')}. Reconcile and recheck the affected work.`);
  // Preserve a real negative result even when an upstream receipt is missing.
  const failed = current.findLast(c => checkResult(c.card) === 'fail');
  if (report?.status === 'verification_failed' || report?.verdict === 'fail' || failed) {
    reasons.push(...(proof?.reasons || []), ...callReasons(dispatch));
    return set('blocked', 'failed', failed?.card.wo?.op === 'review' ? 'Review failed' : 'Verification failed');
  }
  if (current.some(c => missingVerdict(c.card))) {
    reasons.push(...proof.reasons, ...callReasons(dispatch));
    return set('blocked', 'blocked', 'Execution without verdict');
  }
  if (dispatch.linkIssue || children.some(c => c.linkIssue)) {
    reasons.push('Call identity is ambiguous. Do not assign evidence by arrival order.');
    return set('blocked', 'blocked', 'Unmatched call');
  }
  if (invalid) return set('blocked', 'blocked', 'Invalid plan');
  if (duplicate) return set('blocked', 'blocked', 'Overlapping attempts');
  let priorMode;
  let needsReopen = false;
  for (const { wo } of attempts) {
    if (!wo.mode?.facts) continue;
    if (priorMode && (priorMode.facts !== wo.mode.facts || priorMode.applied !== wo.mode.applied)) needsReopen = true;
    if (wo.mode.reopened) needsReopen = false;
    priorMode = wo.mode;
  }
  if (needsReopen) {
    reasons.push('Suspend this branch, record the changed risk and reopen its plan with fresh checks.');
    return set('blocked', 'blocked', 'Risk changed · reopen plan');
  }
  if (exceeded) return set('blocked', 'blocked', 'Capacity exceeded');
  if (conflicts.length) return set('blocked', 'blocked', 'Resource conflict');
  if (stale.length) return set('blocked', 'blocked', `Prerequisite not confirmed: ${stale.map(d => d.id).join(', ')}`);
  if (probe && !earlier && dispatch.state === 'done') {
    reasons.push('A verification-only correction needs the original work, the same plan and matching independent identities.');
    return set('blocked', 'blocked', 'Probe identity not confirmed');
  }
  if (unverified) {
    reasons.push('Earlier work and a new review were observed, but their file identity cannot be reconciled without a receipt.');
    task.gates.push({ text: 'File integrity', status: 'pending', detail: 'No matching receipt recorded' });
    return set('blocked', 'blocked', 'Unverified recovery');
  }
  if (report?.v === 'agentsteam.handoff.v1' || current.some(c => c.card.report?.v === 'agentsteam.handoff.v1')) {
    reasons.push(...(proof?.reasons || []), ...callReasons(dispatch));
    return set('blocked', 'blocked', 'File handoff failed');
  }
  if (dispatch.state === 'blocked') {
    reasons.push(...callReasons(dispatch));
    return set('blocked', 'blocked', dispatch.outcome === 'interrupted' ? 'Interrupted' : 'Dispatch blocked');
  }
  if (dispatch.state === 'progress') {
    if (closed) return set('blocked', 'blocked', 'Report missing at close');
    if (proof && ['review', 'testing', 'blocked', 'progress'].includes(proof.state)) {
      reasons.push(...proof.reasons);
      return set(proof.state, proof.kind, proof.label);
    }
    const status = callStatus(model, dispatch);
    return set('progress', status.kind, proof?.state === 'accepted' ? 'Awaiting lead report' : status.label);
  }

  if (strict) {
    const authors = new Set(calls.filter(({card}) => ['implement','fix'].includes(card.wo?.op)).map(({card}) => card.callee));
    const conflict = assigned.some(c => ['verify','review'].includes(c.wo?.op) && authors.has(c.callee));
    const expected = entry.criteria.filter(text => !/\[(scope|review|evidence)\]/.test(text)).map(integrity.keyOf);
    const tracked = dispatch.wo.qaRef;
    const lastCheck = assigned.findLast(c=>c.wo?.op==='verify' && c.callee==='pedro');
    const missingRun = tracked && expected.length && !lastCheck?.executions?.some(r=>r.inventory?.stable);
    const snapshot = tracked && model.qaCurrent?.(tracked);
    const staleRun = tracked && (!snapshot?.ok ||
      lastCheck?.executions?.some(r=>r.inventory && r.inventory.after!==snapshot.sha256));
    const problem = staleRun ? 'Artifact or scope changed since QA' : missingRun ? 'No stable QA runner evidence' : conflict ? 'Verifier authored this work' :
      expected.length ? integrity.reconcileHistory(calls, expected) : null;
    if (problem) {
      reasons.push(problem);
      return set('blocked', 'blocked', 'Unreconciled verification');
    }
  }
  const specialized = contact === 'sofia' && children.length && children.every(c => !c.wo?.task && ['clara', 'isabela'].includes(c.callee));
  const design = specialized && children.length === 1 && children[0].callee === 'isabela' && children[0].wo?.op === 'design';
  if (report?.v !== `${contact}.report.v1` || !DELIVERED.has(report.status) || report.blocking || report.reasons?.length ||
      (report.verdict && report.verdict !== 'pass' && !(design && report.verdict === 'not_applicable'))) {
    reasons.push('No successful contact report.', ...callReasons(dispatch));
  }
  if (!checklist) {
    reasons.push('Missing or failing WO result, specialist plan, acceptance or completion evidence.');
  }
  if (LEADS.has(contact) && !specialized) {
    const returned = result?.plan?.[0];
    if (!local || assigned.length !== children.length || local.deps.length || returned?.id !== id ||
        returned.issues.length || returned.deps.length || returned.owner !== local.owner ||
        returned.title !== local.title || returned.checks.length !== checks.length || checks.some(c => !returned.checks.includes(c))) {
      reasons.push('The returned specialist plan is missing or does not match this WO and its required checks.');
    }
    const work = current.find(c => c.role === 'work')?.card;
    const file = work?.receipt?.issued;
    const reviews = current.filter(c => c.role === 'check');
    if (file) {
      const matched = file.wo === id && file.author === work.callee && file.operation === work.wo.op && checks.every(agent =>
        reviews.some(c => c.card.callee === agent)) && reviews.every(({ card }) =>
          targetsFile(card.wo, file) && card.receipt?.checked?.includes(file.id));
      task.gates.push({ text: `File integrity · ${file.wo}/${file.revision}`, status: matched ? 'pass' : 'fail',
        detail: `${file.bytes} bytes · SHA-256 ${file.sha256}` });
      if (!matched) reasons.push('The independent checks did not confirm the same attachment and SHA-256 as the author.');
    } else if ((work?.preview && !work.receipt?.report) || reviews.some(c => c.card.wo.refs?.length)) {
      reasons.push('No matching attachment was observed for the latest work.');
    }
    if (current.some(({ card }) => card.wo.reports?.some(ref => !card.receipt?.checked?.includes(ref)))) {
      reasons.push('No integrity confirmation for a required report attachment.');
    }
    if (proof?.state !== 'accepted' || current.some(({ card, role }) =>
      card.report?.status !== 'completed' || card.report.blocking ||
      (card.report.verdict && card.report.verdict !== 'pass') ||
      (role === 'work' && card.callee !== local.owner && card.wo.op !== 'fix'))) {
      reasons.push(...(proof?.reasons || []), 'Work or required independent checks did not pass on the latest attempt.');
    }
  } else if (result?.plan?.length || children.some(c => !specialized || c.state !== 'done' ||
    !DELIVERED.has(c.report?.status) || (c.callee === 'isabela' && checkResult(c) !== 'pass' &&
      !(design && c.report.verdict === 'not_applicable')))) {
    reasons.push('The specialized result does not match the observed work.');
  }
  if (children.some(c => c.state === 'progress' || c.lastPos >= dispatch.lastPos) ||
      attempts.slice(0, -1).some(c => c.state === 'progress' || c.lastPos >= dispatch.firstPos)) {
    reasons.push('Overlapping attempts or a report before the specialist calls returned.');
  }
  if (reasons.length) return set('blocked', 'failed', 'Not accepted');
  task.acceptedPos = dispatch.lastPos;
  return set('accepted', 'passed', probe ? 'Reverified unchanged work' : earlier ? 'Recovered and verified' : 'Accepted');
}

function buildTask(id, entry, calls, ctx, returned, status) {
  const planned = entry?.checks || [];
  const owner = entry?.owner || calls.find(c => !planned.includes(c.callee))?.callee || null;
  const checks = planned.filter(agent => agent !== owner);
  const isCheck = c => checks.includes(c.callee);
  const firstWork = calls.findIndex(c => !isCheck(c));
  const lastWork = calls.findLastIndex(c => !isCheck(c));
  const work = lastWork >= 0 ? calls[lastWork] : null;
  const needsVerdict = ['verify', 'review', 'assess'].includes(work?.wo?.op);
  const workResult = !work ? 'pending' : needsVerdict || work.state !== 'done' ? checkResult(work) : 'pass';
  // Only checks sent after the latest work returned count. Earlier ones checked
  // older work or a baseline; one sent while the work ran may have missed its result.
  const latest = new Map();
  const early = new Set();
  if (work) {
    for (const c of calls.slice(lastWork + 1)) {
      if (work.state !== 'progress' && c.firstPos > work.lastPos) latest.set(c.callee, c);
      else early.add(c);
    }
  }
  const results = checks.map(agent => {
    const card = latest.get(agent) || null;
    return { agent, card, result: card ? checkResult(card) : 'pending' };
  });
  const who = name => agentLabel(name || 'agent');
  const issues = [...(entry?.issues || [])];
  if (entry?.owner && planned.includes(entry.owner)) {
    issues.push(`The plan lists ${who(entry.owner)} as both owner and check of this task; a check must be independent.`);
  }
  const dod = [{
    text: `Work delivered by ${who(work?.callee || owner)}`,
    status: workResult,
    detail: work ? `${work.wo?.op || 'work'} · ${work.state === 'progress' ? 'running' : outcomeText(work)} · ${fmtTime(work.endedAt || work.queuedAt)}` : 'Not started',
  }, ...results.map(r => ({
    text: `${r.card ? checkName(r.card) : 'Check'} by ${who(r.agent)} ${{ pass: 'passed', fail: 'failed', none: 'without verdict' }[r.result] || r.result}`,
    status: r.result,
    detail: r.card ? `${r.card.wo?.op || 'check'} · ${r.result === 'running' ? 'running' : outcomeText(r.card)} · ${fmtTime(r.card.endedAt || r.card.queuedAt)}`
      : work ? 'Not run since the latest work' : 'Waits for the work',
  }))];
  const deps = (entry?.deps || []).map(depId => ({ id: depId, task: ctx.has(depId) ? ctx.resolve(depId) : undefined }));
  const waiting = deps.filter(d => d.task?.state !== 'accepted');
  const last = calls.filter(c => !early.has(c)).at(-1);
  const reasons = [];
  const warnings = [];
  let state;
  let kind;
  let label;
  let acceptedAt = null;
  let acceptedPos = null;
  const set = (s, k, l) => { state = s; kind = k; label = l; };
  if (!calls.length) {
    if (returned) {
      set('blocked', 'blocked', 'Not dispatched');
      reasons.push('The work order returned before this task was dispatched.');
    } else if (waiting.length) {
      set('backlog', 'clock', `Waits for ${waiting.map(d => d.id).join(', ')}`);
    } else {
      set('ready', 'sent', 'Ready');
    }
  } else if (last.state === 'progress') {
    if (!isCheck(last)) set('progress', 'working', lastWork > firstWork ? `Rework by ${who(last.callee)}` : `${who(last.callee)} working`);
    else if (!work) set('progress', 'working', `Baseline by ${who(last.callee)}`);
    else set(last.wo?.op === 'review' ? 'review' : 'testing', 'working', `${checkName(last)} by ${who(last.callee)}`);
  } else if (last.state === 'blocked') {
    set('blocked', /^tool |fail|error/i.test(last.outcome) ? 'failed' : 'blocked',
      last.outcome === 'interrupted' ? 'Interrupted' : `${isCheck(last) ? 'Check' : 'Work'} blocked`);
    reasons.push(...callReasons(last).map(reason => `${who(last.callee)}: ${reason}`));
  } else if (!work) {
    set('ready', 'sent', 'Baseline recorded');
  } else if (work.state !== 'done') {
    // A check returned after the work was blocked.
    set('blocked', /^tool |fail|error/i.test(work.outcome) ? 'failed' : 'blocked', 'Work blocked');
    reasons.push(...callReasons(work).map(reason => `${who(work.callee)}: ${reason}`));
  } else if (workResult !== 'pass') {
    set('blocked', workResult === 'fail' ? 'failed' : 'blocked', 'No pass verdict');
    reasons.push(`${who(work.callee)}: ${work.wo.op} returned ${workResult === 'none' ? 'without a verdict' : workResult}.`);
  } else {
    const failed = results.filter(r => ['fail', 'inconclusive', 'none', 'blocked'].includes(r.result));
    const pending = results.filter(r => r.result === 'pending' || r.result === 'running');
    if (failed.length) {
      const first = failed[0];
      const outcome = { fail: 'failed', inconclusive: 'inconclusive', blocked: 'blocked' }[first.result];
      set('blocked', first.result === 'blocked' ? 'blocked' : 'failed', outcome ? `${checkName(first.card)} ${outcome}` : 'No pass verdict');
      for (const r of failed) {
        const why = callReasons(r.card);
        const said = r.result === 'none' ? 'returned without a pass verdict.' : r.result === 'blocked' ? 'check blocked.' : `verdict ${r.result}.`;
        reasons.push(`${who(r.agent)}: ${said}${why.length ? ` ${why.join(' · ')}` : ''}`);
      }
    } else if (pending.length) {
      set('review', 'waiting', `Awaiting ${pending.map(r => who(r.agent)).join(' & ')}`);
    } else if (!entry) {
      set('blocked', 'blocked', 'Not in plan');
      reasons.push('Its work and checks returned, but a task outside the published plan cannot be accepted.');
    } else if (issues.length) {
      set('blocked', 'blocked', 'Plan entry invalid');
      reasons.push('Its work and checks returned, but the plan entry must be corrected before the task can be accepted.');
    } else {
      set('accepted', 'passed', checks.length ? 'Accepted' : 'Accepted · no check planned');
      const proof = [work, ...results.map(r => r.card)];
      acceptedAt = Math.max(...proof.map(c => c.endedAt || 0));
      acceptedPos = Math.max(...proof.map(c => c.lastPos));
    }
  }
  if (returned && state !== 'accepted') {
    if (state !== 'blocked') set('blocked', 'blocked', 'Not accepted');
    if (calls.length) reasons.push(`The work order returned before acceptance${status ? ` (${status})` : ''}.`);
  }
  if (!entry) warnings.push('This task ID is not in the lead\'s published plan.');
  warnings.push(...issues);
  for (const c of early) warnings.push(`${who(c.callee)}'s ${checkName(c).toLowerCase()} started before the latest work returned, so it does not count.`);
  for (const d of deps) {
    if (d.task === undefined) warnings.push(`Depends on ${d.id}, which is not in the plan.`);
    else if (d.task === null) warnings.push(`Dependency cycle through ${d.id}.`);
    else if (calls.length && !(d.task.acceptedPos !== null && d.task.acceptedPos < calls[0].firstPos)) warnings.push(`Started before ${d.id} was accepted.`);
  }
  // A fix or check may restate only part of the brief; show what every call asked for.
  const briefs = [...calls.filter(c => !isCheck(c)), ...calls.filter(isCheck)].map(c => c.wo || {});
  const union = field => orderList(...briefs.map(b => b[field] || []));
  return {
    id, entry, owner, checks, deps, state, kind, label, reasons, warnings, dod, acceptedAt, acceptedPos,
    title: entry?.title || calls[0]?.desc || calls[0]?.shortObjective || id,
    criteria: union('criteria'), deliverables: union('deliverables'), verification: union('verification'),
    calls: calls.map((card, i) => ({
      card,
      current: card === work || latest.get(card.callee) === card,
      role: !isCheck(card) ? (i < lastWork ? 'earlier work' : 'work') : firstWork < 0 || i < firstWork ? 'baseline'
        : i < lastWork ? 'earlier check' : early.has(card) ? 'early check' : 'check',
    })),
  };
}

function sessionModel(records, sid, rootAgent, aliases, roster = {}) {
  // Plans name agents as the lead wrote them; match the card's callee form.
  const agent = (name) => {
    const id = displayName(name, aliases);
    return typeof id === 'string' && Object.hasOwn(roster, id.toLowerCase()) ? id.toLowerCase() : id;
  };
  const normalize = plan => plan.map(p => ({ ...p, owner: p.owner && agent(p.owner), checks: [...new Set(p.checks.map(agent))] }));
  return reduce(records.map(r => ({
    ...r,
    callee: displayName(r.callee, aliases),
    name: displayName(r.name, aliases),
    atype: displayName(r.atype, aliases),
    wo: r.wo?.plan?.length ? { ...r.wo, plan: normalize(r.wo.plan) } : r.wo,
    rep: r.rep?.result?.plan?.length ? { ...r.rep, result: { ...r.rep.result, plan: normalize(r.rep.result.plan) } } : r.rep,
  })), sid, displayName(rootAgent, aliases));
}

// Every conversation recorded in this board directory belongs to the same
// project board. Each keeps a stable number (C1, C2, …) stored in index.json.
function projectModel(dir, root, index, roster, aliases) {
  const load = (sid) => {
    const meta = index.roots[sid];
    return { sid, meta, model: sessionModel(loadRecords(dir, sid), sid, meta.agent, aliases, roster) };
  };
  const all = Object.keys(index.roots).sort((a, b) => (index.roots[a].first || 0) - (index.roots[b].first || 0)).map(load);
  // A session with no prompt, call or question (for example a lone sessionEnd) adds nothing to the board.
  let convs = all.filter(c => c.model.prompt || c.model.cards.length || c.model.asks.length);
  if (!convs.length) {
    convs = [all.find(c => c.sid === index.latest) || all.reduce((a, b) => ((b.meta.last || 0) > (a.meta.last || 0) ? b : a))];
  }
  let next = Math.max(index.n || 0, ...convs.map(c => c.meta.n || 0));
  for (const c of convs) if (!c.meta.n) c.meta.n = ++next;
  if (next) index.n = next;
  convs.forEach(c => { c.n = c.meta.n; });
  convs.sort((a, b) => a.n - b.n);
  const multi = convs.length > 1;
  const recency = c => c.model.updatedAt || c.model.startedAt || 0;
  const latest = convs.reduce((a, b) => (recency(b) >= recency(a) ? b : a));
  const issued = new Set();
  const sensitive = caseSensitive(root);
  for (const c of convs) {
    c.model.caseSensitive = sensitive;
    const current = !multi || c === latest;
    c.waiting = waitingForUser(c.model, current).map(q => ({ ...q, conv: c.n }));
    c.state = convState(c.model, current);
    const snapshots = new Map();
    c.model.qaCurrent = ref => {
      if (!snapshots.has(ref.key)) {
        let current;
        try { current = require('./qa-store.cjs').inspect(root,dir,ref).current; }
        catch { current = null; }
        snapshots.set(ref.key,current);
      }
      return snapshots.get(ref.key);
    };
    c.orders = taskOrders(c.model, issued).map(o => Object.assign(o, { conv: c.n }));
    const plan = c.orders.findLast(o => o.coordinated);
    if (plan) c.plan = planOverview(c.model, plan);
    c.objectives = objectives(c.model, c.orders).map(o => Object.assign(o, { conv: c.n }));
  }
  const seq = e => typeof e.key === 'number' ? e.key : 0;
  const timeline = convs.flatMap(c => c.model.timeline.map(e => ({ ...e, conv: c.n })));
  if (multi) timeline.sort((a, b) => a.ts - b.ts || seq(a) - seq(b));
  const orders = numberOrders(convs.flatMap(c => c.orders));
  const evidence = coverage(root, orders);
  return {
    name: path.basename(root), convs, multi, latest, timeline, orders, coverage: evidence,
    deliveries: deliveries(dir, convs, evidence),
    objectives: numberObjectives(convs.flatMap(c => c.objectives)),
  };
}

module.exports = {
  loadRoster, sessionModel, projectModel, TEAMS, agentLabel, activeChains, teamOf, fmtTime, fmtStamp, fmtDuration,
  critiqueRound, callStatus, missingVerdict, executionText, taskDetails, cardView, lanesFor, summary, sessionLabel,
  convState, projectStatus, stageText, objectiveNow, stageBadge, stageFacts, checkResult,
};
