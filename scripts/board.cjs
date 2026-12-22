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

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { vscodeAliases } = require('./roster.cjs');
const { previewContext } = require('./handoff.cjs');
const { settings } = require('./settings.cjs');
const { primaryResponse, displayName, extract, parseReport, verificationRun } = require('./protocol.cjs');
const { capture, drain, involvesTeam, detectRootAgent } = require('./events.cjs');
const {
  findProjectRoot, boardPath, exists, ensureBoardDir, withLock, readIndex,
  readProjectIndex, safeId, transcriptSession, resolveRootSession, loadRecords,
} = require('./history.cjs');
const { loadRoster, sessionModel, projectModel } = require('./board-model.cjs');

const EVENT = String(process.argv[2] || '');
const MAX_STDIN = 4 * 1024 * 1024;

function main() {
  if (EVENT === 'render') {
    const root = findProjectRoot(process.cwd());
    const config = settings(root);
    if (config.diagnostic) process.stderr.write(`AgentsTeam: ${config.diagnostic}\n`);
    if (config.board === 'off') return;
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
  const root = findProjectRoot(payload.cwd || process.cwd());
  const preflight = EVENT === 'preToolUse' ? settings(root) : undefined;
  const { response, transfer, final } = primaryResponse(EVENT, payload, roster, aliases, preflight);
  const closing = EVENT === 'subagentStop' && displayName(payload.agentName || payload.agentType, aliases) === 'rafael';
  if (response && !closing) process.stdout.write(JSON.stringify(response));
  if (response?.permissionDecision) return;
  const config = preflight || settings(root);
  const disabled = config.board === 'off';
  if (disabled && closing) {
    const body = response?.modifiedResponse || payload.response;
    if (typeof body === 'string') process.stdout.write(JSON.stringify({ modifiedResponse:
      'ATLAS receipt unavailable (board off). Do not claim verified acceptance.\n' + body }));
  }
  const record = extract(EVENT, payload, aliases, final, execution, config);
  if (!record) return;
  if (EVENT === 'preToolUse' && record.wo?.orders) {
    let reason;
    try {
      let store;
      if (disabled) {
        const { directory, sessionId } = require('./handoff.cjs');
        store = directory(sessionId(payload), root, true);
      } else {
        store = boardPath(root);
        ensureBoardDir(store);
      }
      if (displayName(record.atype, aliases) === 'rafael' &&
          record.wo.orders.some(o => o.contact === 'bruno')) record.wo.integrity = 'v2';
      const raw = require('./protocol.cjs').childAssignment(payload.toolArgs.prompt)?.workstreams;
      reason = require('./integrity.cjs').reserve(store, record, raw);
      if (!reason && !disabled) {
        try { require('./qa-store.cjs').prepare(root,store,record); }
        catch { reason='Cannot capture or validate scoped pre-edit QA inventory'; }
      }
    } catch {
      reason = 'Unable to verify the original WO definition';
    }
    if (reason) {
      process.stdout.write(JSON.stringify({ permissionDecision: 'deny', permissionDecisionReason: 'AgentsTeam: ' + reason }));
      return;
    }
  }
  if (disabled && !config.memory) return;
  if (disabled) return require('./closing.cjs').captureClosing(payload, root, record, aliases);
  if (record.wo?.id && config.maxParallel) record.wo.capacity = config.maxParallel;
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
    capture(dir, record, transcriptRoot, agent);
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
    const qaContext = require('./qa-store.cjs').refresh(root,dir,board.project.convs.find(c=>c.sid===rootSid),record);
    if (qaContext && EVENT==='userPromptSubmitted' && record.aid) {
      process.stdout.write(JSON.stringify({additionalContext:qaContext}));
    }
    if (closing) {
      const conversation = board.project.convs.find(c => c.sid === rootSid);
      const orders = conversation?.orders.filter(o => o.caller === record.aid) || [];
      const receipt = require('./integrity.cjs').receipt(orders);
      const body = response?.modifiedResponse || payload.response;
      if (receipt && typeof body === 'string') process.stdout.write(JSON.stringify({ modifiedResponse: receipt + '\n' + body }));
      else if (response) process.stdout.write(JSON.stringify(response));
    }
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
      if (!url.host) process.stdout.write(JSON.stringify({ additionalContext: require('./publish.cjs').boardContext(url.href, board.project, rootSid) }));
    }
  });
}

function renderProject(...args) {
  return require('./publish.cjs').renderProject(...args);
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

module.exports = {
  findProjectRoot, boardPath, readIndex, loadRecords, sessionModel, safeId, displayName,
  readProjectIndex, drain, loadRoster, projectModel, renderProject,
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
