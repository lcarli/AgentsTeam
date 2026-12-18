'use strict';

const { localData, ProjectDataError, safeId } = require('./history.cjs');
const { activity, nanoCredits } = require('./metrics.cjs');

// Usage exports have no reliable session ID. Require a local, explicit binding
// to both a session and its latest reply, never a nearest-timestamp match.
function usageIndex(dir) {
  const entries = new Map();
  try {
    const data = localData(dir, 'usage.json', 256 * 1024);
    if (data === undefined) return entries;
    if (data?.version !== 1 || !Array.isArray(data.sessions)) throw new ProjectDataError();
    for (const row of data.sessions) {
      if (!row?.session || safeId(row.session) !== row.session || entries.has(row.session) ||
          row.source !== 'copilot-cli' || !Number.isSafeInteger(row.replyAt)) throw new ProjectDataError();
      entries.set(row.session, row);
    }
    return entries;
  } catch (err) {
    if (!(err instanceof SyntaxError || err instanceof ProjectDataError || err.syscall)) throw err;
    return null;
  }
}

function deliveries(dir, convs, evidence) {
  const usage = usageIndex(dir);
  const targets = new Map();
  for (const c of convs) for (const order of c.orders) {
    if (!order.coordinated) continue;
    for (const task of order.tasks) {
      targets.set(task.id, targets.has(task.id) ? null : { conv: c.n, taskKey: task.key });
    }
  }
  const items = (evidence?.items || []).map(i => i.taskKey ? i : { ...i, ...targets.get(i.wo) });
  const incomplete = new Set(items.filter(i => i.state !== 'verified').map(i => i.requirement));
  const summarize = (group, conv = null) => {
    const models = group.map(c => c.model);
    const tasks = group.flatMap(c => c.orders.filter(o => o.coordinated).flatMap(o => o.tasks));
    const decisions = new Map();
    for (const model of models) for (const card of model.cards) {
      if (card.callerName !== 'rafael' || card.callee !== 'tomas') continue;
      for (const d of card.wo?.humanDecisions || []) decisions.set(d.id, d.choice);
    }
    const amounts = group.map(({ sid, model }) => {
      const row = usage?.get(sid);
      return row && row.replyAt === model.replyAt && model.state !== 'running' &&
        model.turns.at(-1)?.[1] != null ? nanoCredits(row) : null;
    });
    const total = amounts.every(Number.isSafeInteger) ? amounts.reduce((a, b) => a + b, 0) : null;
    const checks = conv === null ? items : items.filter(i => i.conv === conv);
    const scope = [...new Set(checks.map(i => i.requirement))];
    return {
      conv, ...activity(models), decisions: [...decisions],
      credits: Number.isSafeInteger(total) ? total / 1e9 : null, invalidUsage: usage === null,
      orders: tasks.length, accepted: tasks.filter(t => t.state === 'accepted').length,
      reported: tasks.filter(t => t.reported).length, blocked: tasks.filter(t => t.state === 'blocked').length,
      coverage: evidence?.items ? {
        total: conv === null ? evidence.total : scope.length,
        verified: conv === null ? evidence.verified : scope.filter(id => !incomplete.has(id)).length,
        uncovered: conv === null ? evidence.uncovered : [],
        pending: checks.filter(i => i.state === 'pending').length,
        stale: checks.filter(i => i.state === 'stale').length,
        checks,
      } : null,
      error: evidence?.error,
    };
  };
  return [summarize(convs), ...(convs.length > 1 ? convs.map(c => summarize([c], c.n)) : [])];
}

module.exports = { deliveries };
