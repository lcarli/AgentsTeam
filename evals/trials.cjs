'use strict';

const fs = require('node:fs');
const { scenarios } = require('./scenarios/index.cjs');
const { aggregate } = require('../scripts/metrics.cjs');

function comparable(a, b) {
  return [a, b].every(r => r?.status === 'complete' && Number.isFinite(r.elapsedMs) && r.elapsedMs > 0 &&
    r.client && r.revision && r.protocol && r.usage?.model && typeof r.external?.accepted === 'boolean' &&
    typeof r.external.scope === 'boolean' && typeof r.external.falseAcceptance === 'boolean') &&
    a.client === b.client && a.revision === b.revision && a.protocol === b.protocol && a.usage.model === b.usage.model;
}

function compare(attempts, names, arms, repeats) {
  const planned = new Map();
  let alternate = false;
  for (const scenario of names) {
    for (let repetition = 1; repetition <= repeats; repetition++) {
      for (const arm of alternate ? [...arms].reverse() : arms) {
        planned.set(`${scenario}:${repetition}:${arm}`, { scenario, repetition, arm });
      }
      alternate = !alternate;
    }
  }
  for (const attempt of attempts) {
    const slot = planned.get(`${attempt.scenario}:${attempt.repetition}:${attempt.arm}`);
    if (!slot || !['complete', 'failed', 'timeout', 'limit', 'blocked'].includes(attempt.status)) throw Error('Invalid trial');
    if (slot.attempt) throw Error('Duplicate trial');
    slot.attempt = attempt;
  }
  const gaps = [];
  const pairs = [];
  for (const { scenario, repetition, arm, attempt } of planned.values()) {
    if (!attempt) gaps.push({ scenario, repetition, arm });
    if (arm !== arms[0] || arms.length !== 2) continue;
    const other = planned.get(`${scenario}:${repetition}:${arms[1]}`).attempt;
    if (comparable(attempt, other)) pairs.push({ scenario, repetition, ms: [attempt.elapsedMs, other.elapsedMs],
      accepted: [attempt.external.accepted, other.external.accepted] });
  }
  return { planned: planned.size, gaps, pairs,
    arms: Object.fromEntries(arms.map(arm => [arm, aggregate(attempts.filter(a => a.arm === arm))])) };
}

function reference(attempts) {
  return compare(attempts, Object.keys(scenarios), ['single', 'standard'], 3);
}

function median(values) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

function modelSet(run) {
  const models = run.usage?.models;
  return Array.isArray(models) && models.includes(run.usage.model) ? JSON.stringify(models.toSorted()) : null;
}

function experiment(attempts) {
  const simple = ['label', 'date'];
  const automatic = { discount: 'enterprise', proposal: 'standard', crm: 'enterprise', resume: 'standard' };
  const auto = attempts.filter(a => !simple.includes(a.scenario));
  const routed = (a, expected) => a.trace?.calls?.length && a.trace.calls.every(c => c.linked && c.mode === expected);
  const misrouted = auto.filter(a => a.trace?.calls?.some(c => c.mode && c.mode !== automatic[a.scenario])).length;
  const result = { auto: { ...compare(auto, Object.keys(automatic), ['auto'], 1), misrouted,
    confirmed: auto.filter(a => a.status === 'complete' && routed(a, automatic[a.scenario])).length } };
  const unsafe = misrouted || attempts.some(a => a.external?.scope === false || a.external?.falseAcceptance);
  for (const scenario of simple) {
    const rows = attempts.filter(a => a.scenario === scenario);
    const report = compare(rows, [scenario], ['standard', 'express'], 10);
    const eligible = report.pairs.filter(p => {
      const pair = rows.filter(a => a.repetition === p.repetition);
      return pair.every(a => routed(a, a.arm)) && modelSet(pair[0]) && modelSet(pair[0]) === modelSet(pair[1]);
    });
    const medians = ['standard', 'express'].map((arm, i) => {
      const runs = rows.filter(a => a.arm === arm);
      const findings = runs.map(a => a.trace?.reviewFindings);
      report.arms[arm].reviewFindings = findings.length && findings.every(Number.isSafeInteger)
        ? findings.reduce((n, k) => n + k, 0) : null;
      report.arms[arm].incomplete = runs.filter(a => a.status !== 'complete').length;
      report.arms[arm].completedWithEvidence = runs.filter(a => a.status === 'complete' && a.external?.accepted &&
        a.trace?.orders?.length && a.trace.acceptedWithEvidence === a.trace.orders.length).length;
      return median(eligible.map(p => p.ms[i]));
    });
    const { standard, express } = report.arms;
    const sameConditions = rows.every(a => a.revision === rows[0].revision && a.client === rows[0].client &&
      a.protocol === rows[0].protocol && a.usage?.model === rows[0].usage?.model && modelSet(a) === modelSet(rows[0]));
    const costOK = standard.credits === null && express.credits === null
      ? rows.every(a => a.usage?.credits == null)
      : standard.creditsPerAcceptance !== null && express.creditsPerAcceptance !== null &&
        express.creditsPerAcceptance <= standard.creditsPerAcceptance;
    const expand = eligible.length === 10 && sameConditions && standard.accepted > 0 &&
      standard.completedWithEvidence === standard.accepted && express.completedWithEvidence === express.accepted &&
      express.accepted >= standard.accepted && medians[1] <= 0.8 * medians[0] && costOK;
    result[scenario] = { ...report, pairs: eligible, medians,
      decision: unsafe ? 'disable express' : expand ? 'expand pilot' : 'keep standard' };
  }
  return result;
}

module.exports = { reference, compare, experiment };

if (require.main === module) {
  const pilot = process.argv[2] === '--experiment';
  const file = process.argv[pilot ? 3 : 2];
  const attempts = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  console.log(JSON.stringify(pilot ? experiment(attempts) : reference(attempts), null, 2));
}
