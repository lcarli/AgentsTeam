'use strict';

const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { directory, sessionId } = require('./handoff.cjs');
const { sessionModel } = require('./board-model.cjs');
const { displayName, ACTIVITY_ID, WO_ID } = require('./protocol.cjs');

const digest = id => id ? createHash('sha256').update(String(id)).digest('hex') : undefined;
const role = /^(rafael|bruno|marina|victor|sofia|alexandre|olivia|tomas|socrates)$/;
const marker = (dir, aid) => path.join(dir, `closing-${digest(aid)}.once`);
const lifetime = 24 * 60 * 60 * 1000;

// A session's attachment directory already isolates projects. Never create a
// replacement session in the workspace when the client did not provide one.
function files(dir, end = false) {
  const active = [];
  const floor = Date.now() - lifetime;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !/^closing-(?:\d+-\d+-[a-f0-9-]{36}\.json|[a-f0-9]{64}\.once)$/.test(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (end || fs.statSync(file).mtimeMs < floor) fs.rmSync(file, { force: true });
    else if (entry.name.endsWith('.json')) active.push(file);
  }
  return active.sort();
}

function minimal(record, aliases) {
  const { ev, ts, kind, background, wo, rep } = record;
  const name = displayName(record.name, aliases);
  const callee = displayName(record.callee, aliases);
  if (ev === 'preToolUse' && kind === 'task' && !role.test(callee)) return;
  if (ev === 'subagentStart' || ev === 'subagentStop') {
    if (!role.test(name)) return;
  } else if (ev === 'userPromptSubmitted') {
    if (!record.aid || !record.order) return;
  } else if (!['task', 'collect'].includes(kind)) return;
  const item = { ev, ts, kind, background, aid: digest(record.aid), paid: digest(record.paid),
    tcid: digest(record.tcid), handle: digest(record.handle), order: record.order, activity: record.activity,
    name: role.test(name) ? name : undefined, callee: role.test(callee) ? callee : undefined,
    workerStatus: record.workerStatus, rtype: record.rtype && (/^success$/i.test(record.rtype) ? 'success' : 'failure') };
  if (wo) {
    item.wo = {
      id: WO_ID.test(wo.id) ? wo.id : undefined,
      activity: ACTIVITY_ID.test(wo.activity) ? wo.activity : undefined,
      mem: /^(skip|off|none|no|false)$/i.test(wo.mem) ? 'skip' : undefined,
      assignment: callee === 'tomas' && wo.assignment ? (wo.assignment === 'record' ? 'record' : 'other') : undefined,
    };
    if (wo.record) {
      const { activity, checkpoint, decisions } = wo.record;
      item.wo.record = ACTIVITY_ID.test(activity) && /^\d{8}-[\w-]{1,80}\.[1-9]\d*$/.test(checkpoint)
        ? { activity, checkpoint, decisions } : {};
    }
  }
  if (rep && /^(?:[a-z-]+\.report|agentsteam\.handoff)\.v1$/.test(rep.v) &&
      (role.test(rep.v.split('.')[0]) || rep.v === 'agentsteam.handoff.v1')) {
    item.rep = { v: rep.v, status: /^(completed|blocked|failed|rejected|verification_failed)$/.test(rep.status) ? rep.status : null };
  }
  return item;
}

function captureClosing(payload, root, record, aliases) {
  const end = record.ev === 'sessionEnd';
  const data = !end && minimal(record, aliases);
  if (!end && !data) return;
  const create = !end && (data.callee === 'rafael' || data.name === 'rafael');
  let dir;
  try {
    dir = directory(sessionId(payload), root, create);
  } catch (err) {
    if (!create && err.code === 'ENOENT') return;
    throw err;
  }
  if (end || data.callee === 'rafael') files(dir, end);
  if (end) return;
  const file = path.join(dir, `closing-${Date.now()}-${process.hrtime.bigint()}-${randomUUID()}.json`);
  fs.writeFileSync(file, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
}

function closingCalls(payload, root, agentId) {
  const sid = sessionId(payload);
  let dir;
  try {
    dir = directory(sid, root, false);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  const records = files(dir).map(file => JSON.parse(fs.readFileSync(file, 'utf8'))).sort((a, b) => a.ts - b.ts);
  const { cards } = sessionModel(records, digest(sid), 'helena', new Map());
  return { cards, aid: digest(agentId), once: marker(dir, agentId) };
}

module.exports = { captureClosing, closingCalls };
