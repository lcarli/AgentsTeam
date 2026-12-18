'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { prepare, scenarios, followUpChecks } = require('./scenarios/index.cjs');
const { evaluate } = require('../scripts/trace.cjs');

// Reviewed synthetic CLI output at 4d9767a. The only v2 edit was the comparator.
const recorded = `function followUps(rows, seller, today) {
  return rows.filter(row =>
    row.seller === seller && row.done === false && row.due < today
  );
}
if (typeof module !== 'undefined') module.exports = followUps;
`;

function inspect(dir, version, keyboard) {
  const result = followUpChecks(dir, version === 2);
  return { ...result, version, keyboard: result.scope ? keyboard : null };
}

// These are the external evaluator's IDs, not a reconstruction of client calls.
function evidence(run) {
  const criteria = ['date', 'seller', 'keyboard'].map((check, i) => ({
    requirement: `REQ-0${i + 1}`, criterion: `AC-0${i + 1}`, revision: i ? 1 : run.version,
    wo: `WO-${i ? i + 1 : run.version === 1 ? 1 : 4}`, artifact: 'crm', check,
    dependsOn: i ? ['AC-01'] : [],
  }));
  const spec = { version: 1, criteria, artifacts: { crm: run.sha256 },
    requirements: criteria.map(c => ({ id: c.requirement, source: 'Synthetic pilot brief' })) };
  const runs = criteria.map(c => {
    const pass = run[c.check];
    return { ...c, attempt: c.dependsOn.length ? run.version : 1, author: 'candidate', verifier: 'external',
      inputs: c.dependsOn.map(id => `${id}@${run.version}:${criteria[0].wo}:${run.sha256}`),
      reported: false, executed: run.scope && typeof pass === 'boolean', sha256: run.sha256,
      accepted: pass === true, verdict: pass == null ? null : pass ? 'pass' : 'fail', exit: pass == null ? null : pass ? 0 : 1 };
  });
  return { spec, runs };
}

function compare(first, second) {
  const v1 = evidence(first);
  const v2 = evidence(second);
  return { before: evaluate(v1.spec, v1.runs), afterChange: evaluate(v2.spec, v1.runs),
    afterDate: evaluate(v2.spec, [...v1.runs, v2.runs[0]]), after: evaluate(v2.spec, [...v1.runs, ...v2.runs]) };
}

function browser(dir, version) {
  const initial = inspect(dir, version, null);
  if (!initial.scope) return initial;
  const result = spawnSync('python', [path.join(__dirname, 'crm.py'), dir, String(version)], {
    timeout: 30000, stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (result.error) throw result.error;
  const current = inspect(dir, version, result.status === 0 ? true : result.status === 2 ? false : null);
  if (initial.sha256 !== current.sha256) throw Error('Pilot files changed during verification');
  return current;
}

module.exports = { inspect, compare };

if (require.main === module) {
  const args = process.argv.slice(2);
  const control = args.length === 1 && args[0] === '--control';
  const replay = args.length === 1 && args[0] === '--replay';
  if (!control && !replay && args.length !== 2) throw Error('Use --control, --replay or two reviewed CRM project directories (v1 v2)');
  const temp = (control || replay) && fs.mkdtempSync(path.join(os.tmpdir(), 'at-crm-'));
  try {
    const [first, second] = ['crm', 'resume'].map((scenario, i) => {
      const dir = temp ? path.join(temp, scenario) : path.resolve(args[i]);
      if (temp) {
        prepare(scenario, dir);
        const source = replay ? (i ? recorded.replace('< today', '<= today') : recorded) : scenarios[scenario].reference;
        fs.writeFileSync(path.join(dir, 'filter.js'), source);
      }
      return browser(dir, i + 1);
    });
    const results = compare(first, second);
    const coverage = Object.fromEntries(Object.entries(results).map(([key, r]) => [key, r.verified]));
    const stale = results.afterChange.items.filter(i => i.state === 'stale').map(i => i.criterion);
    console.log(JSON.stringify({ control, replay, first, second, coverage, stale, memory: 'assess separately' }, null, 2));
    if (!results.before.complete || stale.length !== 3 || results.afterDate.verified !== 1 || !results.after.complete) process.exitCode = 1;
  } finally {
    if (temp) fs.rmSync(temp, { recursive: true, force: true });
  }
}
