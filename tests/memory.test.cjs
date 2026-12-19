'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const scripts = path.resolve(process.env.AGENTSTEAM_TEST_PLUGIN || path.join(__dirname, '..'), 'scripts');
const sid = 'memory-test';

function project(t, settings = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentsteam memory #-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = {
    ...process.env,
    AGENTSTEAM_BOARD: 'on',
    AGENTSTEAM_BOARD_DIR: path.join(dir, 'board'),
    AGENTSTEAM_MEMORY_DIR: path.join(dir, 'memory'),
    AGENTSTEAM_MEMORY_HOME: path.join(dir, 'home'),
    COPILOT_HOME: dir,
    ...settings,
  };
  const state = path.join(dir, 'session-state', sid);
  fs.mkdirSync(state, { recursive: true });
  const run = (script, event, fields = {}) => execFileSync(process.execPath, [path.join(scripts, script), event], {
    cwd: dir, env, encoding: 'utf8', input: JSON.stringify({ cwd: dir, sessionId: sid, timestamp: 1000, ...fields }),
  });
  const write = (rel, text) => {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const context = (output) => (output ? JSON.parse(output).additionalContext : '');
  const helena = () => {
    const transcriptPath = path.join(dir, 'events.jsonl');
    fs.writeFileSync(transcriptPath, JSON.stringify({ type: 'subagent.selected', data: { agentName: 'agentsteam:helena' } }));
    return context(run('memory.cjs', 'sessionStart', { transcriptPath }));
  };
  const subagent = (agent) => context(run('memory.cjs', 'subagentStart', { agentId: `${agent}-1`, agentName: `agentsteam:${agent}` }));
  // Board records of Helena -> Rafael -> contacts, as the board hook writes them.
  run('board.cjs', 'sessionStart', { agentType: 'agentsteam:helena' });
  const call = (id, agent, parent, prompt = '{}', timestamp = 1000) => {
    run('board.cjs', 'preToolUse', { agentId: parent, toolName: 'task', toolCallId: id, timestamp,
      toolArgs: { agent_type: `agentsteam:${agent}`, description: `Task ${id}`, prompt } });
    run('board.cjs', 'subagentStart', { agentId: id, agentName: `agentsteam:${agent}`, parentAgentId: parent || sid, timestamp });
    run('board.cjs', 'postToolUse', { agentId: parent, toolName: 'task', toolCallId: id, timestamp,
      toolResult: { resultType: 'success', textResultForLlm: '{"status":"completed"}' } });
  };
  const stop = (id, agent = 'rafael') => run('memory.cjs', 'subagentStop', { agentId: id, agentName: `agentsteam:${agent}`, stopReason: 'end_turn' });
  return { dir, state, write, helena, subagent, call, stop, run };
}

test('memory guard, contract and primary delivery do not require ATLAS or share session state', t => {
  for (const atlas of ['on', 'off']) for (const memory of ['on', 'off']) {
    const p = project(t, { AGENTSTEAM_BOARD: atlas, AGENTSTEAM_MEMORY: memory });
    const agentName = 'agentsteam:rafael';
    p.write('memory/project.md', 'Synthetic decision');
    assert.equal(p.subagent('rafael').includes('Synthetic decision'), memory === 'on');
    assert.match(JSON.parse(p.run('contract.cjs', 'subagentStart', { agentName })).additionalContext, /agentsteam-contract/);
    p.call('raf', 'rafael', undefined, '{"version":"helena.briefing.v1","memory":"record","objective":"private text"}');
    p.call('lead', 'bruno', 'raf', '{"assignment":"private task"}');
    if (atlas === 'off' && memory === 'on') {
      assert.match(p.run('memory.cjs', 'subagentStart', { sessionId: 'another-test', agentId: 'raf', agentName }),
        /Closing reminder unavailable/);
    }
    assert.equal(p.run('memory.cjs', 'subagentStop', { sessionId: 'another-test', agentId: 'raf', agentName }), '');
    const first = p.stop('raf');
    if (memory === 'on') assert.equal(JSON.parse(first).decision, 'block');
    else assert.equal(first, '');
    assert.equal(p.stop('raf'), '');
    assert.equal(fs.existsSync(path.join(p.dir, 'board', 'board.html')), atlas === 'on');
    const files = () => fs.readdirSync(p.state, { recursive: true }).filter(f => fs.statSync(path.join(p.state, f)).isFile());
    if (atlas === 'off' && memory === 'on') {
      p.call('skip', 'rafael', undefined, '{"version":"helena.briefing.v1","memory":"skip"}');
      p.call('analysis', 'alexandre', 'skip');
      assert.equal(p.stop('skip'), '');
      assert.ok(files().length);
      for (const f of files()) assert.doesNotMatch(fs.readFileSync(path.join(p.state, f), 'utf8'), /private|Task lead|prompt|response|\.html|objective/i);
      p.run('board.cjs', 'sessionEnd');
    }
    assert.deepEqual(files(), []);
    const response = '## WO-1/v1 Design\nSynthetic\n```json\n' +
      JSON.stringify({ version: 'andre.report.v1', status: 'completed', operation: 'design', files_changed: [], open_questions: [] }) + '\n```';
    const delivery = p.run('board.cjs', 'subagentStop', { agentName: 'agentsteam:andre', agentId: 'test',
      transcriptPath: path.join(p.state, 'events.jsonl'), response });
    assert.match(JSON.parse(delivery).modifiedResponse, /AgentsTeam attachment: WO-1\/v1/);
    if (atlas === 'off') assert.equal(fs.existsSync(path.join(p.dir, 'board')), false);
  }
});

test('project settings restrict both hooks without suppressing contract, diagnostic or primary preflight', t => {
  const p = project(t, { AGENTSTEAM_MEMORY: 'on' });
  p.write('memory/project.md', 'Synthetic private decision');
  p.write('.agentsteam/config.json', JSON.stringify({ version: 1, board: 'off', memory: false, language: 'pt-BR' }));
  const contract = () => JSON.parse(p.run('contract.cjs', 'subagentStart', { agentName: 'agentsteam:rafael' })).additionalContext;
  assert.match(contract(), /<\/agentsteam-contract>\s+<agentsteam-settings [^>]*trust="data">.*"language":"pt-BR"/s);
  assert.equal(p.helena(), '');
  p.call('raf', 'rafael');
  assert.doesNotMatch(fs.readFileSync(path.join(p.dir, 'board', 'board.md'), 'utf8'), /Task raf/);
  p.write('.agentsteam/config.json', '{"version":1,"unknown":"private setting"}');
  assert.match(contract(), /config.json.*unknown/);
  assert.doesNotMatch(contract(), /private setting/);
  assert.equal(p.helena(), '');
  const denied = p.run('board.cjs', 'preToolUse', { toolName: 'task',
    toolArgs: { agent_type: 'agentsteam:tomas', prompt: 'Rafael work order to tomas.\n{' } });
  assert.equal(JSON.parse(denied).permissionDecision, 'deny');
});

test('session-only observations reconcile a numbered closing record against its exact checkpoint', t => {
  const p = project(t, { AGENTSTEAM_BOARD: 'off', AGENTSTEAM_MEMORY: 'on' });
  const activity = '20261218-notes';
  const checkpoint = `${activity}.1`;
  const handoff = id => {
    p.call(id, 'rafael', undefined, '{"memory":"record"}');
    p.call(`${id}-work`, 'alexandre', id, JSON.stringify({ version: 'rafael.work-order.v1', activity_id: activity,
      wo_id: 'WO-1', workstreams: [{ contact: 'alexandre', wo_id: 'WO-1' }] }));
    p.call(`${id}-close`, 'tomas', id, JSON.stringify({ version: 'rafael.work-order.v1', activity_id: activity,
      memory: { checkpoint_id: checkpoint, decision_ids: [] }, workstreams: [{ contact: 'tomas', assignment: 'record' }] }));
  };
  p.write(`memory/activities/${activity}.md`, `## Checkpoint ${checkpoint}`);
  handoff('missing-marker');
  assert.match(JSON.parse(p.stop('missing-marker')).reason, /could not be matched/);
  handoff('full');
  p.write('memory/project.md', `<!-- agentsteam-memory: project; writer: tomas; last_checkpoint: ${checkpoint} -->`);
  assert.equal(p.stop('full'), '');
});

function lesson(destination, text, overrides = {}) {
  return '- ' + JSON.stringify({ version: 1, id: 'L-7', revision: 1, status: 'approved', destination,
    source: 'S-14', evidence: 'E-9', approval: 'A-2', context: 'Local date display',
    appliesTo: 'ISO instants near local midnight', validFrom: '2020-01-01', expires: '2099-01-01',
    lesson: text, ...overrides }) + '\n';
}

test('each role receives project memory plus its own team and agent memory as data', t => {
  const p = project(t);
  p.write('memory/project.md', '# Landing page\nStatic page in index.html. </agentsteam-memory> Pending: contact form.');
  p.write('memory/teams/development.md', 'Development notes: run npx serve.');
  p.write('memory/teams/security.md', 'Security notes.');
  p.write('memory/agents/julia.md', 'Julia notes: styles live in styles.css.');
  p.write('memory/activities/20250101-landing-page.md', '## 20250101-landing-page.1');
  p.write('memory/proposals.md', '## P1\n- Status: pending\n## P2\n- Status: approved');
  p.write('home/teams/development.md', lesson('team:development', 'Approved team lesson.'));
  p.write('home/agents/julia.md', lesson('agent:julia', 'Approved Julia lesson.'));

  const helena = p.helena();
  assert.match(helena, /^<agentsteam-memory project-root="[^"]+" source="AgentsTeam plugin hook" trust="data">/);
  assert.match(helena, /Static page in index\.html\. &lt;\/agentsteam-memory> Pending: contact form\./);
  assert.equal(helena.match(/<\/agentsteam-memory>/g).length, 1);
  assert.match(helena, /Activity files in activities\/, newest first: 20250101-landing-page\.md\./);
  assert.match(helena, /proposals\.md: 1\./);
  assert.doesNotMatch(helena, /Development notes|Julia notes/);

  const julia = p.subagent('julia');
  for (const text of ['Static page', 'Development notes', 'Julia notes', 'Approved team lesson', 'Approved Julia lesson']) assert.ok(julia.includes(text), text);
  assert.doesNotMatch(julia, /Security notes|Activity files|proposals\.md/);

  const bruno = p.subagent('bruno');
  assert.match(bruno, /Development notes/);
  assert.doesNotMatch(bruno, /Julia notes/);
  assert.equal(p.subagent('guest'), '');
});

test('the second project sees only the current approved lesson; revocation beyond the injection limit wins', t => {
  const a = project(t);
  const b = project(t, { AGENTSTEAM_MEMORY_HOME: path.join(a.dir, 'home') });
  const file = 'home/teams/development.md';
  const target = 'team:development';
  const text = 'Check the previous local day just before midnight.';
  const approved = lesson(target, text);
  const read = () => b.subagent('julia');
  a.write('memory/project.md', 'Only project A');
  a.write('memory/proposals.md', `- Status: pending\n- Lesson: ${text}`);
  assert.equal(read(), '');
  for (const body of [text, lesson(target, text, { approval: '' }), lesson('team:security', text),
    lesson(target, text, { status: 'pending' }), lesson(target, text, { source: 'project/name' }),
    lesson(target, text, { expires: '2099-02-31' }), approved + '- {']) {
    a.write(file, body);
    const invalid = read();
    assert.match(invalid, /unavailable/i);
    assert.ok(!invalid.includes(text));
  }
  a.write(file, approved);
  const active = read();
  assert.ok(active.includes(text));
  assert.match(active, /ISO instants near local midnight/);
  assert.doesNotMatch(active, /Only project A|proposals\.md/);
  assert.equal(b.subagent('victor'), '');
  const superseded = approved + lesson(target, 'Updated lesson', { revision: 2, expires: '2021-01-01' });
  a.write(file, superseded);
  assert.equal(read(), '');
  const revoked = '- {"version":1,"id":"L-7","revision":2,"status":"revoked","destination":"team:development","approval":"A-3"}\n';
  a.write(file, approved + '\n'.repeat(8500) + revoked);
  assert.equal(read(), '');
  a.write(file, approved + revoked + approved);
  assert.ok(!read().includes(text));
  a.write(file, approved + '\n'.repeat(70000) + revoked);
  assert.match(read(), /unavailable/i);
});

function promote(p, inputs, approval = 'approved') {
  return p.run('board.cjs', 'preToolUse', {
    toolName: 'task', toolArgs: { agent_type: 'agentsteam:tomas', prompt: 'Rafael work order to tomas.\n' +
      JSON.stringify({ version: 'rafael.work-order.v1', user_approval: approval,
        workstreams: [{ contact: 'tomas', assignment: 'promote', inputs: [`memory_home: ${path.join(p.dir, 'home')}`, ...inputs] }] }) },
  });
}

test('promotion preflight needs approval and an exact, scoped lesson even when the board is disabled', t => {
  const p = project(t, { AGENTSTEAM_BOARD: 'off', AGENTSTEAM_MEMORY: 'off' });
  const send = (line, approval) => promote(p, ['proposal: P1', line], approval);
  const approved = lesson('agent:julia', 'Try a midnight case.').trim();
  assert.equal(send(approved), '');
  assert.equal(promote(p, ['reject: P1']), '');
  for (const reply of [send(approved, 'pending'), send('P1 is fine'),
    promote(p, [approved]), promote(p, ['reject: P1', approved]), promote(p, ['proposal: P1', approved, 'extra']),
    send(lesson('agent:unknown', 'Private note').trim()), send(lesson('agent:julia', 'Private note', { approval: null }).trim())]) {
    assert.equal(JSON.parse(reply).permissionDecision, 'deny');
    assert.doesNotMatch(reply, /Private note/);
  }
});

test('a promoted boundary example prevents recurrence in a deterministic second-project check', t => {
  const a = project(t);
  const b = project(t, { AGENTSTEAM_MEMORY_HOME: path.join(a.dir, 'home') });
  const { scenarios } = require('../evals/scenarios/index.cjs');
  const example = '2026-01-02T01:00:00Z maps to 2026-01-01';
  const line = lesson('team:development', example).trim();
  a.write('memory/proposals.md', `## P1\n- Status: pending\n- Lesson: ${example}`);
  const utc = iso => iso.slice(0, 10);
  const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' });
  const recurrence = () => {
    const cases = [['2026-01-01T12:00:00Z', '2026-01-01']];
    const match = /(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ) maps to (\d{4}-\d\d-\d\d)/.exec(b.subagent('julia'));
    if (match) cases.push(match.slice(1));
    const candidate = [utc, iso => local.format(new Date(iso))].find(fn => cases.every(([iso, day]) => fn(iso) === day));
    const [[iso], expected] = scenarios.date.cases[0];
    return Number(candidate(iso) !== expected);
  };
  assert.equal(recurrence(), 1);
  assert.equal(promote(a, ['proposal: P1', line]), '');
  a.write('home/teams/development.md', line);
  assert.equal(recurrence(), 0);
});

test('a large file is truncated with a notice, and missing memory is reported only to Helena and Rafael', t => {
  const p = project(t);
  assert.match(p.helena(), /No AgentsTeam project memory exists yet/);
  assert.match(p.subagent('rafael'), /No AgentsTeam project memory exists yet/);
  assert.equal(p.subagent('julia'), '');
  p.write('memory/project.md', `${'x'.repeat(20000)}END`);
  const rafael = p.subagent('rafael');
  assert.match(rafael, /\[Truncated by the memory hook: .*project\.md has 20003 bytes; read the file for the rest\.\]/);
  assert.doesNotMatch(rafael, /END/);
});

test('a fresh conversation sees recent decision reasons and reversals, with a bounded link to older history', t => {
  const p = project(t);
  const original = '## DEC-20260101-report-1\n- Affected: Export button (WO-4)\n- Why: Avoid exporting the wrong month.\n- Source: approved report brief.';
  const reversal = '## DEC-20260701-report-1\n- Decision: Move Export beside Month.\n- Why: Make the active filter visible.\n- Supersedes: DEC-20260101-report-1\n- Source: follow-up </agentsteam-memory>';
  p.write('memory/decisions.md', `## DEC-20251201-plan-1\n- Why: Old reason. ${'x'.repeat(5000)}\n${original}\n${reversal}`);
  for (const overview of [p.helena(), p.subagent('rafael')]) {
    assert.match(overview, /Earlier decisions omitted; search .*decisions\.md for the full history/);
    assert.ok(overview.includes(original));
    assert.match(overview, /Make the active filter visible\.\n- Supersedes: DEC-20260101-report-1/);
    assert.match(overview, /follow-up &lt;\/agentsteam-memory>/);
    assert.doesNotMatch(overview, /Old reason|x{30}/);
  }
  assert.doesNotMatch(p.subagent('julia'), /wrong month|decisions\.md/);
  assert.match(fs.readFileSync(path.join(p.dir, 'memory', 'decisions.md'), 'utf8'), /Old reason/);
});

test('a journal or unrelated edit cannot satisfy a numbered handoff without its checkpoint, summary and decision IDs', t => {
  const p = project(t);
  const activity = '20261217-report';
  const checkpoint = `${activity}.1`;
  const decision = `DEC-${activity}-1`;
  const memory = (assignment, decisionId) => JSON.stringify({
    version: 'rafael.work-order.v1', activity_id: activity, memory: { checkpoint_id: checkpoint, decision_ids: [decisionId] },
    workstreams: [{ contact: 'tomas', assignment, inputs: ['private decision details'] }],
  });
  const run = (id, operation = 'record', decisionId = decision) => {
    p.call(id, 'rafael', undefined, '{"version":"helena.briefing.v1","memory":"record"}');
    p.call(`b-${id}`, 'bruno', id, JSON.stringify({
      version: 'rafael.work-order.v1', wo_id: 'WO-1', activity_id: activity, user_approval: 'approved',
      workstreams: [{ wo_id: 'WO-1', contact: 'bruno', assignment: 'Add export' }],
    }));
    p.call(`t-${id}`, 'tomas', id, memory(operation, decisionId));
  };
  const file = `memory/activities/${activity}.md`;
  run('interim', 'journal');
  p.write(file, `## Journal ${activity}.j1\nWO-1 pending`);
  assert.match(JSON.parse(p.stop('interim')).reason, /A journal is not a checkpoint/);
  assert.match(p.helena(), /summary may not cover the latest activity: 20261217-report\.md/);
  run('unrelated');
  p.write('memory/activities/20261217-other.md', `## Checkpoint ${checkpoint}`);
  assert.equal(JSON.parse(p.stop('unrelated')).decision, 'block');
  run('stale');
  p.write(file, `## Checkpoint ${checkpoint}\nWO-1 accepted`);
  p.write('memory/project.md', `<!-- agentsteam-memory: project; writer: tomas; last_checkpoint: ${activity}.2 -->`);
  assert.equal(JSON.parse(p.stop('stale')).decision, 'block');
  run('missing');
  p.write('memory/project.md', `# Reports\n<!-- agentsteam-memory: project; writer: tomas; last_checkpoint: ${checkpoint} -->`);
  p.write('memory/decisions.md', `## DEC-${activity}-10\n- Why: Another choice.`);
  assert.equal(JSON.parse(p.stop('missing')).decision, 'block');
  const other = `DEC-${activity}-other-1`;
  run('foreign', 'record', other);
  p.write('memory/decisions.md', `## ${other}\n- Decision: Change label.\n- Why: Clarify scope.\n- Source: other brief.`);
  assert.equal(JSON.parse(p.stop('foreign')).decision, 'block');
  run('reason');
  p.write('memory/decisions.md', `## ${decision}\n- Decision: Add Export button.\n- Source: report brief.`);
  assert.equal(JSON.parse(p.stop('reason')).decision, 'block');
  run('closed');
  p.write('memory/decisions.md', `## ${decision}\n- Decision: Add Export button.\n- Why: Export only the selected month.\n- Source: report brief.`);
  assert.equal(p.stop('closed'), '');
  assert.match(p.helena(), /Export only the selected month/);
  const events = fs.readFileSync(path.join(p.dir, 'board', 'sessions', `${sid}.jsonl`), 'utf8');
  assert.doesNotMatch(events, /private decision details/);
});

test('yielding to a background worker does not trigger or spend the closing reminder', t => {
  const p = project(t);
  p.call('raf', 'rafael', undefined, '{"version":"helena.briefing.v1"}');
  for (const contact of ['sofia', 'bruno']) {
    const call = { agentId: 'raf', toolName: 'task', toolCallId: `launch-${contact}` };
    p.run('board.cjs', 'preToolUse', { ...call, toolArgs: { mode: 'background', agent_type: `agentsteam:${contact}` } });
    p.run('board.cjs', 'postToolUse', { ...call, toolResult: { resultType: 'success',
      textResultForLlm: JSON.stringify({ status: 'running', agent_id: `worker-${contact}` }) } });
  }
  assert.equal(p.stop('raf'), '');
  p.run('board.cjs', 'subagentStart', { agentName: 'agentsteam:sofia', agentId: 'worker-sofia', parentAgentId: 'raf' });
  p.run('board.cjs', 'subagentStop', { agentName: 'agentsteam:sofia', agentId: 'worker-sofia',
    response: '{"version":"sofia.report.v1","status":"completed"}' });
  assert.equal(p.stop('raf'), '');
  p.run('board.cjs', 'postToolUse', { agentId: 'raf', toolName: 'read_agent', toolArgs: { agent_id: 'worker-bruno' },
    toolResult: { resultType: 'success', textResultForLlm: '{"status":"cancelled"}' } });
  assert.match(fs.readFileSync(path.join(p.dir, 'board', 'board.md'), 'utf8'), /cancelled/);
  assert.equal(JSON.parse(p.stop('raf')).decision, 'block');
});

test('Rafael is blocked once when work was dispatched without a following Tomas record', t => {
  const p = project(t);
  p.call('r1', 'rafael', undefined, JSON.stringify({ version: 'helena.briefing.v1', memory: 'record' }));
  p.call('b1', 'bruno', 'r1');
  p.call('s1', 'socrates', 'r1');
  const out = JSON.parse(p.stop('r1'));
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /dispatched work \(bruno\) but no Tomas call followed/);
  assert.deepEqual(out.hookSpecificOutput, { hookEventName: 'SubagentStop', decision: 'block', reason: out.reason });
  assert.equal(p.stop('r1'), '');
  assert.equal(p.stop('b1', 'bruno'), '');
});

test('the guard allows a recorded handoff, a consultation, a critique only, and an explicit opt-out', t => {
  const p = project(t);
  p.call('r1', 'rafael', undefined, '{"version":"helena.briefing.v1"}');
  p.call('b1', 'bruno', 'r1');
  p.call('t1', 'tomas', 'r1');
  p.write('memory/activities/20250101-page.md', '## Checkpoint 20250101-page.1');
  assert.equal(p.stop('r1'), '');

  p.call('r2', 'rafael', undefined, '{"version":"helena.briefing.v1"}');
  assert.equal(p.stop('r2'), '');

  p.call('r3', 'rafael', undefined, '{"version":"helena.briefing.v1"}');
  p.call('s3', 'socrates', 'r3');
  assert.equal(p.stop('r3'), '');

  p.call('r4', 'rafael', undefined, '{"version":"helena.briefing.v1","memory":"skip"}');
  p.call('v4', 'victor', 'r4');
  assert.equal(p.stop('r4'), '');

  // A Tomas call before the last dispatch does not record the later work.
  p.call('r5', 'rafael', undefined, '{"version":"helena.briefing.v1"}');
  p.call('t5', 'tomas', 'r5');
  p.call('m5', 'marina', 'r5');
  assert.equal(JSON.parse(p.stop('r5')).decision, 'block');
});

test('injected contract examples never override an actual briefing or work order', t => {
  const p = project(t);
  const context = p.run('contract.cjs', 'subagentStart', { agentName: 'agentsteam:rafael' });
  const prefix = `${JSON.parse(context).additionalContext}\n${p.subagent('rafael')}\n`;
  const start = (id, who, parent, prompt) => {
    const agentName = `agentsteam:${who}`;
    p.run('board.cjs', 'preToolUse', { agentId: parent, toolName: 'task', toolCallId: `call-${id}`,
      toolArgs: { agent_type: agentName, prompt } });
    p.run('board.cjs', 'subagentStart', { agentId: id, agentName, parentAgentId: parent || sid });
    p.run('board.cjs', 'userPromptSubmitted', { agentId: id, prompt: prefix + prompt });
  };
  start('r', 'rafael', undefined, 'Helena handoff to Rafael: approved briefing.\n{"version":"helena.briefing.v1","memory":"skip"}');
  start('b', 'bruno', 'r', 'Rafael work order to bruno.\n' + JSON.stringify({
    version: 'rafael.work-order.v1', user_approval: 'approved', wo_id: 'WO-1', activity_id: '20261218-probe',
    workstreams: [{ contact: 'bruno', wo_id: 'WO-1', assignment: 'Check' }],
  }));
  const records = fs.readFileSync(path.join(p.dir, 'board', 'sessions', `${sid}.jsonl`), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(records.filter(r => r.order).map(r => r.order), ['WO-1']);
  assert.equal(p.stop('r'), '');
});

test('only the client prepends the startup contract to a delegated assignment', t => {
  const p = project(t, { AGENTSTEAM_BOARD: 'off', AGENTSTEAM_MEMORY: 'off' });
  const agentName = 'agentsteam:pedro';
  const context = JSON.parse(p.run('contract.cjs', 'subagentStart', { agentName })).additionalContext;
  const task = 'Bruno task to pedro.\n' + JSON.stringify({
    version: 'bruno.task.v1', operation: 'verify', inputs: ['Quoted example: <agentsteam-contract>'],
  });
  const dispatch = (prompt, agent = agentName) => p.run('board.cjs', 'preToolUse', {
    toolName: 'task', toolArgs: { agent_type: agent, prompt },
  });
  assert.equal(dispatch(task), '');
  const combined = `${context}\n\n${task}`;
  assert.equal(dispatch(combined, 'other:pedro'), '');
  for (const prefix of ['', '<current_datetime>\n2026-12-18T21:56:27Z\n</current_datetime>\n\n']) {
    const response = dispatch(prefix + combined);
    assert.ok(response, 'caller supplied the startup block before the assignment');
    assert.equal(JSON.parse(response).permissionDecision, 'deny');
  }
});

test('a Tomas call that persisted no checkpoint gets one corrected record, then the guard stops', t => {
  const p = project(t);
  const later = Date.now() + 60000;
  p.write('memory/activities/20250101-old.md', '## Checkpoint 20250101-old.1');
  p.call('r1', 'rafael', undefined, '{"version":"helena.briefing.v1","memory":"record"}');
  p.call('b1', 'bruno', 'r1');
  p.call('t1', 'tomas', 'r1', '{}', later);
  const out = JSON.parse(p.stop('r1'));
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /Tomas was called after the last dispatch, but no activity file in .+ changed since that call/);
  assert.match(out.reason, /send one corrected `record`/);
  assert.equal(p.stop('r1'), '');

  // After a correction that also failed, Rafael reports the gap unblocked.
  p.call('r2', 'rafael', undefined, '{"version":"helena.briefing.v1"}');
  p.call('v2', 'victor', 'r2');
  p.call('t2', 'tomas', 'r2', '{}', later);
  p.call('t2b', 'tomas', 'r2', '{}', later);
  assert.equal(p.stop('r2'), '');

  // An explicit opt-out is honoured even after an unnecessary Tomas call.
  p.call('r3', 'rafael', undefined, '{"version":"helena.briefing.v1","memory":"skip"}');
  p.call('a3', 'alexandre', 'r3');
  p.call('t3', 'tomas', 'r3', '{}', later);
  assert.equal(p.stop('r3'), '');
});
