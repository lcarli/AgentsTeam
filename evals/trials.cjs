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
    if (arm !== arms[0]) continue;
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

module.exports = { reference, compare };

if (require.main === module) {
  const attempts = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : [];
  console.log(JSON.stringify(reference(attempts), null, 2));
}
