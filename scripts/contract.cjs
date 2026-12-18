#!/usr/bin/env node
'use strict';

// Supplies the AgentsTeam shared contract (AGENTS.md at the plugin root) to
// AgentsTeam agents. A plugin cannot ship repository instructions, so the
// sessionStart and subagentStart hooks add the contract as additional context.
// It is added only for AgentsTeam agents, and skipped when the project's own
// AGENTS.md already carries the contract (working inside this repository).
// Any failure prints nothing and exits 0; the agent then lacks the contract
// and its profile tells it to stop and report that.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PLUGIN_ROOT, loadAgents, vscodeAliases, resolveAgent } = require('./roster.cjs');
const { findProjectRoot } = require('./history.cjs');
const { settingsContext } = require('./settings.cjs');

const EVENT = String(process.argv[2] || '');
const CONTRACT_ID = 'agentsteam.contract.v1';
const MAX_STDIN = 4 * 1024 * 1024;

function main() {
  const payload = readPayload();
  if (!payload) return;
  const agents = loadAgents();
  const aliases = vscodeAliases(agents);
  let id = null;
  if (EVENT === 'subagentStart') {
    id = resolveAgent(
      pick(payload, 'agentName', 'agent_name', 'agentType', 'agent_type'),
      agents,
      aliases,
      pick(payload, 'agentDescription', 'agent_description'),
    );
  } else if (EVENT === 'sessionStart') {
    const transcript = pick(payload, 'transcriptPath', 'transcript_path') || defaultTranscript(pick(payload, 'sessionId', 'session_id'));
    id = resolveAgent(selectedAgent(transcript), agents, aliases, null);
  }
  if (!id) return;
  const contract = normalize(fs.readFileSync(path.join(PLUGIN_ROOT, 'AGENTS.md'), 'utf8')).trim();
  if (!contract.includes(`Contract ID: \`${CONTRACT_ID}\`.`)) return;
  const cwd = pick(payload, 'cwd') || process.cwd();
  const local = projectContract(cwd, contract);
  const warning = local === 'conflict'
    ? '\nAgentsTeam contract conflict: incompatible project copy. Stop before delegation and report the mismatch.'
    : '';
  const shared = local === 'match' ? '' :
    `<agentsteam-contract id="${CONTRACT_ID}" source="AgentsTeam plugin hook">\n${contract}\n</agentsteam-contract>${warning}`;
  const text = [shared, settingsContext(findProjectRoot(cwd))].filter(Boolean).join('\n');
  if (!text) return;
  const hookEventName = EVENT === 'sessionStart' ? 'SessionStart' : 'SubagentStart';
  process.stdout.write(JSON.stringify({ additionalContext: text, hookSpecificOutput: { hookEventName, additionalContext: text } }));
}

function pick(obj, ...keys) {
  for (const key of keys) if (typeof obj[key] === 'string' && obj[key]) return obj[key];
  return null;
}

function readPayload() {
  try {
    const buf = fs.readFileSync(0);
    if (buf.length > MAX_STDIN) return null;
    const value = JSON.parse(buf.toString('utf8'));
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function defaultTranscript(sessionId) {
  const sid = String(sessionId || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!sid) return null;
  const home = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  return path.join(home, 'session-state', sid, 'events.jsonl');
}

// The session transcript records the custom agent the user started with.
function selectedAgent(transcript) {
  if (!transcript) return null;
  let fd;
  try {
    fd = fs.openSync(transcript, 'r');
    const buf = Buffer.alloc(256 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    for (const line of buf.toString('utf8', 0, n).split('\n')) {
      if (!line.includes('"subagent.selected"')) continue;
      try {
        const data = JSON.parse(line).data || {};
        if (data.agentName) return String(data.agentName);
      } catch {}
    }
  } catch {
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch {}
  }
  return null;
}

function normalize(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

function projectContract(start, contract) {
  let dir = path.resolve(String(start));
  let found = false;
  for (let i = 0; i < 40; i++) {
    try {
      const file = normalize(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'));
      const ids = file.matchAll(/^# AgentsTeam shared contract\n\s*Contract ID: `([^`]+)`/gm);
      for (const [, id] of ids) if (id !== CONTRACT_ID) return 'conflict';
      if (`\n${file}\n`.includes(`\n${contract}\n`)) found = true;
      else if (file.startsWith('# AgentsTeam shared contract\n') && file.includes('## 7. Trust and privacy') &&
               !contract.startsWith(file.trim())) return 'conflict';
    } catch (err) {
      if (err.code !== 'ENOENT') return 'conflict';
    }
    if (fs.existsSync(path.join(dir, '.git'))) break;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return found ? 'match' : 'missing';
}

try {
  main();
} catch {
  // Never block the agent; its profile handles a missing contract.
}
process.exitCode = 0;
