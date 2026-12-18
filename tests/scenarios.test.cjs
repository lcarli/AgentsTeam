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

test('the verifier can load the reviewed module through a linked temporary directory', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-linked-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = path.join(dir, 'project');
  const alias = path.join(dir, 'alias');
  const { target } = prepare('date', project);
  fs.writeFileSync(path.join(project, target), scenarios.date.reference);
  fs.symlinkSync(project, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const result = verify('date', alias);
  assert.equal(result.accepted, true, JSON.stringify(result));
});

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

test('experiment arms keep the exact initial configuration outside editable scope', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'at-arms-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = path.join(dir, 'project');
  prepare('label', project, 'express');
  fs.writeFileSync(path.join(project, 'index.html'), scenarios.label.reference);
  assert.equal(verify('label', project, {}, 'express').accepted, true);
  assert.equal(verify('label', project, {}, 'standard').scope, false);
  fs.unlinkSync(path.join(project, '.agentsteam', 'config.json'));
  assert.equal(verify('label', project, {}, 'express').scope, false);
});

test('CRM pilot separates memory and keyboard evidence and retains both filter revisions', t => {
  const { inspect, compare } = require('../evals/crm.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'at-pilot-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const run = (version, keyboard) => inspect(path.join(root, String(version)), version, keyboard);
  for (const [i, scenario] of ['crm', 'resume'].entries()) {
    const dir = path.join(root, String(i + 1));
    prepare(scenario, dir);
    assert.equal(run(i + 1, true).date, false);
    fs.writeFileSync(path.join(dir, 'filter.js'), scenarios[scenario].reference);
  }
  const first = run(1, true);
  const second = run(2, true);
  const result = compare(first, second);
  assert.equal(result.before.verified, 3);
  assert.equal(result.afterChange.verified, 0);
  assert.equal(result.afterDate.verified, 1);
  assert.deepEqual(result.after.items.map(i => i.attempt), [1, 2, 2]);
  assert.equal(result.after.complete, true);
  assert.equal(compare(first, run(2, null)).after.verified, 2);
  assert.equal(result.before.items[0].wo, 'WO-1');
  fs.writeFileSync(path.join(root, '2', 'unchanged.txt'), 'extra edit');
  assert.equal(compare(first, run(2, true)).after.complete, false);
});
