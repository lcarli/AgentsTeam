'use strict';

const { createHash } = require('node:crypto');
const { loadAgents } = require('./roster.cjs');

const count = n => Number.isSafeInteger(n) && n >= 0;
const identifier = value => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(value);

function total(metrics, field) {
  const values = Object.values(metrics || {});
  if (!values.length || values.some(m => !count(m?.usage?.[field]))) return null;
  return values.reduce((sum, m) => sum + m.usage[field], 0);
}

function tokens(metrics) {
  const input = total(metrics, 'inputTokens');
  const output = total(metrics, 'outputTokens');
  return input === null || output === null ? null : input + output;
}

function nanoCredits(data) {
  return data?.aiCreditsStatus === 'complete' && count(data.totalNanoAiu) ? data.totalNanoAiu : null;
}

function usage(data = {}, budgets = {}) {
  const roster = loadAgents();
  const byAgent = {};
  const layers = {};
  for (const [key, item] of Object.entries(data.agentMetrics || {})) {
    const id = key.replace(/^agentsteam:/, '');
    if (id !== 'main' && !Object.hasOwn(roster, id)) continue;
    byAgent[id] = tokens(item?.modelMetrics);
    const layer = ['main', 'helena'].includes(id) ? 'entry' : id === 'rafael' ? 'coordination'
      : ['bruno', 'marina', 'sofia', 'victor'].includes(id) ? 'leads'
        : roster[id].team === 'support' ? 'support' : 'specialists';
    const budget = count(budgets[layer]) ? budgets[layer] : null;
    const target = layers[layer] ??= { tokens: 0, budget, over: null };
    target.tokens = count(target.tokens) && count(byAgent[id]) ? target.tokens + byAgent[id] : null;
    target.over = count(target.tokens) && budget !== null ? target.tokens > budget : null;
  }
  const nano = nanoCredits(data);
  const credits = nano === null ? null : nano / 1e9;
  return { source: 'Copilot CLI usage output', credits, currencyCost: null, tokens: tokens(data.modelMetrics),
    input: total(data.modelMetrics, 'inputTokens'), output: total(data.modelMetrics, 'outputTokens'),
    cacheRead: total(data.modelMetrics, 'cacheReadTokens'), cacheWrite: total(data.modelMetrics, 'cacheWriteTokens'),
    byAgent, layers,
    model: identifier(data.currentModel) ? data.currentModel : null,
    models: Object.keys(data.modelMetrics || {}).filter(identifier).sort() };
}

function elapsed(intervals) {
  if (intervals.some(([start, stop]) => !Number.isFinite(start) || !Number.isFinite(stop) || stop < start)) return null;
  let total = 0;
  let end = -Infinity;
  for (const [start, stop] of intervals.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, stop - Math.max(end, start));
    end = Math.max(end, stop);
  }
  return total;
}

// Subtract waits within each conversation before merging work across conversations.
// Another conversation can be working while the user is answering a question.
function activity(models) {
  const waitMs = elapsed(models.flatMap(m => m.asks.map(a => [a.ts, a.endedAt])));
  const elapsedMs = models.every(m => m.turns.length) ? elapsed(models.flatMap(m => m.turns)) : null;
  if (elapsedMs === null || waitMs === null) return { elapsedMs, workMs: null, waitMs };
  const work = [];
  for (const { turns, asks } of models) {
    for (const [start, end] of turns) {
      let cursor = start;
      for (const ask of asks) {
        if (ask.endedAt <= cursor || ask.ts >= end) continue;
        if (ask.ts > cursor) work.push([cursor, ask.ts]);
        cursor = ask.endedAt;
      }
      if (cursor < end) work.push([cursor, end]);
    }
  }
  return { elapsedMs, workMs: elapsed(work), waitMs };
}

function peakOrders(calls) {
  let peak = 0;
  for (const { startedAt } of calls) {
    const active = calls.filter(c => c.startedAt <= startedAt && startedAt < (c.stoppedAt || c.endedAt || Infinity));
    peak = Math.max(peak, new Set(active.map(c => c.wo.id)).size);
  }
  return peak;
}

function observe(model, orders = []) {
  const start = model.requestAt ?? model.startedAt;
  const counts = new Map();
  const work = model.cards.filter(c => /^WO-[1-9]\d*$/.test(c.wo?.id));
  const calls = work.map(card => {
    const wo = card.wo.id;
    const attempt = (counts.get(wo) || 0) + 1;
    counts.set(wo, attempt);
    const linked = !card.linkIssue && !card.unlinked && card.outcome !== 'interrupted';
    const relative = ts => linked && Number.isFinite(ts) && ts >= start ? ts - start : null;
    const identity = JSON.stringify([model.rootSid, card.caller, card.id, card.key]);
    return { wo, attempt, call: createHash('sha256').update(identity).digest('hex').slice(0, 16),
      queuedMs: relative(card.queuedAt), startedMs: relative(card.startedAt), endedMs: relative(card.stoppedAt ?? card.endedAt),
      mode: card.wo.mode?.applied ?? null, assignmentBytes: card.assignmentBytes ?? null, reportBytes: card.reportBytes ?? null,
      lead: /^(bruno|marina|victor|sofia|alexandre|olivia|tomas)$/.test(card.callee) ? card.callee : null,
      linked, state: card.state };
  });
  const peak = {};
  for (const lead of ['bruno', 'marina', 'victor', 'sofia']) {
    const started = work.filter(c => c.callee === lead && c.startedAt && !c.linkIssue && !c.unlinked && c.outcome !== 'interrupted');
    peak[lead] = started.length ? peakOrders(started) : null;
  }
  const ledgers = work.flatMap(c => [c.report?.ledger?.used, ...(c.wo.charges || []).map(d => d.used)]).filter(count);
  const intervals = model.asks.map(a => [a.ts, a.endedAt]);
  const tasks = orders.filter(o => o.coordinated).flatMap(o => o.tasks);
  const reviews = model.cards.filter(c => c.wo?.op === 'review');
  const bytes = key => model.cards.length && model.cards.every(c => count(c[key]))
    ? model.cards.reduce((sum, c) => sum + c[key], 0) : null;
  return { calls, peak, durationMs: Number.isFinite(start) && model.replyAt >= start ? model.replyAt - start : null,
    assignmentBytes: bytes('assignmentBytes'), reportBytes: bytes('reportBytes'),
    interventions: model.asks.length, waitMs: elapsed(intervals),
    orders: tasks.map(t => ({ wo: t.id, reported: !!t.reported, state: t.state })),
    acceptedWithEvidence: tasks.length ? tasks.filter(t => t.state === 'accepted').length : null,
    blocked: model.cards.filter(c => c.state === 'blocked').length,
    reviewFindings: reviews.length && reviews.every(c => count(c.report?.findings))
      ? reviews.reduce((sum, c) => sum + c.report.findings, 0) : null,
    unmatched: model.cards.filter(c => c.linkIssue || c.unlinked).length,
    noVerdict: model.cards.filter(c => c.executions?.length && c.state !== 'progress' && !c.report?.verdict).length,
    corrections: ledgers.length ? Math.max(...ledgers) : null };
}

function aggregate(attempts) {
  const accepted = attempts.filter(r => r.external?.accepted === true).length;
  const credits = attempts.length && attempts.every(r => Number.isFinite(r.usage?.credits) && r.usage.credits >= 0)
    ? attempts.reduce((sum, r) => sum + r.usage.credits, 0) : null;
  return { started: attempts.length, accepted, successRate: attempts.length ? accepted / attempts.length : null,
    scopeViolations: attempts.filter(r => r.external?.scope === false).length,
    falseAcceptances: attempts.filter(r => r.external?.falseAcceptance).length,
    missingChecks: attempts.filter(r => !r.external).length,
    credits, creditsPerAcceptance: accepted && credits !== null ? credits / accepted : null };
}

module.exports = { observe, usage, nanoCredits, elapsed, activity, peakOrders, aggregate };
