'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { performance } = require('node:perf_hooks');
const { capture } = require('../scripts/events.cjs');
const board = require('../scripts/board.cjs');
const { vscodeAliases } = require('../scripts/roster.cjs');

function distribution(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = p => Number(sorted[Math.ceil(p * sorted.length) - 1].toFixed(2));
  return { p50: percentile(0.5), p95: percentile(0.95) };
}

function seed(dir, count) {
  const sessions = path.join(dir, 'sessions');
  fs.mkdirSync(sessions, { recursive: true });
  for (let n = 1; n <= count; n++) {
    const sid = `synthetic-${n}`;
    const history = Array.from({ length: 100 }, (_, i) => {
      const seq = (n - 1) * 100 + i + 1;
      const base = { ts: 1800000000000 + seq, sid, root: sid, seq };
      if (!i) return { ...base, ev: 'sessionStart', prompt: `Synthetic project ${n}`, atype: 'agentsteam:helena' };
      if (i === 99) return { ...base, ev: 'agentStop' };
      const slot = i % 14;
      const call = Math.floor(i / 14);
      if (slot === 1) return { ...base, ev: 'preToolUse', kind: 'task', tcid: `c${call}`, callee: 'agentsteam:rafael', desc: 'Review' };
      if (slot === 2) return { ...base, ev: 'subagentStart', name: 'agentsteam:rafael', aid: `a${seq}`, tcid: `c${call}` };
      if (slot === 3) return { ...base, ev: 'postToolUse', kind: 'task', tcid: `c${call}`, rep: { status: 'completed' } };
      return { ...base, ev: 'userPromptSubmitted', prompt: `Synthetic input ${seq}` };
    });
    fs.writeFileSync(path.join(sessions, `${sid}.jsonl`), history.map(r => JSON.stringify(r)).join('\n') + '\n');
  }
}

function produce(dir, producer, samples) {
  const durations = [];
  for (let i = 0; i < samples; i++) {
    const record = { sid: 'synthetic-1', ev: 'agentStop', ts: 1900000000000 + i, producer };
    const start = performance.now();
    capture(dir, record);
    durations.push(performance.now() - start);
  }
  return durations;
}

async function measure(count, samples) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-bench-'));
  try {
    seed(dir, count);
    const roster = board.loadRoster();
    const aliases = vscodeAliases(roster);
    const render = () => board.renderProject(dir, dir, board.readProjectIndex(dir), roster, aliases);
    render();
    const times = [];
    let rss = 0;
    for (let i = 0; i < samples; i++) {
      const start = performance.now();
      render();
      times.push(performance.now() - start);
      rss = Math.max(rss, process.memoryUsage.rss());
    }
    const snapshotBytes = fs.statSync(path.join(dir, 'board.snapshot.html')).size;
    const solo = produce(dir, 0, samples);
    const gate = new Int32Array(new SharedArrayBuffer(4));
    const workers = Array.from({ length: 5 }, (_, i) =>
      new Worker(__filename, { workerData: { dir, producer: i + 1, samples, gate } }));
    const parallel = await Promise.all(workers.map(w => new Promise((resolve, reject) => {
      w.once('message', resolve);
      w.once('error', reject);
      w.once('exit', code => { if (code) reject(Error(`Writer exited ${code}`)); });
    })));
    const start = performance.now();
    board.drain(dir, board.readProjectIndex(dir), roster, aliases);
    const drainMs = Math.round(performance.now() - start);
    const events = board.loadRecords(dir, 'synthetic-1').filter(r => r.eid);
    const unique = new Set(events.map(e => e.eid)).size;
    const lost = 6 * samples - unique;
    const duplicates = events.length - unique;
    if (lost || duplicates) process.exitCode = 1;
    return { conversations: count, eventsPerConversation: 100, samples, snapshotBytes,
      peakSampledRssMiB: Math.round(rss / 2 ** 20), publicationMs: distribution(times),
      captureMs: distribution(solo), fiveWritersMs: distribution(parallel.flat()), drainMs, lost, duplicates };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (!isMainThread) {
  const { dir, producer, samples, gate } = workerData;
  if (Atomics.add(gate, 0, 1) === 4) Atomics.notify(gate, 0);
  for (let ready = Atomics.load(gate, 0); ready < 5; ready = Atomics.load(gate, 0)) {
    if (Atomics.wait(gate, 0, ready, 10000) === 'timed-out') throw Error('Writer barrier timeout');
  }
  parentPort.postMessage(produce(dir, producer, samples));
} else if (require.main === module) {
  const samples = Number(process.argv[2] ?? 100);
  if (!Number.isSafeInteger(samples) || samples < 1) throw Error('Use a positive sample count');
  (async () => {
    for (const count of [1, 50, 200]) console.log(JSON.stringify(await measure(count, samples)));
  })();
}

module.exports = { seed, distribution };
