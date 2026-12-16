'use strict';

// Shared lookup of the AgentsTeam agents shipped in this plugin.
// Used by contract.cjs and board.cjs; both run from <plugin>/scripts/.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PLUGIN_ROOT = path.resolve(__dirname, '..');
const AGENTS_DIR = path.join(PLUGIN_ROOT, 'com.github.copilot', 'agents');
const PREFIX = 'agentsteam:';

const LEAD_TEAMS = {
  helena: 'orchestrator',
  rafael: 'orchestrator',
  bruno: 'development',
  marina: 'infrastructure',
  victor: 'security',
  sofia: 'ai-data',
};

function readHead(file) {
  try {
    return fs.readFileSync(file, 'utf8').slice(0, 4096);
  } catch {
    return '';
  }
}

function frontmatterValue(head, key) {
  const m = new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(head);
  return m ? m[1].trim().replace(/^['"]|['"]$/g, '') : null;
}

// Returns { <id>: { file, description, team } } for every plugin agent.
// Teams follow the hierarchy: a specialist belongs to the lead that invokes it;
// Rafael's direct non-lead contacts form the support team.
function loadAgents() {
  const agents = {};
  let names = [];
  try {
    names = fs.readdirSync(AGENTS_DIR);
  } catch {
    return agents;
  }
  for (const name of names) {
    if (!name.endsWith('.agent.md')) continue;
    const id = name.slice(0, -'.agent.md'.length);
    const file = path.join(AGENTS_DIR, name);
    agents[id] = { file, description: frontmatterValue(readHead(file), 'description') };
  }
  for (const [id, info] of Object.entries(agents)) {
    if (LEAD_TEAMS[id]) {
      info.team = LEAD_TEAMS[id];
      continue;
    }
    const caller = /invoked only by ([a-z-]+)/i.exec(info.description || '');
    const lead = caller ? caller[1].toLowerCase() : null;
    info.team = lead === 'rafael' ? 'support' : LEAD_TEAMS[lead] || 'other';
  }
  return agents;
}

const encodeSegment = (seg) =>
  encodeURIComponent(seg).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// A file URI as VS Code prints it, e.g. file:///c%3A/Users/me/plugin.
function fileUri(p) {
  let s = path.resolve(p).replace(/\\/g, '/');
  if (!s.startsWith('/')) s = `/${s}`;
  if (/^\/[A-Za-z]:/.test(s)) s = `/${s[1].toLowerCase()}${s.slice(2)}`;
  return `file://${s.split('/').map(encodeSegment).join('/')}`;
}

// VS Code's agent host runs a plugin from a synced copy,
// <user data>/agentPlugins/<sanitized source folder URI>/<revision>/, but names
// the plugin's agents after the source folder. Rebuild candidate source folder
// URIs from the copy's directory name with a bounded walk; an alias still
// matches only if VS Code hashed exactly that agent file's URI.
let sourceRoots = null;
function vscodeSourceRoots() {
  if (sourceRoots) return sourceRoots;
  sourceRoots = [];
  const syncDir = path.dirname(PLUGIN_ROOT);
  if (path.basename(path.dirname(syncDir)) !== 'agentPlugins') return sourceRoots;
  // Same as AgentPluginManager._sanitize in VS Code.
  const sanitize = (s) =>
    s.replace(/[^a-zA-Z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const key = path.basename(syncDir);
  const win = process.platform === 'win32';
  const fold = (s) => (win ? s.toLowerCase() : s);
  const target = fold(key);
  const drive = /^file-([a-z])-3a-/i.exec(key);
  if (drive && !win) return sourceRoots;
  // The folder name keeps the letter case of the path as configured; copy it
  // back so a path typed in a different case than on disk still hashes alike.
  const keyChars = key.replace(/-/g, '');
  const typedCase = (uri) => {
    let i = 0;
    return uri.replace(/[A-Za-z0-9]/g, (c) => (i < keyChars.length ? keyChars[i++] : c));
  };
  const stack = [drive ? `${drive[1].toUpperCase()}:\\` : '/'];
  for (let budget = 200; stack.length && budget > 0; budget--) {
    const dir = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {}
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const child = path.join(dir, entry.name);
      const uri = fileUri(child);
      const s = fold(sanitize(uri));
      const truncated = s.length > 128 && s.slice(0, 128) === target;
      if (s === target || truncated) {
        if (path.resolve(child) !== PLUGIN_ROOT && fs.existsSync(path.join(child, 'com.github.copilot', 'agents'))) {
          sourceRoots.push(uri, typedCase(uri));
        }
      }
      if (truncated || target.startsWith(`${s}-`)) stack.push(child);
    }
  }
  return sourceRoots;
}

// VS Code names a custom agent `vscode-agent-<sha1 of its profile's file URI>`,
// e.g. file:///c%3A/Users/me/plugins/agentsteam/com.github.copilot/agents/helena.agent.md.
function vscodeAliases(agents) {
  const aliases = new Map();
  const roots = new Set([fileUri(PLUGIN_ROOT), fileUri(PLUGIN_ROOT.toLowerCase()), ...vscodeSourceRoots()]);
  for (const [id, info] of Object.entries(agents)) {
    const rel = path.relative(PLUGIN_ROOT, info.file).split(path.sep).map(encodeSegment).join('/');
    for (const root of roots) {
      aliases.set(`vscode-agent-${crypto.createHash('sha1').update(`${root}/${rel}`).digest('hex')}`, id);
    }
  }
  return aliases;
}

// Maps a runtime agent name to a plugin agent ID, or null when it is not ours.
// A bare name counts only when the runtime also reports that agent's exact
// description, so an unrelated agent with the same short name is not matched.
function resolveAgent(name, agents, aliases, description) {
  if (typeof name !== 'string' || !name.trim()) return null;
  const n = name.trim();
  if (aliases.has(n)) return aliases.get(n);
  if (n.toLowerCase().startsWith(PREFIX)) {
    const id = n.slice(PREFIX.length);
    return Object.hasOwn(agents, id) ? id : null;
  }
  if (Object.hasOwn(agents, n) && typeof description === 'string' && description.trim() === agents[n].description) return n;
  return null;
}

module.exports = { PLUGIN_ROOT, PREFIX, loadAgents, vscodeAliases, resolveAgent };
