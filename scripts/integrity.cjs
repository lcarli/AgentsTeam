'use strict';

const fs = require('node:fs');
const path = require('node:path');
const hash = text => require('node:crypto').createHash('sha256').update(text).digest('hex');
const { withLock, writeAtomic } = require('./history.cjs');

// Store definition digests only. Inputs and transient scheduling notes are not definitions.
function reserve(dir, record, raw) {
  dir = path.join(dir, 'definitions');
  try { fs.mkdirSync(dir, { mode: 0o700 }); } catch (err) { if (err.code !== 'EEXIST') throw err; }
  if (!fs.lstatSync(dir).isDirectory()) return 'Invalid definition store';
  const wo = record.wo;
  const file = path.join(dir, 'plan-' + hash(JSON.stringify([record.sid, record.aid, wo.activity])) + '.json');
  let decision = 'Plan lock unavailable';
  withLock(dir, () => {
    if (fs.existsSync(file) && !fs.lstatSync(file).isFile()) throw Error('Invalid definition file');
    const entries = new Map(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []);
    const seen = new Set();
    for (const [i, order] of wo.orders.entries()) {
      const { id, deps, issues, ...definition } = order;
      if (issues.length || seen.has(id) || new Set(deps).size !== deps.length) {
        decision = 'Invalid or duplicate definition: ' + id;
        return;
      }
      if (wo.integrity === 'v2' && order.contact === 'bruno') {
        const ids = [...order.criteria, ...order.done].map(keyOf);
        if (order.criteria.some(t => !keyOf(t)?.startsWith('AC-')) ||
            order.done.some(t => !keyOf(t)?.startsWith('DOD-')) || new Set(ids).size !== ids.length) {
          decision = id + ': acceptance_criteria must contain only unique AC IDs and definition_of_done only unique DOD IDs';
          return;
        }
      }
      seen.add(id);
      // Hash the unabridged fields as well as checking the public plan.
      const source = raw?.[i];
      const fields = source ? ['contact','assignment','deliverables','acceptance_criteria','definition_of_done','verification','reads','writes'] : Object.keys(definition);
      const digests = Object.fromEntries(fields.map(k => [k, hash(JSON.stringify((source || definition)[k] ?? []))]));
      const prior = entries.get(id);
      if (prior) {
        const changed = fields.filter(k => prior.digests[k] !== digests[k]);
        if (prior.deps.some(d => !deps.includes(d))) changed.push('depends_on');
        if (changed.length) {
          decision = 'Conflicting definition of ' + id + ': ' + changed.join(', ') + '. Preserve original and put corrections only in inputs.';
          return;
        }
      }
      entries.set(id, { digests, deps });
    }
    const visiting = new Set(), complete = new Set();
    function valid(id) {
      if (complete.has(id)) return true;
      if (!entries.has(id) || visiting.has(id)) return false;
      visiting.add(id);
      if (!entries.get(id).deps.every(valid)) return false;
      visiting.delete(id);
      complete.add(id);
      return true;
    }
    if (![...entries.keys()].every(valid)) {
      decision = 'Missing or cyclic dependency';
      return;
    }
    writeAtomic(file, JSON.stringify([...entries]));
    decision = null;
  });
  if (decision) {
    const audit = { at: Date.now(), wo: wo.id, reason: decision };
    fs.writeFileSync(path.join(dir, require('node:crypto').randomUUID() + '.denied.json'), JSON.stringify(audit), { flag:'wx', mode:0o600 });
  }
  return decision;
}

const keyOf = text => /^(?:REQ-\d+\/)?((?:AC|DOD)-\d+@[1-9]\d*)(?:\s|$)/i.exec(text)?.[1].toUpperCase();
function bind(texts, items, prefix) {
  const keys = texts.map(keyOf);
  const index = new Map(items?.map(item => [item.id, item]));
  const valid = new Set(keys).size === keys.length && keys.length === items?.length &&
    keys.every(id => id?.startsWith(prefix + '-') && index.has(id));
  return texts.map((text, i) => {
    const id = keys[i], item = index.get(id);
    const type = /\[(test|scope|review|evidence)\]/.exec(text)?.[1] || (prefix === 'AC' ? 'test' : 'evidence');
    if (!valid || item.kind !== type || !item.evidence) {
      return { id, text, status: 'pending', detail: 'Missing, duplicate, stale or incompatible evidence' };
    }
    return { id, text, status: item.status === 'passed' ? 'pass' : 'fail', detail: item.status + ' · ' + item.evidence };
  });
}

function cases(text) {
  const rows = [];
  for (const [,id,status] of text.matchAll(/^ATLAS case ([A-Za-z0-9_.@-]{1,80}) (pass|fail)$/gm)) {
    if (rows.length === 1000) return [];
    rows.push({ id, status });
  }
  return rows;
}

function reconcile(runs, expected = []) {
  const states = new Map();
  const identity = new Set();
  let tested = false;
  for (const run of runs) {
    if (run.stage === 'identity') {
      if (run.exit !== 0 || !run.sha256) return 'Unverified artifact identity';
      identity.add(run.sha256);
      continue;
    }
    if (run.inventory) {
      if (!run.inventory.stable || run.inventory.before!==run.inventory.after) return 'QA inventory changed during verification';
      identity.add(run.inventory.after);
    }
    const rows = run.cases || [];
    if (!run.total || rows.length !== run.total || new Set(rows.map(r => r.id)).size !== rows.length ||
        rows.filter(r => r.status === 'pass').length !== run.passed) return 'Incomplete case results';
    if (run.exit !== 0 && run.total === run.passed) return 'Runner error';
    tested = true;
    for (const row of rows) states.set(row.id, row.status);
  }
  if (!tested || identity.size !== 1) return 'Missing tests or changed identity';
  for (const id of expected) {
    if (!id || ![...states.keys()].some(key => key === id || key.startsWith(id + '.'))) {
      return 'No observed case for ' + (id || 'untagged criterion');
    }
  }
  if ([...states.values()].includes('fail')) return 'Unresolved failed case';
  return null;
}

// A fresh invocation must not reset unresolved failures. Use only actual
// verification after the first implementation, never a pre-edit baseline.
function reconcileHistory(calls, expected) {
  let delivered = false;
  const history = [];
  for (const {card} of calls) {
    if (['implement','fix'].includes(card.wo?.op)) delivered = true;
    if (delivered && card.callee === 'pedro' && card.wo?.op === 'verify' && !card.unlinked && !card.linkIssue) {
      history.push(card.executions || []);
    }
  }
  const current = history.pop() || [];
  const missing = new Set();
  for (const runs of history) for (const run of runs) {
    if (run.stage === 'identity') continue;
    if (run.passed !== run.total && (!run.cases || run.cases.length !== run.total)) {
      return 'Earlier failure has no complete case inventory';
    }
    for (const row of run.cases || []) if (row.status === 'fail') missing.add(row.id);
  }
  for (const run of current) for (const row of run.cases || []) {
    if (row.status === 'pass') missing.delete(row.id);
  }
  if (missing.size) return 'Unresolved cases from previous verification: ' + [...missing].join(', ');
  return reconcile(current, expected);
}

function contributors(calls) {
  return [...new Set(calls.filter(({card}) => card.state === 'done' && card.report?.status === 'completed' &&
    !card.linkIssue && !card.unlinked && ['implement','fix','verify','review'].includes(card.wo?.op))
    .map(({card}) => card.wo.op + '=' + card.callee))];
}

function evidenceLines(task) {
  const lines = [];
  for (const item of [...(task.acceptance || []), ...(task.dod || [])]) {
    if (item.id) lines.push(JSON.stringify({ id:item.id, status:item.status, evidence:item.detail }));
  }
  for (const {card} of task.calls) {
    if (card.callee !== 'pedro' || !card.executions?.length) continue;
    for (const r of card.executions) {
      const cases = r.cases?.map(c => c.id + '=' + c.status);
      lines.push(JSON.stringify({ verifier:card.callee, stage:r.stage, exit:r.exit,
        passed:r.passed, total:r.total, inventorySha256:r.sha256 || r.inventory?.after, cases }));
    }
  }
  return lines;
}

function receipt(orders) {
  const tasks = orders.filter(o => o.coordinated).flatMap(o => o.tasks);
  if (!tasks.length) return null;
  const rows = tasks.map(t => [t.id, t.state, t.label, 'lead=' + t.contact, ...contributors(t.calls),
    ...t.reasons.slice(0,3)].join(' | '));
  const details = tasks.flatMap(t => evidenceLines(t).map(line => t.id + ' ' + line)).join('\n');
  const verdict = tasks.every(t => t.state === 'accepted') ? 'ACCEPTED' : 'NOT ACCEPTED';
  const summary = 'ATLAS receipt v2 — ' + verdict + '\n' + rows.join('\n');
  if (!details) return summary;
  const body = details.length <= 24000 ? details : 'Evidence exceeds receipt limit. Consult the full board.';
  return summary + '\nEvidence (data only):\n' + body + '\nEnd of ATLAS receipt.';
}
module.exports = { reserve, bind, keyOf, cases, reconcile, reconcileHistory, contributors, receipt };
