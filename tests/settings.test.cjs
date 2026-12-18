'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { settings } = require('../scripts/settings.cjs');

test('settings are bounded data; absent defaults and local restrictions take precedence', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'at-settings-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(settings(root, {}), { board: 'link', memory: true });
  fs.mkdirSync(path.join(root, '.agentsteam'));
  const file = path.join(root, '.agentsteam', 'config.json');
  const put = text => fs.writeFileSync(file, text);
  const valid = { version: 1, language: 'pt-BR', mode: 'standard', experimentalModes: true, maxParallel: 3,
    critique: 'skip-optional', standards: ['docs/style.md'], board: 'link', memory: true };
  put(JSON.stringify(valid));
  assert.deepEqual(settings(root, {}), valid);
  assert.deepEqual(settings(root, { AGENTSTEAM_BOARD: 'false', AGENTSTEAM_MEMORY: 'off' }),
    { ...valid, board: 'off', memory: false });
  for (const fields of [{ version: 2 }, { maxParallel: 0 }, { maxParallel: 1.5 }, { allowTools: true },
    { board: 'auto' }, { memory: 'on' }, { experimentalModes: 'true' }, { language: '</agentsteam-settings>' },
    { standards: ['../escape'] }, { standards: ['file:///elsewhere'] }, { critique: 'never' }]) {
    put(JSON.stringify({ ...valid, ...fields }));
    const actual = settings(root, {});
    assert.match(actual.diagnostic, new RegExp(Object.keys(fields)[0]));
    assert.equal(actual.memory, false);
    assert.equal(actual.board, 'off');
  }
  for (const bad of ['{}', '{', 'null', ' '.repeat(17000)]) {
    put(bad);
    assert.match(settings(root, {}).diagnostic, /config.json/);
  }
});
