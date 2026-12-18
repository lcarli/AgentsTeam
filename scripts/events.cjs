'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { vscodeAliases } = require('./roster.cjs');
const { sessionModel } = require('./board-model.cjs');
const { clip, displayName } = require('./protocol.cjs');
const {
  exists, defaultTranscript, readIndex, resolveRootSession, loadRecords, sessionFile, writeAtomic,
} = require('./history.cjs');

// Only filtered records enter the queue. The ID belongs to this observation,
// not to the client, which may send two different events for the same call.
function capture(dir, record, transcriptRoot, agent) {
  const pending = path.join(dir, 'pending');
  fs.mkdirSync(pending, { recursive: true });
  record.eid = randomUUID();
  const name = `${Date.now()}-${String(process.hrtime.bigint()).padStart(24, '0')}-${record.eid}`;
  const tmp = path.join(pending, `${name}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify({ record, transcriptRoot, agent }), { flag: 'wx', mode: 0o600 });
  fs.renameSync(tmp, path.join(pending, `${name}.json`));
}

function queued(dir) {
  const pending = path.join(dir, 'pending');
  let files;
  try {
    files = fs.readdirSync(pending);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  return files.filter(name => name.endsWith('.json')).sort().map(name => {
    const file = path.join(pending, name);
    const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!entry.record?.eid || !name.endsWith(`-${entry.record.eid}.json`)) throw Error('Invalid pending event');
    return { ...entry, file };
  }).sort((a, b) => a.record.ts - b.record.ts);
}

// A crash may leave a full last line without its newline, or a torn line.
// Preserve the old bytes and keep the next record independently readable.
function append(file, record) {
  const fd = fs.openSync(file, 'a+');
  try {
    const { size } = fs.fstatSync(fd);
    const byte = Buffer.alloc(1);
    if (size) fs.readSync(fd, byte, 0, 1, size - 1);
    fs.writeFileSync(fd, (size && byte[0] !== 10 ? '\n' : '') + JSON.stringify(record) + '\n');
  } finally {
    fs.closeSync(fd);
  }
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
  const batch = queued(dir);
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
      append(sessionFile(dir, sid), record);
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

module.exports = { capture, queued, append, drain, detectRootAgent, involvesTeam };
