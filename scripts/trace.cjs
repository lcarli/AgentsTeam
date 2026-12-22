'use strict';

const fs = require('node:fs');
const { projectData, ProjectDataError } = require('./history.cjs');

const sha = /^[0-9a-f]{64}$/;
const name = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const requirement = /^REQ-\d{1,12}$/;
const criterion = /^AC-\d{1,12}$/;
const positive = n => Number.isSafeInteger(n) && n > 0;
const matches = (expression, value) => typeof value === 'string' && expression.test(value);

function validate(spec) {
  if (spec?.version !== 1 || !Array.isArray(spec.requirements) || !spec.requirements.length ||
      !Array.isArray(spec.criteria) || !spec.artifacts || typeof spec.artifacts !== 'object' ||
      Array.isArray(spec.artifacts) || spec.criteria.length > 1000) throw new ProjectDataError('Invalid evidence map v1');
  const scope = new Set();
  for (const r of spec.requirements) {
    if (!matches(requirement, r?.id) || scope.has(r.id) || typeof r.source !== 'string' || !r.source.trim()) {
      throw new ProjectDataError('Missing source or invalid/duplicate requirement');
    }
    scope.add(r.id);
  }
  const byId = new Map();
  for (const c of spec.criteria) {
    if (!matches(criterion, c?.criterion) || byId.has(c.criterion) || !scope.has(c.requirement) || !positive(c.revision) ||
        !matches(/^WO-[1-9]\d{0,11}$/, c.wo) || !matches(name, c.artifact) || !matches(name, c.check) ||
        !Array.isArray(c.dependsOn) || c.dependsOn.some(id => !matches(criterion, id))) {
      throw new ProjectDataError('Invalid or duplicate criterion');
    }
    byId.set(c.criterion, c);
  }
  return byId;
}

// Bind every upstream revision, including transitive ones. Rechecking a
// prerequisite on changed inputs must not revive the old downstream pass.
function evaluate(spec, runs) {
  const byId = validate(spec);
  const states = new Map();
  const visit = id => {
    if (states.get(id) === null) throw new ProjectDataError('Criterion dependency cycle');
    if (states.has(id)) return states.get(id);
    const c = byId.get(id);
    if (!c) throw new ProjectDataError('Unknown criterion dependency');
    states.set(id, null);
    const deps = c.dependsOn.map(visit);
    const inputs = [...new Set(deps.flatMap(d => [...d.inputs, `${d.criterion}@${d.revision}:${d.wo}:${d.sha256}`]))].sort();
    const hash = spec.artifacts[c.artifact];
    const run = runs.findLast(r => r.criterion === id);
    const stale = run && (run.requirement !== c.requirement || run.revision !== c.revision ||
      run.wo !== c.wo || run.check !== c.check || run.artifact !== c.artifact ||
      (run.sha256 && run.sha256 !== hash) ||
      JSON.stringify([...(run.inputs || [])].sort()) !== JSON.stringify(inputs));
    const passed = run?.accepted === true && run.executed === true && run.exit === 0 && run.verdict === 'pass' &&
      positive(run.attempt) && matches(name, run.author) && matches(name, run.verifier) &&
      run.verifier.toLowerCase() !== run.author.toLowerCase() && matches(sha, hash) && run.sha256 === hash;
    const state = stale || deps.some(d => d.state === 'stale') ? 'stale'
      : passed && deps.every(d => d.state === 'verified') ? 'verified' : 'pending';
    const item = { ...c, inputs, state, sha256: matches(sha, hash) ? hash : null, attempt: run?.attempt ?? null,
      observedHash: run?.sha256 ?? null, reported: run?.reported === true, executed: run?.executed === true,
      verdict: run?.verdict ?? null, verifier: run?.verifier ?? null, conv: run?.conv, taskKey: run?.taskKey,
      observedWo: run?.wo };
    states.set(id, item);
    return item;
  };
  const items = [...byId.keys()].map(visit);
  const ids = spec.requirements.map(r => r.id);
  const uncovered = ids.filter(id => !items.some(i => i.requirement === id));
  const verified = ids.filter(id => !uncovered.includes(id) && items.every(i => i.requirement !== id || i.state === 'verified')).length;
  return { total: ids.length, verified, uncovered, items, complete: verified === ids.length };
}

function observations(spec, orders) {
  validate(spec);
  const runs = [];
  for (const order of orders.filter(o => o.coordinated)) for (const t of order.tasks) {
    for (const [i, text] of t.criteria.entries()) {
      const match = /^(REQ-\d+)\/(AC-\d+)@([1-9]\d*)\s/.exec(text);
      if (!match) continue;
      const [, req, ac, rev] = match;
      const c = spec.criteria.find(x => x.criterion === ac);
      if (!c) continue;
      const attempts = t.calls.filter(x => x.role.startsWith('attempt '));
      const last = attempts.at(-1)?.card;
      const qa = t.calls.findLast(({ card }) => last?.child && card.caller === last.child &&
        card.wo?.op === 'verify' && t.checks.includes(card.callee) && !card.linkIssue && !card.unlinked)?.card;
      const executions = qa?.executions || [];
      const identity = executions.filter(e => e.stage === 'identity');
      const checks = executions.filter(e => ['suite', 'cases'].includes(e.stage));
      const evidence = t.acceptance.some(item => item.id)
        ? t.acceptance.find(item => item.id === ac + '@' + rev) : t.acceptance[i];
      const detail = evidence?.detail || '';
      runs.push({ requirement: req, criterion: ac, revision: Number(rev), wo: t.id, attempt: attempts.length,
        artifact: c.artifact, check: c.check, author: t.owner, verifier: qa?.callee, verdict: qa?.report?.verdict,
        reported: t.reported, executed: checks.length > 0, conv: order.conv, taskKey: t.key,
        exit: checks.every(e => e.exit === 0 && (!e.total || e.passed === e.total)) ? 0 : 1,
        sha256: identity.length && identity.every(e => e.exit === 0 && e.sha256 === identity[0].sha256) ? identity[0].sha256 : null,
        inputs: detail.match(/AC-\d+@[1-9]\d*:WO-[1-9]\d*:[0-9a-f]{64}\b/g) || [],
        accepted: t.state === 'accepted' && evidence?.status === 'pass' && detail.split(/\s+/).includes(c.check) });
    }
  }
  return runs;
}

// A projection of explicitly identified WO criteria, never an inference
// about requirements outside the plan. An approved evidence map takes priority.
function planCoverage(orders) {
  const items = [];
  for (const order of orders.filter(o => o.coordinated)) for (const task of order.tasks) {
    if (!task.strict) continue;
    for (const item of task.acceptance) {
      const match = /^(REQ-\d+)\/(AC-\d+)@([1-9]\d*)\s/.exec(item.text);
      if (!match) continue;
      const [, requirement, criterion, revision] = match;
      const id = criterion + '@' + revision;
      const qa = task.calls.findLast(({card}) => card.wo?.op === 'verify' && card.callee === 'pedro')?.card;
      const verified = item.id === id && item.status === 'pass' && task.state === 'accepted' &&
        qa?.report?.verdict === 'pass' && !require('./integrity.cjs').reconcile(qa.executions || [], [id]);
      items.push({ requirement, criterion, revision: Number(revision), wo:task.id, check:id, conv:order.conv,
        taskKey:task.key, state: verified ? 'verified' : 'pending', verifier:qa?.callee, verdict:qa?.report?.verdict });
    }
  }
  if (!items.length) return null;
  const ids = new Set(items.map(i => i.requirement));
  const verified = [...ids].filter(id => items.every(i => i.requirement !== id || i.state === 'verified')).length;
  return { source:'plan', total:ids.size, verified, items, uncovered:[], complete:verified === ids.size };
}

function coverage(root, orders) {
  try {
    const spec = projectData(root, 'evidence.json');
    return spec === undefined ? planCoverage(orders) : evaluate(spec, observations(spec, orders));
  } catch (err) {
    if (!(err instanceof SyntaxError || err instanceof ProjectDataError || err.syscall)) throw err;
    return { error: 'Invalid or unreadable evidence.json. Coverage unavailable.', complete: false };
  }
}

module.exports = { evaluate, observations, coverage };

if (require.main === module) {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const result = evaluate(read(process.argv[2]), read(process.argv[3]));
  console.log(JSON.stringify(result, null, 2));
  if (!result.complete) process.exitCode = 1;
}
