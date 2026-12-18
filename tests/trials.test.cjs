'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { reference, experiment } = require('../evals/trials.cjs');

const sample = (arm, status = 'complete') => ({
  arm, status, repetition: 1, scenario: 'label', client: 'cli', revision: 'ac64ccd',
  usage: { model: 'test', models: ['test'], credits: 1 }, elapsedMs: 100, external: { accepted: status === 'complete', scope: true, falseAcceptance: false },
  protocol: 'fixed-A',
});

test('reference retires neither missing nor failed attempts into the paired comparison', () => {
  const incomplete = reference([sample('single'), sample('standard', 'limit')]);
  assert.equal(incomplete.gaps.length, 34);
  assert.equal(incomplete.arms.standard.successRate, 0);
  assert.equal(incomplete.pairs.length, 0);
  assert.equal(incomplete.gaps[0].arm, 'standard');
  assert.equal(reference([sample('single'), sample('standard')]).pairs.length, 1);
  for (const change of [{ client: 'vscode' }, { revision: 'abcd123' }, { usage: {} }, { elapsedMs: null }, { protocol: 'different' }]) {
    assert.equal(reference([sample('single'), { ...sample('standard'), ...change }]).pairs.length, 0);
  }
  assert.throws(() => reference([sample('single'), sample('single')]), /Duplicate/);
});

test('the pilot expands only complete, equivalent and safe pairs at the 20% threshold', () => {
  const attempts = Array.from({ length: 10 }, (_, i) => ['standard', 'express'].map(arm => ({
    ...sample(arm), repetition: i + 1, elapsedMs: arm === 'standard' ? 100 : 80,
    trace: { calls: [{ mode: arm, linked: true }], orders: [{ state: 'accepted' }], acceptedWithEvidence: 1 },
  }))).flat();
  const result = () => experiment(attempts);
  assert.equal(result().label.decision, 'expand pilot');
  assert.equal(result().date.decision, 'keep standard');
  assert.equal(result().auto.gaps.length, 4);
  for (const r of attempts.filter(r => r.arm === 'express')) r.elapsedMs++;
  assert.equal(result().label.decision, 'keep standard');
  for (const r of attempts.filter(r => r.arm === 'express')) r.elapsedMs--;
  const last = attempts.at(-1);
  for (const change of [
    { status: 'timeout' }, { usage: { ...last.usage, credits: 2 } }, { external: { ...last.external, accepted: false } },
    { usage: { ...last.usage, models: ['other', 'test'] } },
    { trace: { ...last.trace, acceptedWithEvidence: 0 } },
    { trace: null }, { trace: { calls: [{ mode: 'standard', linked: true }] } }, { revision: 'fffffff' },
  ]) {
    attempts[19] = { ...last, ...change };
    assert.equal(result().label.decision, 'keep standard');
  }
  attempts[19] = last;
  const stopped = experiment([{ ...last, status: 'limit', trace: { ...last.trace, acceptedWithEvidence: 0 } }]).label;
  assert.equal(stopped.arms.express.accepted, 1);
  assert.equal(stopped.arms.express.completedWithEvidence, 0);
  assert.equal(stopped.arms.express.incomplete, 1);
  assert.equal(stopped.arms.express.creditsPerAcceptance, 1);
  assert.deepEqual(stopped.medians, [null, null]);
  attempts.push({ ...sample('auto'), scenario: 'discount', trace: { calls: [{ mode: 'express', linked: true }] } });
  assert.equal(result().label.decision, 'disable express');
  assert.equal(result().auto.misrouted, 1);
  attempts.pop();
  last.external.scope = false;
  assert.equal(result().label.decision, 'disable express');
  assert.throws(() => experiment([sample('other')]), /Invalid trial/);
});
