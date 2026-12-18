'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { sessionModel } = require('../scripts/board.cjs');
const { observe, usage, aggregate, activity } = require('../scripts/metrics.cjs');

test('replay preserves distinct attempts, overlapping waits and missing verdicts without prompts or paths', () => {
  const secret = 'C:\\private\\session';
  const rows = [{ ev: 'userPromptSubmitted', ts: 10, prompt: secret }];
  for (const [id, wo, start, stop] of [['one', 'WO-1', 30, 90], ['two', 'WO-2', 50, 100], ['again', 'WO-1', 110, 160]]) {
    rows.push({ ev: 'preToolUse', ts: start - 10, kind: 'task', callee: 'bruno', tcid: id, wo: { id: wo }, desc: secret },
      { ev: 'subagentStart', name: 'bruno', ts: start, tcid: id, aid: id },
      { ev: 'postToolUse', ts: stop, kind: 'task', tcid: id, rep: { status: 'completed' } });
  }
  for (const [id, start, stop] of [['q1', 55, 76], ['q2', 70, 80]]) {
    rows.push({ ev: 'preToolUse', kind: 'ask', ts: start, tcid: id, q: secret },
      { ev: 'postToolUse', kind: 'ask', ts: stop, tcid: id });
  }
  rows.push({ ev: 'agentStop', ts: 180 });
  const model = sessionModel(rows.sort((a, b) => a.ts - b.ts), secret, 'rafael', new Map());
  model.cards[0].executions = [{ exit: 0 }];
  const report = observe(model);
  assert.deepEqual(report.calls.map(c => [c.wo, c.attempt]), [['WO-1', 1], ['WO-2', 1], ['WO-1', 2]]);
  assert.equal(report.peak.bruno, 2);
  assert.equal(report.durationMs, 170);
  assert.equal(report.waitMs, 25);
  assert.deepEqual(activity([model]), { elapsedMs: 170, workMs: 145, waitMs: 25 });
  assert.equal(report.noVerdict, 1);
  assert.equal(report.calls[0].startedMs, 20);
  assert.doesNotMatch(JSON.stringify(report), /private|session/);
  assert.deepEqual(observe(model), report);
});

test('project activity excludes gaps, unions concurrent turns and separates waiting from work', () => {
  const model = rows => sessionModel(rows.map(([ts, ev]) => ({ ts, ev, kind: 'ask' })), 'chat', 'helena', new Map());
  const first = model([[10, 'userPromptSubmitted'], [20, 'preToolUse'], [60, 'postToolUse'], [80, 'agentStop'],
    [100, 'userPromptSubmitted'], [120, 'agentStop']]);
  const next = model([[30, 'userPromptSubmitted'], [40, 'preToolUse'], [70, 'postToolUse'], [90, 'agentStop']]);
  assert.deepEqual(activity([first]), { elapsedMs: 90, workMs: 50, waitMs: 40 });
  assert.deepEqual(activity([first, next]), { elapsedMs: 100, workMs: 70, waitMs: 50 });
  const open = model([[100, 'userPromptSubmitted'], [110, 'preToolUse']]);
  assert.deepEqual(activity([open]), { elapsedMs: null, workMs: null, waitMs: null });
});

test('cost and tokens stay unavailable without complete data; cache is not counted twice', () => {
  const modelMetrics = { worker: { usage: { inputTokens: 100, outputTokens: 7, cacheReadTokens: 90 } } };
  const measured = usage({ modelMetrics, totalNanoAiu: 1250000000, aiCreditsStatus: 'complete',
    agentMetrics: { 'agentsteam:rafael': { modelMetrics }, 'private/path': { modelMetrics } } }, { coordination: 100 });
  assert.equal(measured.credits, 1.25);
  assert.equal(measured.tokens, 107);
  assert.equal(measured.byAgent.rafael, 107);
  assert.equal(measured.layers.coordination.over, true);
  assert.equal(measured.cacheRead, 90);
  assert.equal(measured.cacheWrite, null);
  assert.doesNotMatch(JSON.stringify(measured), /private/);
  assert.equal(usage({ totalNanoAiu: 0 }).credits, null);
  assert.equal(usage({}).tokens, null);
  assert.equal(usage({ modelMetrics: { x: {} } }).tokens, null);
});

test('failed runs count against both success and cost per accepted delivery', () => {
  const failed = { usage: { credits: 2 }, external: { accepted: false, scope: false, falseAcceptance: true } };
  const passed = { usage: { credits: 3 }, external: { accepted: true } };
  assert.equal(aggregate([failed]).creditsPerAcceptance, null);
  assert.equal(aggregate([passed, {}]).creditsPerAcceptance, null);
  assert.deepEqual(aggregate([failed, passed]), { started: 2, accepted: 1, successRate: 0.5,
    credits: 5, creditsPerAcceptance: 5, falseAcceptances: 1, scopeViolations: 1, missingChecks: 0 });
});
