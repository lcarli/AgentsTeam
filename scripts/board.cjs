#!/usr/bin/env node
'use strict';

// AgentsTeam live activity board.
// The plugin's hooks (com.github.copilot/hooks/hooks.json) run this script. It
// records delegation events of AgentsTeam sessions and renders
// .agentsteam/board/board.html and board.md in the project. It must never
// block agent work: failures are silent and the exit code is always 0.
// Only Helena receives the rendered board URL as additional context.
// Sessions that never involve an AgentsTeam agent leave the project untouched.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { PLUGIN_ROOT, PREFIX, loadAgents, vscodeAliases } = require('./roster.cjs');

const EVENT = String(process.argv[2] || '');
const MAX_STDIN = 4 * 1024 * 1024;
const MAX_SCAN = 64 * 1024;
const MAX_DETAIL_ITEMS = 16;
const MAX_DETAIL_TEXT = 1000;
const CRITIQUE_REPORT = 'socrates.report.v1';
const LOCK_WAIT_MS = 4000;
const LOCK_STALE_MS = 10000;
const TIMELINE_MAX = 40;

const TEAMS = [
  { id: 'orchestrator', label: 'Coordination' },
  { id: 'support', label: 'Support' },
  { id: 'development', label: 'Development' },
  { id: 'infrastructure', label: 'Infrastructure and platform' },
  { id: 'security', label: 'Security' },
  { id: 'ai-data', label: 'AI and data' },
  { id: 'other', label: 'Other agents' },
];

const COLUMNS = [
  { id: 'waiting', label: 'Waiting for you' },
  { id: 'progress', label: 'In progress' },
  { id: 'blocked', label: 'Blocked or failed' },
  { id: 'done', label: 'Done' },
];

const ASK_TOOL = /^(ask_user|askuser|vscode_askquestions|askquestions)$/i;
const TASK_TOOL = /^(task|agent|runsubagent)$/i;
const BLOCKED_STATUS = /block|reject|fail|error|unavailable|denied|refused/i;

function main() {
  if (/^(0|off|false|no)$/i.test(process.env.AGENTSTEAM_BOARD || '')) return;
  if (EVENT === 'render') {
    const root = findProjectRoot(process.cwd());
    const dir = boardPath(root);
    if (!exists(path.join(dir, 'index.json'))) return;
    withLock(dir, () => {
      const index = readIndex(dir);
      if (index.latest) renderSession(dir, root, index, index.latest);
    });
    return;
  }
  const payload = readPayload();
  if (!payload) return;
  const root = findProjectRoot(payload.cwd || process.cwd());
  const roster = loadRoster();
  const aliases = vscodeAliases(roster);
  const record = extract(EVENT, payload, aliases);
  if (!record) return;
  const dir = boardPath(root);
  if (!involvesTeam(record, dir, roster, aliases)) return;
  ensureBoardDir(dir);
  withLock(dir, () => {
    const index = readIndex(dir);
    const rootSid = resolveRootSession(record, index);
    if (!rootSid) return;
    record.root = rootSid;
    if (record.aid) index.agents[record.aid] = rootSid;
    const meta = index.roots[rootSid] || (index.roots[rootSid] = { agent: null, first: record.ts });
    meta.last = record.ts;
    if (!meta.agent) meta.agent = detectRootAgent(record.tp || defaultTranscript(rootSid));
    index.latest = rootSid;
    pruneIndex(index);
    record.seq = (index.seq = (index.seq || 0) + 1);
    fs.appendFileSync(sessionFile(dir, rootSid), JSON.stringify(record) + '\n');
    writeAtomic(path.join(dir, 'index.json'), JSON.stringify(index));
    const html = renderSession(dir, root, index, rootSid, roster, aliases);
    if (!record.aid && (EVENT === 'sessionStart' || EVENT === 'userPromptSubmitted') &&
        displayName(meta.agent || record.atype, aliases) === 'helena') {
      const url = pathToFileURL(html);
      if (!url.host) process.stdout.write(JSON.stringify({ additionalContext: `AgentsTeam board URL: ${url.href}` }));
    }
  });
}

// Track a session once it starts with or delegates to an AgentsTeam agent, or
// when the board already tracks it. Nothing is created for other sessions.
function involvesTeam(rec, dir, roster, aliases) {
  const ours = (name) => typeof name === 'string' && Object.hasOwn(roster, displayName(name, aliases));
  if (ours(rec.name) || ours(rec.callee) || ours(rec.atype)) return true;
  const transcript = rec.tp || (rec.sid ? defaultTranscript(rec.sid) : null);
  if (transcript && ours(detectRootAgent(transcript))) return true;
  if (!exists(path.join(dir, 'index.json'))) return false;
  const index = readIndex(dir);
  const rootSid = resolveRootSession(rec, index);
  return Boolean(rootSid && index.roots[rootSid]);
}

function readPayload() {
  let raw = '';
  try {
    const buf = fs.readFileSync(0);
    raw = buf.length > MAX_STDIN ? '' : buf.toString('utf8');
  } catch {
    return null;
  }
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function findProjectRoot(start) {
  let dir = path.resolve(String(start));
  for (let i = 0; i < 40; i++) {
    if (exists(path.join(dir, '.git')) || exists(path.join(dir, '.agentsteam'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(String(start));
}

function boardPath(root) {
  return process.env.AGENTSTEAM_BOARD_DIR
    ? path.resolve(process.env.AGENTSTEAM_BOARD_DIR)
    : path.join(root, '.agentsteam', 'board');
}

function ensureBoardDir(dir) {
  fs.mkdirSync(path.join(dir, 'sessions'), { recursive: true });
  const ignore = path.join(dir, '.gitignore');
  if (!exists(ignore)) fs.writeFileSync(ignore, '# Generated by the AgentsTeam board hook; never commit.\n*\n');
}

function exists(p) {
  try {
    fs.statSync(p);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function withLock(dir, fn) {
  const lock = path.join(dir, '.lock');
  const deadline = Date.now() + LOCK_WAIT_MS;
  let fd = null;
  while (fd === null) {
    try {
      fd = fs.openSync(lock, 'wx');
    } catch (err) {
      if (err.code !== 'EEXIST' && err.code !== 'EPERM' && err.code !== 'EACCES') throw err;
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) fs.rmSync(lock, { force: true });
      } catch {}
      if (Date.now() > deadline) return;
      sleep(20 + Math.floor(Math.random() * 40));
    }
  }
  try {
    fn();
  } finally {
    try { fs.closeSync(fd); } catch {}
    try { fs.rmSync(lock, { force: true }); } catch {}
  }
}

function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  for (let i = 0; i < 5; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (err) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) break;
      sleep(30);
    }
  }
  try {
    fs.writeFileSync(file, text);
  } finally {
    try { fs.rmSync(tmp, { force: true }); } catch {}
  }
}

function readIndex(dir) {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
    if (value && typeof value === 'object') {
      value.agents = value.agents || {};
      value.roots = value.roots || {};
      return value;
    }
  } catch {}
  return { agents: {}, roots: {}, latest: null, seq: 0 };
}

function pruneIndex(index) {
  const roots = Object.entries(index.roots).sort((a, b) => (b[1].last || 0) - (a[1].last || 0));
  if (roots.length <= 50) return;
  const keep = new Set(roots.slice(0, 50).map(([sid]) => sid));
  for (const sid of Object.keys(index.roots)) if (!keep.has(sid)) delete index.roots[sid];
  for (const [aid, sid] of Object.entries(index.agents)) if (!keep.has(sid)) delete index.agents[aid];
}

function safeId(value) {
  return String(value || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
}

function sessionFile(dir, rootSid) {
  return path.join(dir, 'sessions', `${safeId(rootSid)}.jsonl`);
}

function clip(value, max) {
  if (value === undefined || value === null) return null;
  const text = String(typeof value === 'string' ? value : JSON.stringify(value)).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function extract(event, p, aliases) {
  const base = {
    ev: event,
    ts: Number(p.timestamp) || Date.now(),
    sid: p.sessionId || null,
    aid: p.agentId || null,
    atype: p.agentType || null,
    paid: p.parentAgentId || null,
    tp: p.transcriptPath || null,
  };
  switch (event) {
    case 'sessionStart':
      return { ...base, source: clip(p.source, 40), prompt: clip(p.initialPrompt, 300) };
    case 'userPromptSubmitted':
      return { ...base, prompt: base.aid ? null : clip(p.prompt, 300) };
    case 'preToolUse':
    case 'postToolUse':
    case 'postToolUseFailure': {
      const tool = String(p.toolName || '');
      const args = p.toolArgs && typeof p.toolArgs === 'object' ? p.toolArgs : {};
      const rec = { ...base, tool, tcid: p.toolCallId || null };
      if (TASK_TOOL.test(tool)) {
        rec.kind = 'task';
        rec.callee = clip(args.agent_type || args.agentName || args.name, 60);
        if (event === 'preToolUse') {
          rec.desc = clip(args.description, 160);
          rec.wo = parseWorkOrder(args.prompt, displayName(rec.callee, aliases));
        }
      } else if (ASK_TOOL.test(tool)) {
        rec.kind = 'ask';
        if (event === 'preToolUse') rec.q = clip(args.message || args.question || args.prompt || args.questions, 300);
      } else {
        return null;
      }
      if (event === 'postToolUse' || event === 'postToolUseFailure') {
        const result = p.toolResult || {};
        rec.rtype = event === 'postToolUseFailure' ? 'failure' : clip(result.resultType, 30);
        const failed = rec.rtype && !/^success$/i.test(rec.rtype);
        if (rec.kind === 'task') rec.rep = parseReport(result.textResultForLlm, failed);
        if (failed) {
          const error = p.error || result.error;
          rec.err = clip(typeof error === 'string' ? error : error?.message || error?.reason, MAX_SCAN);
        }
      }
      return rec;
    }
    case 'subagentStart':
      return { ...base, name: clip(p.agentName, 60) };
    case 'subagentStop':
      return { ...base, name: clip(p.agentName, 60), stop: clip(p.stopReason, 40), rep: parseReport(p.response) };
    case 'agentStop':
      return { ...base, stop: clip(p.stopReason, 40) };
    case 'sessionEnd':
      return { ...base, reason: clip(p.reason, 40) };
    case 'errorOccurred':
      return { ...base, err: clip(p.error && p.error.message ? p.error.message : p.error, 200) };
    default:
      return null;
  }
}

function resolveRootSession(rec, index) {
  const fromTranscript = rec.tp && /[\\/]([0-9A-Za-z-]{8,})[\\/]events\.jsonl$/.exec(rec.tp);
  if (fromTranscript) return safeId(fromTranscript[1]);
  if (!rec.aid) return safeId(rec.sid);
  if (index.agents[rec.aid]) return index.agents[rec.aid];
  if (rec.paid) {
    if (index.agents[rec.paid]) return index.agents[rec.paid];
    return safeId(rec.paid);
  }
  return safeId(rec.sid);
}

function defaultTranscript(rootSid) {
  const home = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  return path.join(home, 'session-state', safeId(rootSid), 'events.jsonl');
}

// The session transcript records which custom agent the user selected.
// Returns null when it cannot tell yet, so a later event can retry.
function detectRootAgent(transcriptPath) {
  let fd;
  try {
    fd = fs.openSync(transcriptPath, 'r');
    const buf = Buffer.alloc(256 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    let sawUserMessage = false;
    for (const line of buf.toString('utf8', 0, n).split('\n')) {
      if (line.includes('"type":"user.message"')) sawUserMessage = true;
      if (!line.includes('"subagent.selected"')) continue;
      try {
        const data = JSON.parse(line).data || {};
        if (data.agentName) return clip(data.agentName, 60);
      } catch {}
    }
    return sawUserMessage ? '(default agent)' : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch {}
  }
}

function findJsonObjects(text) {
  const out = [];
  const fence = /```(?:json)?\s*\n([\s\S]*?)```/g;
  let m;
  while ((m = fence.exec(text)) !== null) {
    const value = tryJson(m[1]);
    if (value) out.push(value);
  }
  if (out.length) return out;
  const whole = tryJson(text);
  if (whole) return [whole];
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const value = tryJson(text.slice(start, end + 1));
    if (value) out.push(value);
  }
  return out;
}

function tryJson(text) {
  try {
    const value = JSON.parse(String(text).trim());
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function detailText(value, max = MAX_DETAIL_TEXT) {
  return typeof value === 'string' ? clip(value, max) || null : null;
}

function orderList(...lists) {
  const items = [...new Set(lists.flat().map(value => detailText(value)).filter(Boolean))];
  if (items.length <= MAX_DETAIL_ITEMS) return items;
  return [...items.slice(0, MAX_DETAIL_ITEMS), `… ${items.length - MAX_DETAIL_ITEMS} more not recorded`];
}

function parseWorkOrder(prompt, callee) {
  if (typeof prompt !== 'string' || !prompt) return null;
  const text = prompt.length > MAX_SCAN ? prompt.slice(0, MAX_SCAN) : prompt;
  const obj = findJsonObjects(text)[0] || {};
  // Rafael can send a plan covering several contacts. Keep only this recipient's work.
  const stream = callee && Array.isArray(obj.workstreams)
    ? obj.workstreams.find(item => item?.contact === callee) : null;
  const roundText = Array.isArray(obj.workstreams) ? JSON.stringify(stream?.inputs || []) : text;
  const roundMatch = /round["']?\s*[:=]\s*["']?([1-9])/i.exec(roundText);
  const wo = {
    v: detailText(obj.version, 60),
    op: detailText(obj.operation || obj.mode || obj.type, 40),
    obj: detailText(obj.objective || obj.goal || obj.title),
    round: Number.isInteger(obj.round) ? obj.round : roundMatch ? Number(roundMatch[1]) : null,
    assignment: detailText(stream?.assignment || obj.assignment),
    deliverables: orderList(stream?.deliverables, obj.deliverables),
    criteria: orderList(stream?.acceptance_criteria, obj.acceptance_criteria, obj.criteria),
    verification: orderList(stream?.verification, obj.verification, obj.expected_evidence),
  };
  return Object.values(wo).some(value => Array.isArray(value) ? value.length : value) ? wo : null;
}

function critiqueItems(items, fields) {
  if (!Array.isArray(items)) return [];
  const selected = [];
  for (const item of items) {
    const id = detailText(item?.id, 40);
    if (!id) continue;
    const entry = { id };
    for (const key of fields) {
      const text = detailText(item[key], key === 'severity' || key === 'status' ? 40 : MAX_DETAIL_TEXT);
      if (text) entry[key] = text;
    }
    selected.push(entry);
    if (selected.length === MAX_DETAIL_ITEMS) break;
  }
  return selected;
}

function reportReasons(obj, scan, questions, failed) {
  const reasons = new Set();
  const add = value => {
    if (typeof value === 'string' && value.trim()) reasons.add(clip(value, MAX_SCAN));
  };
  for (const q of questions) add(q.question);
  add(obj.blocked_reason);
  add(obj.rejection_reason);
  if (!failed && !questions.length && !reasons.size) return [];
  add(obj.reason);
  add(obj.error?.message || obj.error);
  add(/^Blocker:[ \t]*(.+)$/im.exec(scan)?.[1]);
  if (reasons.size) return [...reasons];

  // Older reports may explain a refusal only in a failed handoff or finding.
  add(obj.message);
  add(obj.summary);
  for (const key of ['assignments', 'verification', 'lead_responses']) {
    if (!Array.isArray(obj[key])) continue;
    for (const item of obj[key]) {
      if (item?.delivery === 'failed' || item?.verdict === 'fail' || BLOCKED_STATUS.test(item?.status)) add(item?.summary);
    }
  }
  if (reasons.size) return [...reasons];
  for (const key of ['findings', 'not_verified', 'limitations']) {
    if (!Array.isArray(obj[key])) continue;
    for (const item of obj[key]) add(item?.claim || item);
  }
  return [...reasons];
}

function parseReport(text, toolFailed = false) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const scan = text.length > MAX_SCAN ? text.slice(-MAX_SCAN) : text;
  const objs = findJsonObjects(scan);
  const obj = objs.length ? objs[objs.length - 1] : null;
  if (!obj) {
    if (toolFailed) return { reasons: [clip(text, MAX_SCAN)] };
    return { note: clip(text, 160) };
  }
  const status = clip(obj.status || obj.state || obj.outcome, 60);
  const verdict = clip(obj.verdict || obj.overall_verdict, 40);
  const findings = Array.isArray(obj.findings) ? obj.findings.length : null;
  const questions = Array.isArray(obj.open_questions) ? obj.open_questions.filter(q => q?.blocking === true) : [];
  const failed = toolFailed || BLOCKED_STATUS.test(status) || /^fail$/i.test(verdict);
  const report = {
    v: clip(obj.version, 60),
    status,
    verdict,
    assessment: clip(obj.assessment, 40),
    round: Number.isInteger(obj.round) ? obj.round : null,
    findings,
    blocking: questions.length,
    reasons: reportReasons(obj, scan, questions, failed),
  };
  if (obj.version === CRITIQUE_REPORT) {
    report.findingDetails = critiqueItems(obj.findings, ['severity', 'location', 'claim', 'evidence', 'suggested_change']);
    report.priorFindings = critiqueItems(obj.prior_findings, ['status', 'evidence']);
    report.priorCount = Array.isArray(obj.prior_findings) ? obj.prior_findings.length : 0;
  }
  return report;
}

function mergeFindings(previous = [], next = []) {
  const byId = new Map();
  for (const item of [...previous, ...next]) byId.set(item.id, { ...byId.get(item.id), ...item });
  return [...byId.values()].slice(0, MAX_DETAIL_ITEMS);
}

// A tool result can repeat just the status or part of the subagent's report.
function mergeReport(previous, next) {
  if (!previous || !next) return next || previous;
  const report = {
    ...(next.status || next.verdict ? next : previous),
    blocking: Math.max(previous.blocking || 0, next.blocking || 0),
    reasons: [...new Set([...(previous.reasons || []), ...(next.reasons || [])])],
  };
  if (previous.v === CRITIQUE_REPORT || next.v === CRITIQUE_REPORT) {
    report.v = CRITIQUE_REPORT;
    report.round = next.round ?? previous.round;
    report.assessment = next.assessment || previous.assessment;
    report.findingDetails = mergeFindings(previous.findingDetails, next.findingDetails);
    report.priorFindings = mergeFindings(previous.priorFindings, next.priorFindings);
    if (previous.findings != null || next.findings != null) {
      report.findings = Math.max(previous.findings || 0, next.findings || 0, report.findingDetails.length);
    }
    report.priorCount = Math.max(previous.priorCount || 0, next.priorCount || 0, report.priorFindings.length);
  }
  return report;
}

function loadRecords(dir, rootSid) {
  let text = '';
  try {
    text = fs.readFileSync(sessionFile(dir, rootSid), 'utf8');
  } catch {
    return [];
  }
  const records = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    try {
      records.push(JSON.parse(line));
    } catch {}
  }
  return records.sort((a, b) => a.ts - b.ts || a.seq - b.seq);
}

// Team lanes follow the hierarchy of the agents shipped in this plugin.
function loadRoster() {
  const roster = {};
  for (const [id, info] of Object.entries(loadAgents())) {
    roster[id] = { team: TEAMS.some((t) => t.id === info.team) ? info.team : 'other', role: roleOf(info.description), file: info.file };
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
    timeline: [],
  };
  const byCall = new Map();
  const byChild = new Map();
  const nameOf = (rec) => (rec.aid ? rec.atype || byChild.get(rec.aid)?.callee || 'agent' : model.rootAgent);
  const callerId = (rec) => rec.aid || rootSid;
  let turn = 0;
  const push = (rec, text, card = null) => {
    // Parallel calls and returns can share a timestamp. Persist the hook sequence instead.
    const key = Number.isSafeInteger(rec.seq) ? rec.seq : `legacy-${model.timeline.length}`;
    if (card) {
      card.key ??= key;
      card.turn ??= turn;
      card.lastEvent = key;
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
          model.prompt = model.prompt || rec.prompt;
          model.state = 'running';
          for (const ask of model.asks) ask.open = false;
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
            queuedAt: rec.ts,
          });
          model.cards.push(card);
          byCall.set(card.id, card);
          push(rec, `${card.callerName} → ${card.callee}: ${card.desc || card.shortObjective || 'new task'}`, card);
        } else if (rec.kind === 'ask') {
          model.asks.push({ id: rec.tcid || `seq-${rec.seq}`, caller: callerId(rec), by: nameOf(rec), q: rec.q, ts: rec.ts, open: true });
          push(rec, `${nameOf(rec)} asks you: ${rec.q || 'a question'}`);
        }
        break;
      case 'subagentStart': {
        const parent = rec.paid || rootSid;
        const open = (c) => !c.child && c.callee === rec.name && c.state === 'progress';
        let card = model.cards.find((c) => open(c) && c.caller === parent) || model.cards.find(open);
        if (!card) {
          card = newCard({
            id: `agent-${rec.aid}`,
            caller: parent,
            callerName: byChild.get(parent)?.callee || model.rootAgent,
            callee: rec.name || 'agent',
            queuedAt: rec.ts,
          });
          model.cards.push(card);
          push(rec, `${card.callerName} → ${card.callee}: started`, card);
        }
        card.child = rec.aid;
        card.startedAt = rec.ts;
        if (rec.aid) byChild.set(rec.aid, card);
        break;
      }
      case 'subagentStop': {
        const card = byChild.get(rec.aid);
        if (card) {
          card.report = mergeReport(card.report, rec.rep);
          if (card.id.startsWith('agent-')) {
            finishCard(card, rec, 'success', null);
            push(rec, `${card.callee} → ${card.callerName}: ${outcomeText(card)}`, card);
          }
        }
        break;
      }
      case 'postToolUse':
      case 'postToolUseFailure':
        if (rec.kind === 'task') {
          let card = rec.tcid ? byCall.get(rec.tcid) : null;
          if (!card) card = model.cards.find((c) => c.state === 'progress' && c.callee === rec.callee && c.caller === callerId(rec));
          if (card && card.state === 'progress') {
            card.report = mergeReport(card.report, rec.rep);
            finishCard(card, rec, rec.ev === 'postToolUseFailure' ? 'failure' : rec.rtype, rec.err);
            push(rec, rec.ev === 'postToolUseFailure' && !card.child
              ? `${card.callerName} → ${card.callee}: call ${outcomeText(card)}`
              : `${card.callee} → ${card.callerName}: ${outcomeText(card)}`, card);
          }
        } else if (rec.kind === 'ask') {
          const ask = model.asks.find((a) => a.open && (!rec.tcid || a.id === rec.tcid));
          if (ask) ask.open = false;
          push(rec, `You answered ${nameOf(rec)}`);
        }
        break;
      case 'agentStop':
        if (!rec.aid) {
          model.state = 'idle';
          push(rec, `${model.rootAgent} finished its reply`);
        }
        break;
      case 'sessionEnd':
        if (!rec.aid) {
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

function fmtDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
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
    ['Operation', wo.op], ['Assignment', wo.assignment], ['Objective', wo.obj !== wo.assignment && wo.obj],
  ], 'Requirements', [
    ['Deliverables', wo.deliverables], ['Acceptance criteria', wo.criteria], ['Verification', wo.verification],
  ]);
  if (!sections.length) add('Work order', [['', 'No order details were recorded for this call.']]);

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
  if (card.state === 'progress') badges.push(isWaitingOnChild(model, card) ? 'waiting on a delegate' : 'working');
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

function waitingForUser(model) {
  const waiting = model.asks.filter((a) => a.open).map((ask) => ({
    title: ask.by, role: 'asks you', from: null, lines: [ask.q || 'Answer the question in chat.'],
    badges: ['question'], time: fmtTime(ask.ts), state: 'waiting',
  }));
  if (model.state === 'idle' && !waiting.length) {
    waiting.push({
      title: model.rootAgent, role: 'replied', from: null, lines: ['Your turn: read the reply in chat, then answer or approve.'],
      badges: ['turn finished'], time: fmtTime(model.updatedAt), state: 'waiting',
    });
  }
  return waiting;
}

function lanesFor(model, roster, now) {
  const lanes = new Map(TEAMS.map((t) => [t.id, { waiting: [], progress: [], blocked: [], done: [] }]));
  for (const card of model.cards) {
    lanes.get(teamOf(roster, card.callee))[card.state].push(cardView(model, roster, card, now));
  }
  lanes.get(teamOf(roster, model.rootAgent)).waiting.push(...waitingForUser(model));
  return lanes;
}

function summary(model) {
  const count = (state) => model.cards.filter((c) => c.state === state).length;
  return {
    tasks: model.cards.length,
    progress: count('progress'),
    blocked: count('blocked'),
    done: count('done'),
    critiques: model.cards.filter((c) => c.callee === 'socrates').length,
    agents: new Set(model.cards.map((c) => c.callee)).size,
  };
}

function sessionLabel(model) {
  if (model.state === 'ended') return 'session ended';
  if (model.state === 'idle') return 'waiting for you';
  return 'working';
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

function agentLabel(name) {
  return name.charAt(0).toUpperCase() + name.slice(1);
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
  const asking = new Set(model.asks.filter(a => a.open).map(a => a.caller));
  for (const c of model.cards) {
    const parent = parents.get(c.caller);
    const view = {
      card: c, parent, children: [], name: agentLabel(c.callee), from: agentLabel(c.callerName),
      team: TEAMS.find(t => t.id === teamOf(roster, c.callee)).label,
      role: roster[c.callee]?.role, title: c.desc || c.shortObjective || 'Delegated task',
      duration: fmtDuration((c.endedAt || (c.outcome === 'interrupted' ? model.updatedAt : now)) - c.queuedAt),
      issue: c.state === 'blocked' || /^fail$/i.test(c.report?.verdict),
    };
    views.set(c, view);
    if (c.child) parents.set(c.child, view);
    if (parent) parent.children.push(view);

    // There is no retry ID. Link only sequential calls in the same turn and
    // delegation branch, without treating a later call as a resolution.
    const key = caller => JSON.stringify([c.turn, caller, c.callee]);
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
    if (c.state === 'progress') {
      if (asking.has(c.child) || model.state === 'idle') {
        v.kind = 'waiting';
        v.label = 'Waiting for you';
      } else if (delegates.length) {
        v.kind = 'waiting';
        v.label = `Waiting on ${delegates.map(child => child.name).join(' & ')}`;
      } else {
        v.kind = 'working';
        v.label = 'Working';
      }
    } else if (c.state === 'blocked') {
      v.kind = /^tool |fail|error/i.test(c.outcome) ? 'failed' : 'blocked';
      v.label = c.outcome === 'interrupted' ? 'Interrupted' : agentLabel(v.kind);
    } else if (v.issue) {
      v.kind = 'failed';
      v.label = 'Verdict: fail';
    } else {
      v.kind = /^pass$/i.test(c.report?.verdict) ? 'passed' : 'done';
      v.label = agentLabel(v.kind);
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

function renderCard(v) {
  return `<button class="card ${v.kind}" data-open="event-${v.card.lastEvent}">
    ${identity(v)}
    <span class="title">${esc(v.title)}${v.note ? `<span class="note">${esc(v.note)}</span>` : ''}</span>
    <span class="meta row">From ${esc(v.from)} · ${esc(v.team)}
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

function renderEvent(e, v) {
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
  return `<li>${phase}<button class="event" id="event-${e.key}"${v ? ` data-call="${v.card.key}"` : ''}${issue ? ' data-issue' : ''}>
    <time class="muted">${fmtTime(e.ts)}</time><span class="marker ${kind}">${icon(kind === 'passed' ? 'done' : kind)}</span>
    <span class="row route">${route}</span><span class="description muted">${esc(text)}</span>${badge(kind, label, false)}
  </button></li>`;
}

function renderChains(model, views, status) {
  const person = (name, active = false) => `<span class="row${active ? ' active' : ''}">${avatar(name)}${esc(agentLabel(name))}${active ? icon('working') : ''}</span>`;
  const branches = new Map();
  for (const chain of activeChains(model)) {
    const leaf = chain.at(-1);
    if (!branches.has(leaf.caller)) branches.set(leaf.caller, { path: chain.slice(0, -1), leaves: [] });
    branches.get(leaf.caller).leaves.push(person(leaf.callee, views.get(leaf).kind === 'working'));
  }
  if (!branches.size) {
    return `<div class="chain row">${status === 'working' ? person(model.rootAgent, true) : esc(status)}</div>`;
  }
  return [...branches.values()].map(({ path, leaves }) => {
    const names = [model.rootAgent, ...path.map(c => c.callee)].map(name => person(name));
    return `<div class="chain row">${names.join(icon('arrow'))}${icon('arrow')}${leaves.join(' &amp; ')}</div>`;
  }).join('');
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
    if (!later.length) return `<div>${cards}</div>`;
    const summary = later.map(v => `${esc(v.from)} → ${esc(v.name)} · ${esc(v.label)}`).join('<br>');
    return `<div>${cards}<button class="follow row muted" data-open="event-${later[0].card.key}">
      ${icon('retry')}<span><strong>Later activity · View workflow</strong>${summary}</span>${icon('chevron')}</button></div>`;
  }).join('');
}

function renderHtml(model, roster, now) {
  const views = htmlCards(model, roster, now);
  const tasks = [...views.values()];
  const sum = summary(model);
  const waiting = waitingForUser(model);
  const status = waiting.length ? 'waiting for you' : sessionLabel(model);
  const progress = tasks.filter(v => v.card.state === 'progress');
  const working = progress.filter(v => v.kind === 'working');
  const blocked = tasks.filter(v => v.card.state === 'blocked').sort((a, b) => a.card.endedAt - b.card.endedAt);
  const done = tasks.filter(v => v.card.state === 'done').sort((a, b) => b.card.endedAt - a.card.endedAt);
  const lane = (kind, title, count, content, caption = '') =>
    `<section class="lane"><h2 class="row"><span class="row ${kind}">${icon(kind)}</span>${title}
      <span class="count">${count}</span><small>${caption}</small></h2>
      <div class="stack">${content || '<p class="empty">No tasks here.</p>'}</div></section>`;
  const board = [
    lane('progress', 'In progress', sum.progress,
      [...working, ...progress.filter(v => v.kind === 'waiting').reverse()].map(renderCard).join(''), `${working.length} working`),
    lane('blocked', 'Blocked or failed', sum.blocked, renderIncidents(blocked), blocked.length && blocked.every(v => v.next) ? 'Earlier calls' : ''),
    lane('done', 'Done', sum.done, done.map(renderCard).join('')),
  ].join('');
  const fields = {
    ...brandFields(),
    session: esc(model.rootSid), status, updated: fmtTime(now), started: fmtTime(model.startedAt),
    root: esc(model.rootAgent), prompt: esc(model.prompt || 'AgentsTeam activity'),
    avatars: avatarStyles([model.rootAgent, ...tasks.map(v => v.card.callee), ...waiting.map(q => q.title)], roster),
    chains: renderChains(model, views, status),
    totals: `${sum.tasks} tasks · ${sum.agents} agents${sum.critiques ? ` · ${sum.critiques}/3 critique rounds` : ''}`,
    waiting: waiting.length,
    questions: waiting.map(q => `<div class="question"><strong class="row">${avatar(q.title)}${esc(q.title)} · ${esc(q.role)} · ${esc(q.time)}</strong>
      <p>${esc(q.lines[0])}</p></div>`).join(''),
    board,
    events: model.timeline.map(e => renderEvent(e, views.get(e.card))).join('') || '<li class="empty">No events yet.</li>',
    details: tasks.map(renderDetails).join(''),
  };
  const template = fs.readFileSync(path.join(__dirname, 'board.template.html'), 'utf8');
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => fields[key]);
}

function mdText(value) {
  return String(value ?? '')
    .replace(/([\\`*_[\]#])/g, '\\$1')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\|/g, '&#124;');
}

function renderMd(model, roster, now) {
  const lanes = lanesFor(model, roster, now);
  const sum = summary(model);
  const chains = activeChains(model);
  const out = [`# AgentsTeam board: ${sessionLabel(model)}`, ''];
  out.push(`Started with **${mdText(model.rootAgent)}** at ${fmtTime(model.startedAt)}.${model.prompt ? ` Prompt: ${mdText(model.prompt)}` : ''}`, '');
  out.push('## Now', '');
  if (chains.length) for (const chain of chains) out.push(`- ${mdText(chainText(model, chain))}`);
  else out.push(`- ${mdText(model.state === 'running' ? `${model.rootAgent} ▶ working` : sessionLabel(model))}`);
  const stats = [`${sum.tasks} tasks`, `${sum.progress} in progress`, `${sum.blocked} blocked or failed`, `${sum.done} done`, `${sum.agents} agents involved`];
  if (sum.critiques) stats.push(`critique rounds: ${sum.critiques}/3`);
  out.push('', stats.join(' · '), '');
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
  out.push('', '## Timeline', '');
  for (const e of model.timeline.slice(-TIMELINE_MAX).reverse()) out.push(`- \`${fmtTime(e.ts)}\` ${mdText(e.text)}`);
  const details = [];
  for (const card of model.cards) {
    const sections = taskDetails(card);
    const heading = [fmtTime(card.queuedAt), agentLabel(card.callee), card.desc, critiqueRound(card)].filter(Boolean);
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
  if (details.length) out.push('', '## Task details', '', ...details);
  out.push('', `_Updated ${fmtTime(now)}. Generated from Copilot hook events. This is a live view, not project memory or verification evidence. "Done" means the agent returned, not that its result was accepted._`, '');
  return out.join('\n');
}

function displayName(name, aliases) {
  if (typeof name !== 'string') return name;
  if (aliases.has(name)) return aliases.get(name);
  if (name.toLowerCase().startsWith(PREFIX)) return name.slice(PREFIX.length);
  return /^vscode-agent-[0-9a-f]{40}$/.test(name) ? `custom agent ${name.slice(13, 21)}` : name;
}

function renderSession(dir, root, index, rootSid, roster = loadRoster(), aliases = vscodeAliases(roster)) {
  const records = loadRecords(dir, rootSid).map((r) => ({
    ...r,
    callee: displayName(r.callee, aliases),
    name: displayName(r.name, aliases),
    atype: displayName(r.atype, aliases),
  }));
  const model = reduce(records, rootSid, displayName(index.roots[rootSid]?.agent, aliases));
  const now = Date.now();
  const html = path.join(dir, 'board.html');
  writeAtomic(html, renderHtml(model, roster, now));
  writeAtomic(path.join(dir, 'board.md'), renderMd(model, roster, now));
  return html;
}

try {
  main();
} catch {
  // Never let the board affect agent work.
}
process.exitCode = 0;
