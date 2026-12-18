'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { reference } = require('../evals/trials.cjs');

const sample = (arm, status = 'complete') => ({
  arm, status, repetition: 1, scenario: 'label', client: 'cli', revision: 'ac64ccd',
  usage: { model: 'test', credits: 1 }, elapsedMs: 100, external: { accepted: status === 'complete', scope: true, falseAcceptance: false },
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
