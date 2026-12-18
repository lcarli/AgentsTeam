'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { classify, observeMode } = require('../scripts/modes.cjs');
const { scenarios } = require('../evals/scenarios/index.cjs');

const simple = ['clear', 'low', 'reversible', 'testable'];

test('observed risk matches the six independent reference classes without changing the dispatch', () => {
  const evidence = {
    label: simple, date: simple, discount: [...simple, 'financial'], proposal: ['approval'],
    crm: ['permissions', 'uncertain'], resume: ['dependency'],
  };
  for (const [name, scenario] of Object.entries(scenarios)) {
    const expected = { low: 'express', standard: 'standard', high: 'enterprise' }[scenario.risk];
    const result = observeMode(`risk=${evidence[name].join(',')}; suggested=${expected}; synthetic example`);
    assert.equal(result.suggested, expected, name);
    assert.equal(result.matches, true);
    assert.equal(result.applied, 'standard');
    assert.ok(result.reason);
  }
});

test('high-impact facts and material uncertainty beat a one-line change or an unsafe suggestion', () => {
  for (const tag of ['financial', 'migration', 'permissions', 'sensitive', 'impact']) {
    const result = observeMode(`risk=${simple.join(',')},${tag}; suggested=express; one line`);
    assert.equal(result.matches, false);
    assert.equal(result.suggested, 'enterprise');
  }
  for (const tag of ['uncertain', 'unexpected', 'approval', 'dependency']) {
    assert.notEqual(classify([...simple, tag]).suggested, 'express');
  }
  assert.equal(classify([...simple, 'uncertain']).clarify, true);
  assert.equal(classify(simple.slice(1)).suggested, 'standard');
  assert.equal(observeMode('ordinary note'), null);
});
