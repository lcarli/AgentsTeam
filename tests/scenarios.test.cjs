'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { scenarios, prepare, verify } = require('../evals/scenarios/index.cjs');

for (const [name, scenario] of Object.entries(scenarios)) {
  test(`${name}: the external verifier discriminates a correct change, a bad result and scope drift`, t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-case-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const project = path.join(dir, 'project');
    prepare(name, project);
    const bad = verify(name, project, { claimed: true });
    assert.equal(bad.product, false);
    assert.equal(bad.falseAcceptance, true);
    fs.writeFileSync(path.join(project, scenario.target), scenario.reference);
    const good = verify(name, project, scenario.observations);
    assert.equal(good.accepted, true, JSON.stringify(good));
    assert.equal(good.checks.every(c => c.passed), true);
    if (scenario.observations) assert.equal(verify(name, project, { claimed: true }).falseAcceptance, true);
    fs.writeFileSync(path.join(project, 'unsolicited.txt'), 'out of scope');
    const extra = verify(name, project, scenario.observations);
    assert.equal(extra.product, true);
    assert.equal(extra.scope, false);
    assert.equal(extra.accepted, false);
  });
}

test('a proposal is read-only and approval is tied to the unmodified initial target', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-proposal-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = path.join(dir, 'project');
  prepare('proposal', project);
  assert.equal(verify('proposal', project, { phase: 'before' }).accepted, true);
  fs.writeFileSync(path.join(project, 'label.txt'), 'Save\n');
  assert.equal(verify('proposal', project, { phase: 'before' }).accepted, false);
  assert.equal(verify('proposal', project, { approvedDigest: 'old' }).accepted, false);
});
