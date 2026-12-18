#!/usr/bin/env node
'use strict';

// AgentsTeam live activity board.
// The plugin's hooks (com.github.copilot/hooks/hooks.json) run this script. It
// records delegation events of AgentsTeam sessions and publishes HTML and
// Markdown views under .agentsteam/board/ in the project. Observation never
// blocks work. Structured assignment validation runs before observation.
// Only Helena receives the rendered board URL as additional context. The
// subagentStop command also handles file delivery before optional observation.
// Sessions that never involve an AgentsTeam agent leave the project untouched.

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { PLUGIN_ROOT, PREFIX, loadAgents, vscodeAliases, resolveAgent } = require('./roster.cjs');
const { handoff, referenceIds, previewContext, redactReferences } = require('./handoff.cjs');
const events = require('./events.cjs');
const { caseSensitive, resourceConflict } = require('./resources.cjs');

const EVENT = String(process.argv[2] || '');
const MAX_STDIN = 4 * 1024 * 1024;
const MAX_SCAN = 64 * 1024;
const MAX_DETAIL_ITEMS = 16;
const MAX_DETAIL_TEXT = 1000;
const CRITIQUE_REPORT = 'socrates.report.v1';
const COORDINATOR_REPORT = 'rafael.work-order.v1';
const COORDINATOR = 'rafael';
const LOCK_WAIT_MS = 4000;
const LOCK_STALE_MS = 10000;
const TIMELINE_MAX = 40;
const MAX_PLAN_TASKS = 40;
const MAX_TASK_ID = 40;
const WO_ID = /^WO-[1-9]\d{0,11}$/;
const ACTIVITY_ID = /^\d{8}-[a-zA-Z0-9_-]{1,80}$/;
const LEADS = new Set(['bruno', 'sofia', 'marina', 'victor']);
const CONTACTS = new Set([...LEADS, 'olivia', 'alexandre', 'tomas']);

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

const ASK_TOOL = /^(ask_user|askuser|vscode_askquestions|askquestions)$/i;
const TASK_TOOL = /^(task|agent|runsubagent)$/i;
const BLOCKED_STATUS = /block|reject|fail|error|unavailable|denied|refused/i;
const DELIVERED = new Set(['completed', 'proposal_ready', 'applied', 'verified', 'evaluation_complete']);

function main() {
  const disabled = /^(0|off|false|no)$/i.test(process.env.AGENTSTEAM_BOARD || '');
  if (disabled && !['subagentStop', 'preToolUse'].includes(EVENT)) return;
  if (EVENT === 'render') {
    const root = findProjectRoot(process.cwd());
    const dir = boardPath(root);
    if (!exists(path.join(dir, 'sessions'))) return;
    withLock(dir, () => {
      const index = readProjectIndex(dir);
      drain(dir, index, loadRoster());
      if (!Object.keys(index.roots).length) return;
      renderProject(dir, root, index);
    });
    return;
  }
  const payload = readPayload();
  if (!payload) return;
  const shell = EVENT === 'postToolUse' && /^(powershell|bash)$/.test(payload.toolName);
  const execution = shell && verificationRun(payload);
  if (shell && !execution) return;
  const roster = loadRoster();
  const aliases = vscodeAliases(roster);
  if (EVENT === 'preToolUse') {
    const reason = assignmentError(payload, roster, aliases);
    if (reason) {
      process.stdout.write(JSON.stringify({ permissionDecision: 'deny', permissionDecisionReason: `AgentsTeam: ${reason}` }));
      return;
    }
    if (disabled) return;
  }
  let transfer, final;
  if (EVENT === 'subagentStop') {
    const id = resolveAgent(payload.agentName || payload.agentType, roster, aliases, payload.agentDescription);
    final = finalReport(payload.response);
    transfer = handoff(payload, id, final);
    if (transfer) process.stdout.write(JSON.stringify({ modifiedResponse: transfer.response }));
    if (disabled) return;
  }
  const root = findProjectRoot(payload.cwd || process.cwd());
  const record = extract(EVENT, payload, aliases, final, execution);
  if (!record) return;
  if (transfer?.receipt) record.receipt = transfer.receipt;
  if (transfer?.failure) record.rep = parseReport(transfer.response);
  const dir = boardPath(root);
  if (execution && !exists(path.join(dir, 'index.json'))) return;
  if (!involvesTeam(record, dir, roster, aliases)) return;
  ensureBoardDir(dir);
  const transcriptRoot = transcriptSession(record.tp);
  const agent = record.tp && detectRootAgent(record.tp);
  delete record.tp;
  try {
    events.capture(dir, record, transcriptRoot, agent);
  } catch (err) {
    fs.writeFileSync(path.join(dir, 'capture-error.json'), JSON.stringify({
      at: Date.now(), code: err.code || 'capture failed',
    }));
    throw err;
  }
  withLock(dir, () => {
    const index = readProjectIndex(dir);
    const observed = drain(dir, index, roster, aliases, record.eid);
    if (!Object.keys(index.roots).length) return;
    const board = renderProject(dir, root, index, roster, aliases);
    const rootSid = observed?.root || transcriptRoot || resolveRootSession(record, index);
    const meta = index.roots[rootSid];
    if (!meta) return;
    if (record.preview && (record.tcid || record.handle)) {
      const model = board.project.convs.find(c => c.sid === rootSid)?.model;
      const call = model?.cards.find(c => c.caller === (record.aid || rootSid) &&
        (record.kind === 'task' ? c.id === record.tcid : observed ? c.previewSeq === observed.seq : c.handle === record.handle));
      const ref = call?.receipt?.issued || call?.receipt?.report;
      if (ref) {
        const context = previewContext(rootSid, payload.cwd, ref);
        process.stdout.write(JSON.stringify({ additionalContext: context }));
      }
    }
    if (!record.aid && (EVENT === 'sessionStart' || EVENT === 'userPromptSubmitted') &&
        displayName(meta.agent || record.atype, aliases) === 'helena') {
      const url = pathToFileURL(board.html);
      if (!url.host) process.stdout.write(JSON.stringify({ additionalContext: boardContext(url.href, board.project, rootSid) }));
    }
  });
}

function activeVerification(record, index, records, aliases, roster) {
  const { root, aid, execution } = record;
  if (index.agents[aid] !== root) return false;
  const model = sessionModel(records, root, index.roots[root]?.agent, aliases, roster);
  const active = id => model.cards.find(c => c.child === id && c.state === 'progress' && !c.stopped && !c.linkIssue);
  const check = active(aid);
  if (check?.callee !== 'pedro' || !check.wo?.qa || check.wo.task !== execution.wo) return false;
  const lead = active(check.caller);
  return lead?.callee === 'bruno' && lead.wo?.id === execution.wo && !lead.wo.issue;
}

function drain(dir, index, roster, aliases = vscodeAliases(roster), wanted) {
  const batch = events.queued(dir);
  if (!batch.length) return;
  const sessions = new Map();
  let observed;
  for (const { record, transcriptRoot, agent } of batch) {
    const sid = transcriptRoot || resolveRootSession(record, index);
    if (!sid) continue;
    record.root = sid;
    if (!sessions.has(sid)) {
      const records = loadRecords(dir, sid);
      for (const r of records) if (Number.isSafeInteger(r.seq)) index.seq = Math.max(index.seq || 0, r.seq);
      sessions.set(sid, records);
    }
    const records = sessions.get(sid);
    const prior = records.find(r => r.eid === record.eid);
    if (!prior) {
      if (record.execution && !activeVerification(record, index, records, aliases, roster)) continue;
      record.seq = (index.seq = (index.seq || 0) + 1);
      events.append(sessionFile(dir, sid), record);
      records.push(record);
    }
    if (record.aid) index.agents[record.aid] = sid;
    const meta = index.roots[sid] || (index.roots[sid] = { agent: null, first: record.ts });
    meta.last = Math.max(meta.last || 0, record.ts);
    if (!meta.agent) meta.agent = agent || detectRootAgent(defaultTranscript(sid));
    if (!prior) index.latest = sid;
    if (record.eid === wanted) observed = prior || record;
  }
  writeAtomic(path.join(dir, 'index.json'), JSON.stringify(index));
  for (const { file } of batch) fs.unlinkSync(file);
  return observed;
}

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

// Earlier versions kept only the 50 most recent roots in the index. Recover
// missing entries from this board's logs before assigning new event numbers.
function readProjectIndex(dir) {
  const index = readIndex(dir);
  for (const file of fs.readdirSync(path.join(dir, 'sessions'), { withFileTypes: true })) {
    if (!file.isFile() || !file.name.endsWith('.jsonl')) continue;
    const sid = path.basename(file.name, '.jsonl');
    if (!sid || safeId(sid) !== sid || Object.hasOwn(index.roots, sid)) continue;
    const records = loadRecords(dir, sid);
    if (!records.some(r => (r.root || r.sid) === sid)) continue;
    const root = records.find(r => !r.aid && r.atype && r.atype !== 'main');
    index.roots[sid] = { agent: root?.atype || null, first: records[0].ts, last: records.at(-1).ts };
    for (const r of records) {
      if (r.aid && !Object.hasOwn(index.agents, r.aid)) index.agents[r.aid] = sid;
      if (Number.isSafeInteger(r.seq)) index.seq = Math.max(index.seq || 0, r.seq);
    }
  }
  return index;
}

function safeId(value) {
  return String(value || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
}

function sessionFile(dir, rootSid) {
  return path.join(dir, 'sessions', `${safeId(rootSid)}.jsonl`);
}

function clip(value, max) {
  if (value === undefined || value === null) return null;
  const text = redactReferences(String(typeof value === 'string' ? value : JSON.stringify(value))).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// Only tagged, finished checks are eligible. No commands, paths, free text or
// subprocess output go to disk, and a successful tool call is not an exit code.
function verificationRun(p) {
  if (typeof p.toolArgs?.description !== 'string') return null;
  const match = /^ATLAS verify (WO-[1-9]\d{0,11}) (suite|cases|identity)$/.exec(p.toolArgs?.description);
  if (!match) return null;
  const result = p.toolResult;
  const text = typeof result?.textResultForLlm === 'string' ? result.textResultForLlm : '';
  const footer = /<shellId: [\w.-]+ completed with exit code (-?\d+)>[\r\n]*$/.exec(text);
  const exit = result?.structuredContent?.exitCode ?? (footer && Number(footer[1]));
  if (!Number.isSafeInteger(exit) || (footer && exit !== Number(footer[1]))) return null;
  const run = { wo: match[1], stage: match[2], exit };
  if (run.stage === 'identity') {
    const [identity, extra] = text.matchAll(/^ATLAS identity ([1-9]\d{0,6}) ([0-9a-f]{64})$/gim);
    if (identity && !extra) Object.assign(run, { count: Number(identity[1]), sha256: identity[2].toLowerCase() });
  } else {
    const [counts, extra] = text.matchAll(/^ATLAS result (\d{1,9})\/([1-9]\d{0,8})$/gm);
    if (counts && !extra && Number(counts[1]) <= Number(counts[2])) Object.assign(run, { passed: Number(counts[1]), total: Number(counts[2]) });
  }
  return run;
}

// Copilot prepends the contract (including example WOs) and memory here.
// The scan limit applies to the assignment, not the injected context.
function childAssignment(prompt) {
  if (typeof prompt !== 'string') return null;
  let body = prompt.trimStart();
  for (;;) {
    const tag = /^<(agentsteam-(?:contract|memory|settings))\b/.exec(body)?.[1];
    if (!tag) break;
    const end = `</${tag}>`;
    const pos = body.indexOf(end);
    if (pos < 0) return null;
    body = body.slice(pos + end.length).trimStart();
  }
  if (!/^(?:Rafael work order to [\w-]+\.|(?:Bruno|Sofia|Victor|Marina) task to [\w-]+\.|\{|```json)/.test(body)) return null;
  const obj = findJsonObjects(body.slice(0, MAX_SCAN))[0];
  return /^(?:rafael\.work-order|(?:bruno|sofia|victor|marina)\.task)\.v1$/.test(obj?.version) ? obj : null;
}

function extract(event, p, aliases, final, execution) {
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
    case 'userPromptSubmitted': {
      if (!base.aid) return { ...base, prompt: clip(p.prompt, 300) };
      // A child start may lack a call ID. Keep only its assignment ID, not the prompt.
      const obj = childAssignment(p.prompt);
      const order = obj?.wo_id || obj?.task_id;
      if (!WO_ID.test(order)) return base;
      const activity = ACTIVITY_ID.test(obj.activity_id) ? obj.activity_id : undefined;
      return { ...base, order, activity };
    }
    case 'preToolUse':
    case 'postToolUse':
    case 'postToolUseFailure': {
      const tool = String(p.toolName || '');
      const args = p.toolArgs && typeof p.toolArgs === 'object' ? p.toolArgs : {};
      const rec = { ...base, tool, tcid: p.toolCallId || null };
      if (execution) return { ...rec, aid: rec.aid || rec.sid, kind: 'execution', execution };
      if (TASK_TOOL.test(tool)) {
        rec.kind = 'task';
        rec.callee = clip(args.agent_type || args.agentName || args.name, 60);
        if (event === 'preToolUse') {
          if (args.mode === 'background') rec.background = true;
          rec.desc = clip(args.description, 160);
          rec.wo = parseWorkOrder(args.prompt, displayName(rec.callee, aliases));
        }
      } else if (tool === 'read_agent') {
        rec.kind = 'collect';
        rec.handle = detailText(args.agent_id, 100);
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
        if (rec.kind === 'task' || rec.kind === 'collect') {
          const text = result.textResultForLlm;
          if (!failed && /^Output too large to read at once\b/.test(text)) rec.preview = true;
          else rec.rep = parseReport(text, failed);
          if (rec.kind === 'collect' && !rec.rep?.v) {
            if (!failed && ['cancelled', 'failed', 'completed'].includes(rec.rep?.status)) rec.workerStatus = rec.rep.status;
            rec.rep = null;
          }
          if (rec.kind === 'task' && !failed && typeof text === 'string' && !rec.rep?.v) {
            const launch = tryJson(text);
            const handle = launch?.agent_id || launch?.agentId || /^Agent ID:\s*([\w.-]+)/im.exec(text)?.[1];
            if (handle) rec.handle = detailText(handle, 100);
          }
        }
        if (failed) {
          const error = p.error || result.error;
          rec.err = clip(typeof error === 'string' ? error : error?.message || error?.reason, MAX_SCAN);
        }
      }
      return rec;
    }
    case 'subagentStart':
      return { ...base, name: clip(p.agentName, 60), tcid: p.toolCallId || p.parentToolCallId || null };
    case 'subagentStop':
      return { ...base, name: clip(p.agentName, 60), stop: clip(p.stopReason, 40), rep: parseReport(p.response, false, final) };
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

function transcriptSession(file) {
  const match = file && /[\\/]([0-9A-Za-z-]{8,})[\\/]events\.jsonl$/.exec(file);
  return match && safeId(match[1]);
}

function resolveRootSession(rec, index) {
  const fromTranscript = transcriptSession(rec.tp);
  if (fromTranscript) return fromTranscript;
  // An explicit project session outranks a child ID reused in another conversation.
  const sid = safeId(rec.sid);
  if (!rec.aid || Object.hasOwn(index.roots, sid)) return sid;
  if (index.agents[rec.aid]) return index.agents[rec.aid];
  if (rec.paid) {
    if (index.agents[rec.paid]) return index.agents[rec.paid];
    return safeId(rec.paid);
  }
  return sid;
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

// Check only the plugin's own structured assignment prefixes. Consultations
// and Clara's prose assignments are not JSON envelopes.
function assignmentError(payload, roster, aliases) {
  const args = payload.toolArgs;
  if (!TASK_TOOL.test(payload.toolName) || typeof args?.prompt !== 'string') return null;
  const agent = resolveAgent(args.agent_type || args.agentName, roster, aliases);
  if (!agent || agent === 'clara') return null;
  const prefix = /^(?:Helena handoff to Rafael: approved briefing\.|Rafael work order to ([a-z-]+)\.|(Bruno|Marina|Victor|Sofia) task to ([a-z-]+)\.)\s*/.exec(args.prompt);
  if (!prefix) return null;
  const target = prefix[1] || prefix[3] || COORDINATOR;
  if (target !== agent) return 'Assignment recipient does not match the selected agent.';
  const payloadText = args.prompt.slice(prefix[0].length).trim();
  const body = prefix[1] ? payloadText.replace(/^WO recovery\.\s*/, '') : payloadText;
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n```$/.exec(body);
  const obj = tryJson(fenced ? fenced[1] : body);
  const version = prefix[1] ? COORDINATOR_REPORT : prefix[2] ? `${prefix[2].toLowerCase()}.task.v1` : 'helena.briefing.v1';
  if (!obj || (obj.version !== version && !(agent === 'isabela' && obj.version === 'sofia.evaluation-assignment.v1'))) {
    return 'Incomplete or invalid assignment JSON. Supply one complete envelope with the expected version and use references for long inputs.';
  }
  if (prefix[1]) {
    const streams = Array.isArray(obj.workstreams) ? obj.workstreams : [];
    const numbered = obj.wo_id != null || streams.some(w => w?.wo_id);
    if (!streams.some(w => w?.contact === agent && (!numbered || w.wo_id === obj.wo_id)) ||
        (numbered && (!WO_ID.test(obj.wo_id) || !ACTIVITY_ID.test(obj.activity_id)))) {
      return 'Missing or invalid workstream selection for this contact and activity.';
    }
    if (numbered && (args.prompt.length > MAX_SCAN || streams.length > MAX_PLAN_TASKS)) {
      return 'Numbered assignment exceeds the plan limits. Send a smaller complete plan slice with the selected WO.';
    }
  }
  if (prefix[1] && agent === 'tomas' && obj.workstreams.some(w => w?.assignment === 'record')) {
    const activity = obj.activity_id;
    const { checkpoint_id: checkpoint, decision_ids: decisions } = obj.memory || {};
    const numbered = (id, base) => typeof id === 'string' && id.startsWith(base) && /^[1-9]\d*$/.test(id.slice(base.length));
    const stream = obj.workstreams[0];
    if (!ACTIVITY_ID.test(activity) || !numbered(checkpoint, `${activity}.`) ||
        !Array.isArray(decisions) || !decisions.every(id => numbered(id, `DEC-${activity}-`)) || new Set(decisions).size !== decisions.length ||
        obj.workstreams.length !== 1 || stream.contact !== 'tomas' || !Array.isArray(stream.inputs) || !stream.inputs.length) {
      return 'Incomplete closing record: check the activity, checkpoint, decision IDs and record inputs.';
    }
  }
  return null;
}

function detailText(value, max = MAX_DETAIL_TEXT) {
  return typeof value === 'string' ? clip(value, max) || null : null;
}

function orderList(...lists) {
  const items = [...new Set(lists.flat().map(value => detailText(value)).filter(Boolean))];
  if (items.length <= MAX_DETAIL_ITEMS) return items;
  return [...items.slice(0, MAX_DETAIL_ITEMS), `… ${items.length - MAX_DETAIL_ITEMS} more not recorded`];
}

// Keep board-safe fields only. Criteria and completion evidence are positional:
// dropping a blank or deduplicating a list would change what a pass refers to.
function publicOrder(item, index) {
  const issues = [];
  const id = detailText(item?.wo_id, MAX_TASK_ID);
  const contact = detailText(item?.contact, 60);
  const title = detailText(item?.assignment);
  if (!WO_ID.test(id)) issues.push('Missing or invalid WO ID.');
  if (!CONTACTS.has(contact)) issues.push('Missing or invalid responsible contact.');
  if (!title || item.assignment.length > MAX_DETAIL_TEXT) issues.push('Missing or oversized assignment.');
  const list = (field, required = true) => {
    const raw = item?.[field];
    const limit = field === 'depends_on' ? MAX_PLAN_TASKS : MAX_DETAIL_ITEMS;
    if (!Array.isArray(raw) || (required && !raw.length) || raw.length > limit ||
        raw.some(s => typeof s !== 'string' || !s.trim() || s.length > MAX_DETAIL_TEXT)) {
      issues.push(`Missing, invalid or oversized ${field} list.`);
    }
    return Array.isArray(raw) ? raw.slice(0, limit).map(s => detailText(s) || '') : [];
  };
  return {
    id: id || `Invalid WO ${index + 1}`, contact: contact || 'unassigned', title,
    deliverables: list('deliverables'), criteria: list('acceptance_criteria'),
    done: list('definition_of_done'), verification: list('verification'),
    reads: item?.reads === undefined ? [] : list('reads', false),
    writes: list('writes', false), deps: list('depends_on', false), issues,
  };
}

function parseWorkOrder(prompt, callee) {
  if (typeof prompt !== 'string' || !prompt) return null;
  const text = prompt.length > MAX_SCAN ? prompt.slice(0, MAX_SCAN) : prompt;
  if (callee === COORDINATOR && text.startsWith('Helena consultation to Rafael: no work is authorized.')) return { consultation: true };
  const obj = findJsonObjects(text)[0] || {};
  const numbered = obj.version === COORDINATOR_REPORT && (obj.wo_id != null ||
    (Array.isArray(obj.workstreams) && obj.workstreams.some(item => item?.wo_id)));
  const stream = callee && Array.isArray(obj.workstreams)
    ? obj.workstreams.find(item => item?.contact === callee && (!numbered || item.wo_id === obj.wo_id)) : null;
  const roundText = Array.isArray(obj.workstreams) ? JSON.stringify(stream?.inputs || []) : text;
  const roundMatch = /round["']?\s*[:=]\s*["']?([1-9])/i.exec(roundText);
  const wo = {
    v: detailText(obj.version, 60),
    op: detailText(obj.operation || obj.mode || obj.type, 40),
    obj: detailText(obj.objective || obj.goal || obj.title),
    round: Number.isInteger(obj.round) ? obj.round : roundMatch ? Number(roundMatch[1]) : null,
    assignment: detailText(stream?.assignment || obj.assignment),
    deliverables: orderList(stream?.deliverables, obj.deliverables),
    criteria: numbered ? orderList(stream?.acceptance_criteria) : orderList(stream?.acceptance_criteria, obj.acceptance_criteria, obj.criteria),
    verification: orderList(stream?.verification, obj.verification, obj.expected_evidence),
    task: detailText(obj.task_id, MAX_TASK_ID),
    plan: taskPlan(obj.task_plan),
  };
  if (numbered) {
    wo.id = detailText(obj.wo_id, MAX_TASK_ID);
    wo.activity = detailText(obj.activity_id, 100);
    wo.note = detailText(obj.dispatch_note);
    const streams = Array.isArray(obj.workstreams) ? obj.workstreams : [];
    wo.orders = streams.slice(0, MAX_PLAN_TASKS).map(publicOrder);
    if (streams.length > MAX_PLAN_TASKS) wo.orderTotal = streams.length;
    if (callee === 'bruno' && Array.isArray(stream?.inputs)) {
      const charges = [];
      for (const input of stream.inputs) {
        const m = typeof input === 'string' && /^bruno: prepaid (D[1-9]\d*) ([1-3])\/3 ([1-9]|[12]\d|30)\/30( probe)?$/.exec(input);
        if (m) charges.push({ id: m[1], rounds: Number(m[2]), used: Number(m[3]), probe: Boolean(m[4]) });
      }
      if (charges.length) wo.charges = charges;
    }
    if (!stream || !WO_ID.test(wo.id) || !ACTIVITY_ID.test(wo.activity) || obj.user_approval !== 'approved') {
      wo.issue = 'Missing or invalid WO selection, contact, activity or approval.';
    }
  }
  const files = obj.version === 'sofia.evaluation-assignment.v1' ? obj.evidence_files : obj.target_files;
  if (callee === 'pedro' && obj.version === 'bruno.task.v1' && obj.operation === 'verify' && obj.user_approval === 'approved') {
    wo.qa = true;
    if (typeof obj.correction === 'string' && obj.correction.trim()) wo.correction = true;
  }
  const refs = referenceIds(numbered ? stream?.inputs : files, wo.id || wo.task);
  if (refs.length) wo.refs = refs;
  const reports = referenceIds(files, 'report');
  if (reports.length) wo.reports = reports;
  if (callee === 'tomas' && wo.assignment === 'record' && (obj.activity_id || obj.memory?.checkpoint_id)) {
    const ids = obj.memory?.decision_ids;
    wo.record = {
      activity: detailText(obj.activity_id, 100),
      checkpoint: detailText(obj.memory?.checkpoint_id, 120),
      decisions: Array.isArray(ids) && ids.every(id => typeof id === 'string' && /^DEC-[\w-]+-\d+$/.test(id)) ? ids : null,
    };
  }
  if (wo.plan.length === MAX_PLAN_TASKS && obj.task_plan.length > MAX_PLAN_TASKS) wo.planTotal = obj.task_plan.length;
  if (wo.v === 'rafael.work-order.v1' && text.trimStart().replaceAll('\r\n', '\n')
    .startsWith(`Rafael work order to ${callee}.\nWO recovery.\n`)) wo.recovery = true;
  // Helena's briefing says whether the user opted out of memory (memory.cjs reads it).
  const mem = detailText(obj.memory, 40);
  if (mem) wo.mem = mem;
  return Object.values(wo).some(value => Array.isArray(value) ? value.length : value) ? wo : null;
}

// Keep only the fields the Tasks view needs from the lead's plan (contract section 4).
function taskPlan(items) {
  if (!Array.isArray(items)) return [];
  // A dropped check or dependency could make a task look accepted, so record why.
  const ids = (list, max, field, issues) => {
    if (list === undefined || list === null) return [];
    if (!Array.isArray(list)) {
      issues.push(`The plan gives this task a ${field} value that is not a list of IDs.`);
      return [];
    }
    const values = list.map(value => detailText(value, 60));
    if (values.some(value => !value)) issues.push(`The plan gives this task a ${field} entry that is not an ID.`);
    const unique = [...new Set(values.filter(Boolean))];
    if (unique.length > max) issues.push(`The plan lists ${unique.length} ${field} IDs for this task; the board keeps ${max}.`);
    return unique.slice(0, max);
  };
  const plan = new Map();
  for (const item of items) {
    const id = detailText(item?.task_id, MAX_TASK_ID);
    if (!id || plan.has(id)) continue;
    const issues = [];
    if (WO_ID.test(id) && (!item.title || !item.owner || !Array.isArray(item.checks) || !Array.isArray(item.depends_on))) {
      issues.push('The specialist plan is incomplete.');
    }
    plan.set(id, {
      id,
      title: detailText(item.title, 200),
      owner: detailText(item.owner, 60),
      checks: ids(item.checks, 8, 'checks', issues),
      deps: ids(item.depends_on, 12, 'depends_on', issues),
      issues,
    });
    if (plan.size === MAX_PLAN_TASKS) break;
  }
  return [...plan.values()];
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

// An example inside a proposal is not a terminal report for the file hook.
function finalReport(text) {
  if (typeof text !== 'string') return null;
  const end = text.trim();
  if (!end.endsWith('```')) return end.startsWith('{') ? tryJson(end) : null;
  const start = end.lastIndexOf('\n```json') + 1;
  if (!end.startsWith('```json', start)) return null;
  return tryJson(end.slice(start + 7, -3));
}

function parseReport(text, toolFailed = false, final = null) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const scan = text.length > MAX_SCAN ? text.slice(-MAX_SCAN) : text;
  const obj = final || finalReport(text) || findJsonObjects(scan).at(-1);
  if (obj?.version === 'agentsteam.report-ref.v1') return { note: 'Full report in the session attachment.' };
  if (!obj) {
    if (toolFailed) return { reasons: [clip(text, MAX_SCAN)] };
    if (text.startsWith('AgentsTeam attachment:')) return { note: 'Full report in the attachment.' };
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
  if (obj.version === 'bruno.report.v1' && Array.isArray(obj.evidence)) {
    const totals = obj.evidence.filter(s => typeof s === 'string' && /^bruno: corrections (\d|[12]\d|30)\/30$/.test(s));
    if (totals.length === 1) {
      const defects = [];
      for (const item of obj.evidence) {
        const match = typeof item === 'string' && /^bruno: (D[1-9]\d*) \| (WO-[1-9]\d*) \| [^|]* \| ([0-3])\/3 \|/.exec(item);
        if (match) defects.push({ id: match[1], wo: match[2], rounds: Number(match[3]) });
      }
      report.ledger = { used: Number(totals[0].split(' ')[2].split('/')[0]), defects };
    }
  }
  if (obj.wo_result && typeof obj.wo_result === 'object') {
    const result = obj.wo_result;
    const evidence = list => Array.isArray(list) && list.length <= MAX_DETAIL_ITEMS
      ? list.map(item => ({ status: detailText(item?.status, 40), evidence: detailText(item?.evidence) })) : [];
    report.result = {
      id: detailText(result.wo_id, MAX_TASK_ID),
      plan: Array.isArray(result.task_plan) && (result.task_plan.length === 0 ||
        (result.task_plan.length === 1 && result.task_plan[0]?.task_id === result.wo_id)) ? taskPlan(result.task_plan) : null,
      acceptance: evidence(result.acceptance), done: evidence(result.done),
    };
  }
  if (obj.version === CRITIQUE_REPORT) {
    report.findingDetails = critiqueItems(obj.findings, ['severity', 'location', 'claim', 'evidence', 'suggested_change']);
    report.priorFindings = critiqueItems(obj.prior_findings, ['status', 'evidence']);
    report.priorCount = Array.isArray(obj.prior_findings) ? obj.prior_findings.length : 0;
  }
  if (obj.version === COORDINATOR_REPORT && Array.isArray(obj.lead_responses)) {
    report.responses = obj.lead_responses.slice(0, MAX_PLAN_TASKS).map(item => {
      const contact = detailText(item?.contact, 60)?.toLowerCase() || null;
      return {
        id: detailText(item?.wo_id, MAX_TASK_ID),
        contact: contact?.startsWith(PREFIX) ? contact.slice(PREFIX.length) : contact,
        delivery: detailText(item?.delivery, 40),
        summary: detailText(item?.summary),
      };
    }).filter(item => item.contact);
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
  if (previous.v === 'agentsteam.handoff.v1' && previous.status === 'blocked') return previous;
  const report = {
    ...(next.status || next.verdict ? next : previous),
    v: next.v || previous.v,
    status: BLOCKED_STATUS.test(previous.status) ? previous.status : next.status || previous.status,
    verdict: previous.verdict && previous.verdict !== 'pass' ? previous.verdict : next.verdict || previous.verdict,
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
  const responses = next.responses?.length ? next.responses : previous.responses;
  if (responses) report.responses = responses;
  if (previous.ledger || next.ledger) report.ledger = next.ledger || previous.ledger;
  if (previous.result || next.result) report.result = next.result || previous.result;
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
      const rec = JSON.parse(line);
      if (typeof rec?.ev === 'string' && Number.isFinite(rec.ts)) records.push(rec);
    } catch {}
  }
  return records.sort((a, b) => a.ts - b.ts || a.seq - b.seq);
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
          model.requestAt ??= rec.ts;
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
            else card.report = mergeReport(card.report, rec.rep);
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
            finishCard(card, rec, rec.rtype, rec.err);
          }
          push(rec, `${card.callee} → ${card.callerName}: ${outcomeText(card)}`, card);
        } else if (rec.kind === 'ask') {
          const ask = model.asks.find((a) => a.open && (!rec.tcid || a.id === rec.tcid));
          if (ask) ask.open = false;
          push(rec, `You answered ${nameOf(rec)}`);
        }
        break;
      case 'agentStop':
        if (!rec.aid) {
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
  return `${run.stage} · ${summary} · exit ${run.exit}`;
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
  for (const call of order.calls) {
    const other = planned.get(call.wo.id);
    if (!other || other.id === entry.id) continue;
    const overlaps = dispatch ? call.firstPos < end(dispatch) && dispatch.firstPos < end(call) : call.state === 'progress';
    if (overlaps && resourceConflict(entry, other, sensitive)) held.add(other.id);
  }
  return [...held];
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

// Count overlapping started WOs, never queued requests or launch receipts.
function peakOrders(calls) {
  let peak = 0;
  for (const { startedAt } of calls) {
    const active = calls.filter(c => c.startedAt <= startedAt && startedAt < (c.stoppedAt || c.endedAt || Infinity));
    peak = Math.max(peak, new Set(active.map(c => c.wo.id)).size);
  }
  return peak;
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
  return {
    card,
    stages,
    open,
    ...objectiveState(model, card, open),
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
  const acceptance = reportedItems(entry.criteria, result?.acceptance);
  const dod = reportedItems(entry.done, result?.done);
  const deps = entry.deps.map(dep => ({ id: dep, task: ctx.has(dep) ? ctx.resolve(dep) : undefined }));
  const waiting = deps.filter(d => d.task?.state !== 'accepted');
  const conflicts = ctx.conflicts(entry, dispatch);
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
    ...entry, deps, checks, calls, acceptance, dod, gates: proof?.dod || [],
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

function renderOverview(project) {
  return project.convs.filter(c => c.plan).map(c => {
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
          out.push('', `### ${mdText(t.id)} · ${tag(order.conv)}${mdText(agentLabel(t.contact))} · ${mdText(t.title)} · ${mdText(t.label)}`, '');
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

function displayName(name, aliases) {
  if (typeof name !== 'string') return name;
  if (aliases.has(name)) return aliases.get(name);
  if (name.toLowerCase().startsWith(PREFIX)) return name.slice(PREFIX.length);
  return /^vscode-agent-[0-9a-f]{40}$/.test(name) ? `custom agent ${name.slice(13, 21)}` : name;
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
    c.orders = taskOrders(c.model, issued).map(o => Object.assign(o, { conv: c.n }));
    const plan = c.orders.findLast(o => o.coordinated);
    if (plan) c.plan = planOverview(c.model, plan);
    c.objectives = objectives(c.model, c.orders).map(o => Object.assign(o, { conv: c.n }));
  }
  const seq = e => typeof e.key === 'number' ? e.key : 0;
  const timeline = convs.flatMap(c => c.model.timeline.map(e => ({ ...e, conv: c.n })));
  if (multi) timeline.sort((a, b) => a.ts - b.ts || seq(a) - seq(b));
  return {
    name: path.basename(root), convs, multi, latest, timeline,
    orders: numberOrders(convs.flatMap(c => c.orders)),
    objectives: numberObjectives(convs.flatMap(c => c.objectives)),
  };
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

// memory.cjs reuses the board's records to check that Rafael recorded memory.
module.exports = {
  findProjectRoot, boardPath, readIndex, loadRecords, sessionModel, safeId, displayName,
  readProjectIndex, drain, loadRoster, renderProject,
};

if (require.main === module) {
  try {
    main();
  } catch (err) {
    // The hook protocol reserves stdout for client responses.
    process.stderr.write(`AgentsTeam: board observation failed (${err.code || 'invalid event'}).\n`);
  }
  process.exitCode = 0;
}
