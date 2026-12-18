'use strict';

const fs = require('node:fs');
const path = require('node:path');
const board = require('../scripts/board.cjs');
const { vscodeAliases } = require('../scripts/roster.cjs');
const { observe, usage } = require('../scripts/metrics.cjs');
const { verify } = require('./scenarios/index.cjs');

function measure({ dir, client, revision, scenario, usageFile, elapsedMs, observations, sid, budgets, arm }) {
  if (!['cli', 'vscode', 'interactive-cli'].includes(client) || !/^[a-f0-9]{7,40}$/.test(revision)) throw Error('Supply client and commit');
  const source = path.join(dir, '.agentsteam', 'board');
  const index = board.readIndex(source);
  const roots = Object.keys(index.roots);
  if (!sid && roots.length > 1) throw Error('Select a single session');
  sid ??= roots[0];
  let trace = null;
  if (sid) {
    if (!Object.hasOwn(index.roots, sid)) throw Error('Unknown session');
    const roster = board.loadRoster();
    const project = board.projectModel(source, dir, index, roster, vscodeAliases(roster));
    const session = project.convs.find(c => c.sid === sid);
    if (!session?.model.startedAt) throw Error('Missing session observations');
    trace = observe(session.model, session.orders);
  }
  return { client, revision, scenario, arm, trace, elapsedMs: Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : null,
    usage: usageFile ? usage(JSON.parse(fs.readFileSync(usageFile, 'utf8')), budgets) : null,
    external: verify(scenario, dir, observations, arm) };
}

module.exports = { measure };

if (require.main === module) {
  const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  console.log(JSON.stringify(measure(input), null, 2));
}
