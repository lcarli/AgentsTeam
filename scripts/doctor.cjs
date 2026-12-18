#!/usr/bin/env node
'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PLUGIN_ROOT } = require('./roster.cjs');
const { readCatalog, validate } = require('./catalog.cjs');

const hooksFile = 'com.github.copilot/hooks/hooks.json';
const directories = ['com.github.copilot', 'skills', 'scripts', 'brand', 'avatars'];

// Only load code from this checkout. The comparison directory supplies data, never modules.
function inventory(root, errors, reference) {
  const files = new Map();
  function visit(name) {
    const file = path.join(root, name);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) return errors.push(`${name}: missing`);
    if (stat.isDirectory()) {
      if (reference && !reference.has(name + '/')) return errors.push(`${name}: unexpected directory`);
      files.set(name + '/', null);
      for (const entry of fs.readdirSync(file).sort()) visit(`${name}/${entry}`);
      return;
    }
    if (!stat.isFile()) return errors.push(`${name}: expected regular file`);
    if (reference && !reference.has(name)) return errors.push(`${name}: unexpected file`);
    if (stat.size > 16 * 1024 * 1024) return errors.push(`${name}: file too large`);
    files.set(name, fs.readFileSync(file));
  }
  for (const name of ['plugin.json', 'AGENTS.md', 'mcp.json', 'THIRD_PARTY_NOTICES.md', ...directories]) visit(name);
  return files;
}

function version(files, errors) {
  const raw = files.get('plugin.json');
  if (!raw) return null;
  try {
    const manifest = JSON.parse(raw);
    if (manifest?.name === 'agentsteam' && typeof manifest.version === 'string' &&
        /^\d+\.\d+\.\d+$/.test(manifest.version)) return manifest.version;
    errors.push('plugin.json: expected agentsteam and a release version');
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    errors.push('plugin.json: invalid JSON');
  }
  return null;
}

function diagnose(root = PLUGIN_ROOT) {
  const errors = [];
  const reference = inventory(PLUGIN_ROOT, errors);
  const target = path.resolve(root);
  const files = target === PLUGIN_ROOT ? reference : inventory(target, errors, reference);
  const hash = createHash('sha256');
  for (const [name, bytes] of reference) {
    if (!bytes) continue;
    const actual = files.get(name);
    if (!actual) errors.push(`${name}: missing from package`);
    else if (!bytes.equals(actual)) errors.push(`${name}: differs from checkout`);
    hash.update(`${name}\0${bytes.length}\0`).update(bytes);
    if (name.endsWith('.cjs')) {
      for (const [, dependency] of bytes.toString().matchAll(/require\(['"]\.\/([\w.-]+)['"]\)/g)) {
        if (!reference.has(`scripts/${dependency}`)) errors.push(`${name}: missing ${dependency}`);
      }
    }
  }
  const catalog = readCatalog();
  errors.push(...validate(catalog));
  const contract = catalog[0].text;
  if (!contract.includes('Contract ID: `agentsteam.contract.v1`.') ||
      [...contract.matchAll(/^## (\d+)\. /gm)].map(m => m[1]).join() !== '1,2,3,4,5,6,7') {
    errors.push('AGENTS.md: incomplete reference contract');
  }
  const hooks = JSON.parse(reference.get(hooksFile)).hooks;
  const events = ['sessionStart', 'subagentStart', 'subagentStop', 'userPromptSubmitted', 'preToolUse',
    'postToolUse', 'postToolUseFailure', 'agentStop', 'sessionEnd', 'errorOccurred'];
  for (const event of events) {
    const scripts = event.endsWith('Start') ? ['contract', 'board', 'memory'] :
      event === 'subagentStop' ? ['board', 'memory'] : ['board'];
    for (const script of scripts) {
      if (!reference.has(`scripts/${script}.cjs`) || !hooks[event]?.some(h => h.type === 'command' &&
          ['bash', 'powershell'].every(sh => h[sh]?.includes(`/scripts/${script}.cjs" ${event}`)))) {
        errors.push(`${hooksFile}: missing ${script} for ${event}`);
      }
    }
  }
  if (!reference.has('scripts/board.template.html')) errors.push('scripts/board.template.html: missing');
  const expectedVersion = version(reference, errors);
  const installedVersion = target === PLUGIN_ROOT ? expectedVersion : version(files, errors);
  return { node: process.version, plugin: 'agentsteam', expectedVersion, installedVersion,
    profiles: catalog.filter(f => f.path.endsWith('.agent.md')).length,
    skills: catalog.filter(f => f.path.endsWith('/SKILL.md')).length, hookEvents: Object.keys(hooks).length,
    runtimeSha256: errors.length ? null : hash.digest('hex'), errors };
}

if (require.main === module) {
  if (process.argv.length > 3) throw Error('Usage: node scripts/doctor.cjs [installed-plugin-directory]');
  const result = diagnose(process.argv[2]);
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length) process.exitCode = 1;
}

module.exports = { diagnose };
