'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { readCatalog, validate } = require('../scripts/catalog.cjs');

test('the distribution has a consistent role graph, skill grants and JSON examples', () => {
  assert.deepEqual(validate(readCatalog()), []);
});

test('broken links, duplicate IDs, incorrect grants and malformed contracts name the file and field', () => {
  const files = readCatalog();
  const edit = (name, from, to) => {
    const file = files.find(f => f.path.endsWith(name));
    file.text = file.text.replace(from, to);
  };
  edit('bruno.agent.md', '| `nicolas` |', '| `ghost` |');
  edit('nicolas.agent.md', 'name: nicolas', 'name: bruno');
  edit('nicolas.agent.md', ', "skill"', '');
  edit('agentsteam-code-map/SKILL.md', 'Allowed roles: nicolas only', 'Allowed roles: bruno only');
  edit('AGENTS.md', '"WO-3",', '"WO-3"!');
  const errors = validate(files).join('\n');
  assert.match(errors, /bruno\.agent\.md: contacts.*ghost/);
  assert.match(errors, /nicolas\.agent\.md: name.*duplicate/);
  assert.match(errors, /nicolas\.agent\.md: tools.*skill/);
  assert.match(errors, /agentsteam-code-map\/SKILL\.md: description/);
  assert.match(errors, /AGENTS\.md: json/);
});

test('the installation check identifies a stale contract, altered hook and missing runtime module without running them', t => {
  const { diagnose } = require('../scripts/doctor.cjs');
  const root = path.resolve(__dirname, '..');
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'at-package-'));
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  for (const name of ['plugin.json', 'mcp.json', 'AGENTS.md', 'scripts', 'THIRD_PARTY_NOTICES.md',
    'com.github.copilot', 'skills', 'avatars', 'brand']) {
    fs.cpSync(path.join(root, name), path.join(copy, name), { recursive: true });
  }
  const original = diagnose(copy);
  assert.deepEqual(original.errors, []);
  assert.equal(original.runtimeSha256, diagnose(root).runtimeSha256);
  fs.writeFileSync(path.join(copy, 'plugin.json'), '{"name":"agentsteam","version":"0.0.0"}');
  fs.writeFileSync(path.join(copy, 'scripts', 'catalog.cjs'), 'throw Error("Do not load installed code");');
  fs.writeFileSync(path.join(copy, 'AGENTS.md'), 'See agentsteam.contract.v1');
  fs.unlinkSync(path.join(copy, 'scripts', 'protocol.cjs'));
  fs.writeFileSync(path.join(copy, 'com.github.copilot', 'hooks', 'hooks.json'), '{"hooks":{}}');
  const current = diagnose(copy);
  assert.equal(current.runtimeSha256, null);
  assert.equal(current.installedVersion, '0.0.0');
  for (const name of ['plugin.json', 'AGENTS.md', 'catalog.cjs', 'protocol.cjs', 'hooks.json']) {
    assert.ok(current.errors.some(e => e.includes(name)), name);
  }
});
