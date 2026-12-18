'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { evaluate, observations } = require('../scripts/trace.cjs');

const link = n => ({ requirement: `REQ-0${n}`, criterion: `AC-0${n}`, revision: 1, wo: `WO-${n}`,
  artifact: `part${n}`, check: `case-${n}`, dependsOn: n === 2 || n === 3 ? [`AC-0${n - 1}`] : [] });
const doc = () => ({
  version: 1, requirements: [1, 2, 3, 4].map(n => ({ id: `REQ-0${n}`, source: 'approved brief' })),
  criteria: [1, 2, 3, 4].map(link),
  artifacts: Object.fromEntries([1, 2, 3, 4].map(n => [`part${n}`, `${n}`.repeat(64)])),
});
const checks = spec => spec.criteria.map(c => ({
  ...c, attempt: 1, sha256: spec.artifacts[c.artifact], author: 'julia', verifier: 'pedro',
  reported: true, executed: true, exit: 0, verdict: 'pass', accepted: true,
  inputs: (c.criterion === 'AC-03' ? ['AC-01', 'AC-02'] : c.dependsOn).map(id => {
    const dep = spec.criteria.find(d => d.criterion === id);
    return `${id}@${dep.revision}:${dep.wo}:${spec.artifacts[dep.artifact]}`;
  }),
}));

test('criterion and artifact revisions invalidate only affected evidence including transitive dependencies', () => {
  const spec = doc();
  const history = checks(spec);
  assert.equal(evaluate(spec, history).verified, 4);
  spec.criteria[0].revision = 2;
  spec.criteria[0].wo = 'WO-5';
  assert.equal(evaluate(spec, history).verified, 1);
  const latest = checks(spec);
  history.push(latest[0]);
  assert.equal(evaluate(spec, history).verified, 2);
  history.push(latest[1]);
  assert.equal(evaluate(spec, history).verified, 3);
  history.push(latest[2]);
  assert.equal(evaluate(spec, history).verified, 4);
  spec.artifacts.part1 = 'a'.repeat(64);
  const out = evaluate(spec, history);
  assert.deepEqual(out.items.map(i => i.state), ['stale', 'stale', 'stale', 'verified']);
  assert.equal(history[0].wo, 'WO-1');
});

test('a later incomplete check never borrows an old pass or trusts a self-review', () => {
  const spec = doc();
  const runs = checks(spec);
  spec.requirements.push({ id: 'REQ-09', source: 'draft' });
  for (const gap of [{ executed: false }, { verifier: 'julia' }, { exit: 1 }, { verdict: null }, { accepted: false }]) {
    const result = evaluate(spec, [...runs, { ...runs[0], attempt: 2, ...gap }]);
    assert.equal(result.verified, 1);
    assert.deepEqual(result.uncovered, ['REQ-09']);
    assert.equal(result.items[0].attempt, 2);
  }
  spec.criteria[0].dependsOn.push('AC-03');
  assert.throws(() => evaluate(spec, runs), /cycle/);
});

test('board observation requires a linked independent verdict and the named current test, not a claim', () => {
  const spec = doc();
  const card = { callee: 'pedro', wo: { op: 'verify' }, report: { verdict: 'pass' },
    executions: [{ stage: 'identity', exit: 0, sha256: spec.artifacts.part1 }, { stage: 'cases', exit: 0, total: 3, passed: 3 }] };
  const task = { id: 'WO-1', owner: 'julia', checks: ['pedro'], state: 'accepted', reported: true,
    criteria: ['REQ-01/AC-01@1 date'], acceptance: [{ detail: 'passed · case-1 passed', status: 'pass' }],
    calls: [{ role: 'attempt 1', card: { child: 'lead' } }, { role: 'verify', card: { ...card, caller: 'lead' } }] };
  const orders = [{ coordinated: true, conv: 2, tasks: [task] }];
  const result = () => evaluate(spec, observations(spec, orders)).items[0];
  assert.equal(result().state, 'verified');
  task.calls[1].card.report.verdict = null;
  assert.equal(result().state, 'pending');
  assert.equal(result().executed, true);
  assert.equal(result().reported, true);
  task.calls.push({ role: 'attempt 2', card: { child: 'other' } });
  assert.equal(result().executed, false);
});
