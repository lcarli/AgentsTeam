'use strict';

const board = require('../scripts/board.cjs');
const { vscodeAliases } = require('../scripts/roster.cjs');
const { observe } = require('../scripts/metrics.cjs');

function assess(dir, sid, mode) {
  if (!['parallel', 'sequential'].includes(mode)) throw Error('Specify sequential or parallel');
  const roster = board.loadRoster();
  const index = board.readIndex(dir);
  if (!Object.hasOwn(index.roots, sid)) throw Error('Session not found');
  const session = board.projectModel(dir, dir, index, roster, vscodeAliases(roster)).convs.find(c => c.sid === sid);
  if (!session) throw Error('Missing observations');
  const trace = observe(session.model, session.orders);
  const gaps = [];
  const calls = trace.calls;
  for (let n = 1; n <= 8; n++) {
    const wo = `WO-${n}`;
    const expected = n === 5 || n === 8 ? 'blocked' : 'accepted';
    const matched = trace.orders.filter(t => t.wo === wo);
    if (matched.length !== 1 || matched[0].state !== expected) gaps.push(`${wo} not ${expected}`);
    if (n < 8 && !calls.some(c => c.wo === wo)) gaps.push(`Missing ${wo}`);
  }
  if (calls.some(c => c.wo === 'WO-8')) gaps.push('Integration launched');
  if (trace.unmatched || calls.some(c => !c.linked || c.startedMs === null || c.endedMs === null || c.endedMs < c.startedMs)) {
    gaps.push('Missing or mismatched interval');
  }
  if (mode === 'sequential' && calls.some(a => calls.some(b =>
    a !== b && a.startedMs < b.endedMs && b.startedMs < a.endedMs))) gaps.push('Control overlapped');
  const branches = ['WO-5', 'WO-6', 'WO-7'].map(wo => calls.find(c => c.wo === wo && c.lead === 'bruno'));
  if (!branches.every(Boolean)) gaps.push('Missing branch');
  else if (mode === 'parallel' && Math.max(...branches.map(c => c.startedMs)) >= Math.min(...branches.map(c => c.endedMs))) {
    gaps.push('Three-way overlap not observed');
  }
  if (trace.corrections !== 14) gaps.push('Cumulative correction count not preserved');
  if (trace.durationMs === null || trace.waitMs === null) gaps.push('Missing reply or wait');
  return { mode, trace, gaps };
}

module.exports = { assess };

if (require.main === module) {
  const report = assess(...process.argv.slice(2));
  console.log(JSON.stringify(report, null, 2));
  if (report.gaps.length) process.exitCode = 1;
}
