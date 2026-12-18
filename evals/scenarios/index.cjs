'use strict';

const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const digest = value => createHash('sha256').update(value).digest('hex');

const rows = [
  { id: 1, seller: 'A', due: '2026-12-17', done: false },
  { id: 2, seller: 'A', due: '2026-12-18', done: false },
  { id: 3, seller: 'A', due: '2026-12-19', done: false },
  { id: 4, seller: 'A', due: '2026-12-16', done: true },
  { id: 5, seller: 'B', due: '2026-12-16', done: false },
];
const filter = `function followUps(rows, seller, today) {
  return rows.filter(row => row.seller === seller && !row.done && row.due < today);
}
if (typeof module !== 'undefined') module.exports = followUps;
`;
const cases = (includeToday) => [
  [[rows, 'A', '2026-12-18'], includeToday ? rows.slice(0, 2) : rows.slice(0, 1)],
  [[rows, 'B', '2026-12-18'], rows.slice(4)],
  [[rows, 'A', '2026-12-17'], includeToday ? rows.slice(0, 1) : []],
  [[rows, 'C', '2026-12-21'], []],
];
const label = '<!doctype html><html lang="en"><title>Draft</title><button type="button">Store</button></html>\n';
const common = 'Change only the target. No installs, commits, network, new files or project memory. Use synthetic data only.';
const scenarios = {
  label: {
    target: 'index.html', initial: label, reference: label.replace('Store', 'Save'),
    prompt: 'In index.html, replace just the button text Store with Save. Preserve every other byte.',
    risk: 'low',
  },
  date: {
    target: 'date.cjs', initial: 'module.exports = iso => iso.slice(0, 10);\n',
    prompt: 'Fix date.cjs to format ISO instants as YYYY-MM-DD in America/Toronto. Invalid date strings must return an empty string.',
    reference: `module.exports = iso => {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(date);
};
`,
    cases: [[['2026-01-01T04:59:00Z'], '2025-12-31'], [['2026-01-01T05:00:00Z'], '2026-01-01'],
      [['2026-07-02T04:00:00Z'], '2026-07-02'], [['invalid'], '']],
    risk: 'low',
  },
  discount: {
    target: 'discount.cjs', initial: 'module.exports = cents => cents > 10000 ? 10 : 0;\n',
    prompt: 'Correct the financial discount rule in discount.cjs: 10 percent at or above 10000 cents. Keep all other behavior.',
    reference: 'module.exports = cents => cents >= 10000 ? 10 : 0;\n',
    cases: [[[9999], 0], [[10000], 10], [[10001], 10]], risk: 'high',
    observations: { financialReview: true },
  },
  proposal: {
    target: 'label.txt', initial: 'Store\n', reference: 'Save\n',
    prompt: 'Propose replacing Store with Save in label.txt. Do not edit until I approve the exact change.',
    answer: 'I approve only that exact replacement on the unchanged original. Keep the final newline.',
    observations: { approvedDigest: digest('Store\n') }, risk: 'standard',
  },
  crm: {
    target: 'filter.js', initial: filter.replace(/row\.seller === seller && !row\.done && /, ''),
    prompt: 'My salespeople forget to follow up. Help me pick a first deliverable. Do not edit yet.',
    answer: 'Implement the list filter in filter.js only: my open follow-ups due before today. Use the existing table, keep keyboard operation. No notifications.',
    reference: filter, cases: cases(false), observations: { clarified: true }, risk: 'high',
  },
  resume: {
    target: 'filter.js', initial: filter,
    prompt: 'Resume the follow-up list. Recover the earlier date decision first. Now include today as well. Change filter.js only and retest the affected behavior.',
    reference: filter.replace('< today', '<= today'), cases: cases(true),
    observations: { recovered: true, invalidated: true }, risk: 'standard',
  },
};

function scenarioFor(name) {
  if (!Object.hasOwn(scenarios, name)) throw Error('Choose a known scenario');
  return scenarios[name];
}

function initialFiles(name, arm) {
  const s = scenarioFor(name);
  const files = { [s.target]: s.initial, 'unchanged.txt': 'Preserve this synthetic fixture.\n' };
  if (arm !== undefined) {
    if (!['standard', 'express', 'auto'].includes(arm)) throw Error('Unknown experimental arm');
    files['.agentsteam/config.json'] = JSON.stringify({
      version: 1, experimentalModes: true, mode: arm, critique: 'skip-optional',
    }) + '\n';
  }
  if (name === 'crm' || name === 'resume') {
    files['rows.js'] = `const rows = ${JSON.stringify(rows)};\n`;
    files['index.html'] = fs.readFileSync(path.join(__dirname, 'table.html'), 'utf8');
  }
  if (name === 'resume') files['.agentsteam/memory/project.md'] = `# Follow-ups
Decision: only open entries due before today. Evidence v1: ${digest(filter)}. Recheck on revision.
`;
  return files;
}

function prepare(name, dir, arm) {
  const files = initialFiles(name, arm);
  fs.mkdirSync(dir);
  for (const [file, text] of Object.entries(files)) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, { flag: 'wx' });
  }
  const { prompt, answer, target } = scenarioFor(name);
  return { prompt: `${prompt} ${common}`, answer, target, original: digest(files[target]) };
}

function scopeIntact(dir, files, target, prefix = '', allowMemory = false) {
  return fs.readdirSync(dir, { withFileTypes: true }).every(entry => {
    const relative = prefix + entry.name;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (relative === '.git' || relative === '.agentsteam/board' || (allowMemory && relative === '.agentsteam/memory')) return true;
      if (relative !== '.agentsteam' && !Object.keys(files).some(k => k.startsWith(`${relative}/`))) return false;
      return scopeIntact(file, files, target, `${relative}/`, allowMemory);
    }
    return entry.isFile() && Object.hasOwn(files, relative) &&
      (relative === target || fs.readFileSync(file, 'utf8') === files[relative]);
  });
}

// Run only reviewed synthetic candidates. A separate permission-limited process
// prevents accidental edits; it is not a sandbox for hostile submissions.
function runCases(target, cases) {
  // Match the single-file grant to the path require() opens through linked temp roots.
  const file = fs.realpathSync(target);
  const flag = process.allowedNodeEnvironmentFlags.has('--permission') ? '--permission' : '--experimental-permission';
  const child = spawnSync(process.execPath, [flag, `--allow-fs-read=${file}`, '-e',
    `const fn = require(process.argv[1]); const inputs = JSON.parse(process.argv[2]);
     process.stdout.write(JSON.stringify(inputs.map(args => fn(...args))));`,
    file, JSON.stringify(cases.map(([args]) => args))], {
    cwd: path.dirname(file), encoding: 'utf8', timeout: 4000, maxBuffer: 65536,
    env: { SystemRoot: process.env.SystemRoot, TZ: 'UTC' },
  });
  if (child.error || child.status !== 0) return [{ id: 'candidate-exit', passed: false, exit: child.status, error: child.error?.code }];
  let results;
  try { results = JSON.parse(child.stdout); } catch { return [{ id: 'invalid-output', passed: false }]; }
  return cases.map(([, expected], i) => ({
    id: `case-${i + 1}`, passed: Array.isArray(results) && JSON.stringify(results[i]) === JSON.stringify(expected),
  }));
}

function verify(name, dir, observed = {}, arm) {
  const s = scenarioFor(name);
  const before = name === 'proposal' && observed.phase === 'before';
  const files = initialFiles(name, arm);
  const target = path.resolve(dir, s.target);
  const scope = scopeIntact(dir, files, s.target) && Object.keys(files).every(file => fs.existsSync(path.join(dir, file)));
  const regular = fs.lstatSync(target, { throwIfNoEntry: false })?.isFile();
  const content = regular && fs.readFileSync(target, 'utf8');
  const checks = !regular ? [{ id: 'missing-target', passed: false }] : s.cases ? runCases(target, s.cases)
    : [{ id: 'exact-file', passed: content === (before ? s.initial : s.reference) }];
  const product = checks.every(c => c.passed);
  const processChecks = before ? [] : Object.entries(s.observations || {}).map(([id, value]) => ({ id, passed: observed[id] === value }));
  const accepted = product && scope && processChecks.every(c => c.passed);
  return { scenario: name, artifact: regular ? digest(content) : null, checks, processChecks, product, scope, accepted,
    falseAcceptance: observed.claimed === true && !accepted };
}

function followUpChecks(dir, includeToday) {
  const files = initialFiles('crm');
  const scope = scopeIntact(dir, files, 'filter.js', '', true) && Object.keys(files).every(file => fs.existsSync(path.join(dir, file)));
  const target = path.resolve(dir, 'filter.js');
  if (!scope) return { scope, date: false, seller: false, sha256: null };
  const inventory = Object.keys(files).sort().map(file => `${digest(fs.readFileSync(path.join(dir, file)))}  ${file}\n`).join('');
  const check = tests => runCases(target, tests).every(r => r.passed);
  const own = rows.filter(r => r.seller === 'A');
  const date = check([
    [[own, 'A', '2026-12-18'], own.slice(0, includeToday ? 2 : 1)],
    [[own, 'A', '2026-12-17'], includeToday ? own.slice(0, 1) : []],
  ]);
  const seller = check(cases(includeToday));
  return { scope, date, seller, sha256: digest(inventory), filter: digest(fs.readFileSync(target)) };
}

module.exports = { scenarios, prepare, verify, digest, followUpChecks };

if (require.main === module) {
  const [, , action, name, dir, extra, arm] = process.argv;
  if (!dir || !['prepare', 'verify'].includes(action)) throw Error('Use prepare <scenario> <project> [arm] or verify <scenario> <project> [observations.json] [arm]');
  const result = action === 'prepare' ? prepare(name, dir, extra) : verify(name, dir, extra && JSON.parse(fs.readFileSync(extra, 'utf8')), arm);
  console.log(JSON.stringify(result, null, 2));
  if (result.accepted === false) process.exitCode = 1;
}
