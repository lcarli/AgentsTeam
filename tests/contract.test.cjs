'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const hook = path.resolve(process.env.AGENTSTEAM_TEST_PLUGIN || path.join(__dirname, '..'), 'scripts', 'contract.cjs');
const contract = fs.readFileSync(path.resolve(__dirname, '..', 'AGENTS.md'), 'utf8');

for (const event of ['sessionStart', 'subagentStart']) {
  test(`${event}: only the complete contract in this repository suppresses injection`, t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'at-contract-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const cwd = path.join(root, 'child');
    fs.mkdirSync(cwd);
    fs.mkdirSync(path.join(root, '.git'));
    const target = path.join(root, 'AGENTS.md');
    const transcriptPath = path.join(root, 'events.jsonl');
    const run = (agentName = 'agentsteam:helena') => {
      fs.writeFileSync(transcriptPath, JSON.stringify({ type: 'subagent.selected', data: { agentName } }));
      const out = execFileSync(process.execPath, [hook, event], {
        cwd, encoding: 'utf8', input: JSON.stringify({ cwd, transcriptPath, agentName }),
      });
      if (!out) return '';
      const body = JSON.parse(out);
      assert.equal(body.additionalContext, body.hookSpecificOutput.additionalContext);
      return body.additionalContext;
    };
    assert.equal(run('another:helena'), '');
    assert.ok(run().includes(contract.trim()));
    for (const partial of ['See `agentsteam.contract.v1`.', contract.slice(0, 600), contract.slice(0, -40)]) {
      fs.writeFileSync(target, partial);
      assert.ok(run().includes(contract.trim()));
    }
    fs.writeFileSync(target, contract.replace('agentsteam.contract.v1', 'agentsteam.contract.v2'));
    assert.match(run(), /contract conflict/i);
    const local = '\uFEFF# Local\n\n' + contract.replace(/\r?\n/g, '\r\n') + '\nMore instructions';
    fs.writeFileSync(target, local);
    assert.equal(run(), '');
    assert.equal(fs.readFileSync(target, 'utf8'), local);
    fs.mkdirSync(path.join(cwd, '.git'));
    assert.ok(run().includes(contract.trim()));
  });
}
