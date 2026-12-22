'use strict';

const assert = require('node:assert/strict');
const { execFile, execFileSync } = require('node:child_process');
const { promisify } = require('node:util');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const scripts = path.resolve(process.env.AGENTSTEAM_TEST_PLUGIN || path.join(__dirname, '..'), 'scripts');
const hook = path.join(scripts, 'board.cjs');

function session(t, agent = 'agentsteam:helena', entry = hook, nested = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentsteam test #-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const boardDir = nested ? path.join(dir,'.agentsteam','board') : dir;
  const sid = 'board-test';
  let timestamp = 1000;
  const read = file => fs.readFileSync(path.join(boardDir, file), 'utf8');
  const send = (event, fields = {}, board = 'on', expectDecision = false) => {
    const input = JSON.stringify({ cwd: dir, sessionId: sid, timestamp, ...fields });
    const env = { ...process.env, AGENTSTEAM_BOARD: board, AGENTSTEAM_BOARD_DIR: boardDir, COPILOT_HOME: dir };
    const output = execFileSync(process.execPath, [entry, event], { cwd: dir, input, env, encoding: 'utf8' });
    if (!expectDecision && !['sessionStart', 'userPromptSubmitted', 'subagentStop'].includes(event) &&
        !fields.toolResult?.textResultForLlm?.startsWith('Output too large')) assert.equal(output, '');
    return output;
  };
  const initial = send('sessionStart', { agentType: agent, initialPrompt: 'Search <customers> & {{board}}' });
  function start(id, agent, parent, prompt) {
    const agentName = `agentsteam:${agent}`;
    send('preToolUse', { agentId: parent, toolName: 'task', toolCallId: id,
      toolArgs: { agent_type: agentName, description: `Task ${id}`, prompt } });
    send('subagentStart', { agentId: id, agentName, parentAgentId: parent || sid });
  }
  function finish(id, parent, report) {
    return send('postToolUse', { agentId: parent, toolName: 'task', toolCallId: id,
      toolResult: { resultType: 'success', textResultForLlm: typeof report === 'string' ? report : JSON.stringify(report) } });
  }
  function stop(id, agent, response, board) {
    const transcriptPath = path.join(dir, 'session-state', sid, 'events.jsonl');
    fs.mkdirSync(path.dirname(transcriptPath), { recursive: true });
    const output = send('subagentStop', { sessionId: `local-${id}`, agentId: id, agentName: `agentsteam:${agent}`,
      stopReason: 'end_turn', transcriptPath, response }, board);
    return output ? JSON.parse(output).modifiedResponse : response;
  }
  return { start, finish, stop, send, initial, dir, read, advance: ms => { timestamp += ms; },
    html: () => read('board.snapshot.html'), md: () => read('board.md'),
    records: () => read(path.join('sessions', `${sid}.jsonl`)) };
}

test('only Helena receives the encoded file URL for the rendered board', t => {
  const s = session(t);
  const url = pathToFileURL(path.join(s.dir, 'board.html'));
  const expected = { additionalContext: `AgentsTeam board URL: ${url.href}` };
  assert.deepEqual(JSON.parse(s.initial), expected);
  assert.match(fs.readFileSync(url, 'utf8'), /AgentsTeam board/);
  const transcriptPath = path.join(s.dir, 'events.jsonl');
  fs.writeFileSync(transcriptPath, JSON.stringify({ type: 'subagent.selected', data: { agentName: 'agentsteam:helena' } }));
  assert.deepEqual(JSON.parse(s.send('userPromptSubmitted', { transcriptPath, agentType: 'main' })), expected);
  assert.equal(s.send('userPromptSubmitted', { agentId: 'child', transcriptPath }), '');
  assert.equal(s.send('userPromptSubmitted', { transcriptPath }, 'off'), '');
  assert.equal(session(t, 'agentsteam:rafael').initial, '');
});

test('hook updates publish the latest snapshot without rewriting the open board', t => {
  const s = session(t);
  const file = path.join(s.dir, 'board.html');
  const live = s.read('board.html');
  const revision = () => {
    const id = s.html().match(/data-revision="([^"]+)"/)?.[1];
    assert.ok(id && s.read('board.version.html').includes(id), 'signal identifies the published snapshot');
    return id;
  };
  const first = revision();
  fs.utimesSync(file, 1, 1);
  s.start('totals', 'sofia');
  assert.notEqual(revision(), first);
  assert.match(s.html(), /Task totals/);
  assert.doesNotMatch(s.read('board.version.html'), /Task totals|customers/);
  s.finish('totals', undefined, { status: 'completed' });
  assert.match(s.html(), /class="card done"/);
  assert.equal(fs.statSync(file).mtimeMs, 1000);
  assert.ok(s.read('board.html') === live);
});

test('three producers survive a five-second render lock and replay after an interrupted acknowledgement', async t => {
  const s = session(t);
  const lock = path.join(s.dir, '.lock');
  const pending = path.join(s.dir, 'pending');
  const sid = 'board-test';
  const agentName = 'agentsteam:bruno';
  s.start('r', 'rafael');
  fs.writeFileSync(lock, '', { flag: 'wx' });
  const events = [
    ['preToolUse', { agentId: 'r', toolName: 'task', toolCallId: 'w',
      toolArgs: { agent_type: agentName, prompt: assignment(delivery('WO-1', 'bruno', 'Report')) } }],
    ['subagentStart', { agentName, agentId: 'b', parentAgentId: 'r', toolCallId: 'w' }],
    ['postToolUse', { agentId: 'r', toolName: 'task', toolCallId: 'w',
      toolResult: { resultType: 'success', textResultForLlm: '{"status":"completed"}' } }],
  ];
  const send = async ([event, data], index) => {
    const command = promisify(execFile)(process.execPath, [hook, event], {
      cwd: s.dir, env: { ...process.env, AGENTSTEAM_BOARD: 'on', AGENTSTEAM_BOARD_DIR: s.dir, COPILOT_HOME: s.dir },
    });
    command.child.stdin.end(JSON.stringify({ cwd: s.dir, sessionId: sid, timestamp: 2000 + index, ...data }));
    await command;
  };
  await Promise.all([new Promise(resolve => setTimeout(resolve, 5000)), ...events.map(send)]);
  fs.unlinkSync(lock);
  const files = fs.readdirSync(pending);
  assert.equal(files.length, 3);
  const saved = path.join(pending, files[0]);
  const bytes = fs.readFileSync(saved);
  s.send('render');
  fs.writeFileSync(saved, bytes);
  s.send('render');
  s.send('render');
  assert.deepEqual(fs.readdirSync(pending), []);
  const records = s.records().trim().split('\n').map(JSON.parse);
  assert.deepEqual(records.slice(-3).map(r => r.ev), events.map(([ev]) => ev));
  assert.equal(new Set(records.map(r => r.eid)).size, records.length);
  assert.equal(new Set(records.map(r => r.seq)).size, records.length);
  assert.match(s.md(), /WO-1/);
  assert.equal(records.filter(r => r.tcid === 'w').length, 3);
});

test('a queue write failure leaves a local diagnostic, not the prompt or an invalid hook response', t => {
  const s = session(t);
  const pending = path.join(s.dir, 'pending');
  fs.rmdirSync(pending);
  fs.writeFileSync(pending, 'blocked');
  assert.equal(s.send('userPromptSubmitted', { prompt: 'synthetic private value' }), '');
  const error = JSON.parse(s.read('capture-error.json'));
  assert.deepEqual(Object.keys(error), ['at', 'code']);
  assert.match(error.code, /^E[A-Z]+$/);
  assert.doesNotMatch(s.records(), /synthetic private/);
});

test('render upgrades an old auto-reloading board and rebuilds its live files from the records', t => {
  const s = session(t);
  const live = s.read('board.html');
  fs.writeFileSync(path.join(s.dir, 'board.html'), '<script>location.reload()</script>');
  fs.unlinkSync(path.join(s.dir, 'board.snapshot.html'));
  fs.unlinkSync(path.join(s.dir, 'board.version.html'));
  s.send('render');
  assert.ok(s.read('board.html') === live);
  assert.doesNotMatch(live, /location\.reload\(/);
  assert.match(s.html(), /Search &lt;customers&gt; &amp; \{\{board\}\}/);
  assert.ok(s.read('board.version.html').includes(s.html().match(/data-revision="([^"]+)"/)[1]));
});

test('cards and details share a single offline portrait per agent and keep initials for other agents', t => {
  const s = session(t);
  s.start('first', 'marcelo-nunes');
  s.finish('first', undefined, { status: 'completed' });
  s.start('second', 'marcelo-nunes');
  s.start('other', 'guest');
  const html = s.html();
  const portrait = fs.readFileSync(path.join(__dirname, '..', 'avatars', 'marcelo-nunes.png'), 'base64');
  assert.ok(html.includes(`data:image/png;base64,${portrait}`));
  assert.equal(html.match(/data:image\/png;base64,/g).length, 1);
  assert.match(html.match(/<div id="chain">[^]*?<\/div>/)[0], /data-agent="marcelo-nunes"/);
  assert.match(html.match(/<button class="card working"[^]*?<\/button>/)[0], /data-agent="marcelo-nunes"/);
  assert.match(html.match(/<template id="call-[^]*?<\/template>/)[0], /data-agent="marcelo-nunes"/);
  assert.match(html, /data-agent="guest" aria-hidden="true">G<\/span>/);
  assert.doesNotMatch(html, /data-agent="guest"\]::after/);
  assert.doesNotMatch(s.records(), /data:image/);
});

test('the board embeds the brand logo and browser icon without external references', t => {
  const s = session(t);
  const html = s.html();
  const icon = fs.readFileSync(path.join(__dirname, '..', 'brand', 'favicon.ico'), 'base64');
  assert.ok(html.includes(`<link rel="icon" href="data:image/x-icon;base64,${icon}">`));
  assert.match(html.match(/<div class="brand row">[^]*?<\/div>/)[0], /<svg class="logo" role="img" aria-label="AgentsTeam"/);
  assert.doesNotMatch(html, /(?:src|href)=["']?(?:https?|file):/i);
  assert.doesNotMatch(s.records(), /data:image|<svg class="logo"/);
});

test('the standalone board embeds the correct font for each brand weight with its license', t => {
  const s = session(t);
  s.send('render');
  const html = s.html();
  const dir = path.join(__dirname, '..', 'brand', 'fonts');
  const faces = html.match(/@font-face\s*\{[^}]+\}/g) || [];
  assert.equal(faces.length, 3);
  for (const [family, weight] of [['Montserrat', 700], ['Inter', 400], ['Inter', 700]]) {
    const file = `${family.toLowerCase()}-latin-${weight}-normal.woff2`;
    const font = fs.readFileSync(path.join(dir, file), 'base64');
    const face = faces.find(css => css.includes(`font-family: ${family};`) && css.includes(`font-weight: ${weight};`));
    assert.ok(face?.includes(`data:font/woff2;base64,${font}`), file);
  }
  assert.ok(html.includes(fs.readFileSync(path.join(dir, 'OFL.txt'), 'utf8').trim()));
  assert.doesNotMatch(html, /@import|url\(\s*["']?(?:https?|file):/i);
  assert.doesNotMatch(s.records() + s.md(), /data:font|@font-face/);
});

test('only working leaves animate, including parallel calls with identical timestamps', t => {
  const s = session(t);
  s.start('lead', 'bruno');
  s.start('ui', 'julia', 'lead');
  s.start('api', 'gabriel', 'lead');
  const html = s.html();
  const cards = html.match(/<button class="card [^]*?<\/button>/g);
  assert.equal(cards.length, 3);
  assert.match(cards[0], /working-border[^]*Task ui/);
  assert.match(cards[1], /working-border[^]*Task api/);
  assert.match(cards[2], /Waiting on Julia &amp; Gabriel/);
  assert.doesNotMatch(cards[2], /working-border/);
  assert.match(html, /Search &lt;customers&gt; &amp; \{\{board\}\}/);
  assert.match(s.md(), /waiting on a delegate/);
  s.send('preToolUse', { agentId: 'ui', toolName: 'ask_user', toolArgs: { message: 'Pick <one>' } });
  assert.match(s.html(), /Pick &lt;one&gt;/);
  assert.equal(s.html().match(/class="card working"/g).length, 1);
  s.send('sessionEnd');
  assert.doesNotMatch(s.html(), /class="working-border"|class="question"/);
  assert.match(s.html(), /Interrupted/);
  assert.match(s.html(), /Session ended before the call returned/);
});

test('the live order shows the brief, matching workstream and specialist checks, not raw inputs', t => {
  const s = session(t);
  s.start('root', 'rafael', undefined, JSON.stringify({
    version: 'helena.briefing.v1', objective: 'Build a page.', acceptance_criteria: ['One page only.'],
  }));
  s.start('lead', 'bruno', 'root', 'Rafael work order to bruno.\n```json\n' + JSON.stringify({
    version: 'rafael.work-order.v1', objective: 'Prepare the release.', acceptance_criteria: ['Runs offline.'],
    constraints: ['Unrelated prompt text.'],
    workstreams: [
      { contact: 'socrates', assignment: 'Unrelated workstream.' },
      { contact: 'bruno', assignment: 'Build the <header> & menu.', inputs: ['Private context.'],
        deliverables: ['One HTML file.'], acceptance_criteria: ['Keyboard access.', 'Runs offline.'],
        verification: ['Check each link.', { log: 'Private log.' }] },
    ],
  }) + '\n```');
  s.start('check', 'pedro', 'lead', 'Bruno task to pedro.\n' + JSON.stringify({
    version: 'bruno.task.v1', operation: 'verify', objective: 'Inspect the page.',
    acceptance_criteria: ['No overflow.'], expected_evidence: ['Record the viewport.'], prior_results: ['Private results.'],
  }));
  const html = s.html();
  const calls = html.match(/<template id="call-[^]*?<\/template>/g);
  assert.match(calls[0], /One page only\./);
  assert.match(calls[1], /Build the &lt;header&gt; &amp; menu\./);
  assert.equal(calls[1].match(/Runs offline\./g).length, 1);
  assert.match(calls[2], /Inspect the page\.[^]*No overflow\.[^]*Record the viewport\./);
  assert.doesNotMatch(html.match(/<div id="board"[^]*?<div id="flow"/)[0], /Check each link|Record the viewport/);
  for (const output of [html, s.md()]) {
    for (const text of ['One HTML file.', 'Keyboard access.', 'Check each link.', 'Record the viewport.']) {
      assert.ok(output.includes(text), text);
    }
  }
  assert.doesNotMatch(s.records(), /Unrelated|Private|Rafael work order to/);
});

test('critique details survive duplicate and partial returns; resolutions belong to the reporting round', t => {
  const s = session(t);
  s.start('first', 'socrates');
  const finding = { id: 'R1-F1', severity: 'major', location: 'Title | heading', claim: 'Missing language.',
    evidence: 'Read <h1>Bonjour</h1>.', suggested_change: 'Use <span lang="fr">.', extra: 'Private note.' };
  const report = { version: 'socrates.report.v1', status: 'completed', assessment: 'blocking_findings', round: 1,
    findings: [finding, { id: 'R1-F2', severity: 'minor', claim: 'Joined words.' }], evidence: ['Private log.'] };
  s.send('subagentStop', { agentId: 'first', agentName: 'agentsteam:socrates',
    response: '```json\n' + JSON.stringify(report) + '\n```' });
  s.finish('first', undefined, { version: report.version, status: 'completed', findings: [{ id: finding.id, severity: 'major' }] });
  s.start('second', 'socrates');
  s.send('subagentStop', { agentId: 'second', agentName: 'agentsteam:socrates', response: JSON.stringify({
    version: report.version, status: 'completed', assessment: 'no_blocking_findings', round: 2,
    findings: [], prior_findings: [
      { id: 'R1-F1', status: 'resolved', evidence: 'French span added.' },
      { id: 'R1-F2', status: 'not_verifiable', evidence: 'List unavailable.' },
    ],
  }) });
  s.finish('second', undefined, { status: 'completed' });
  s.send('render');
  const html = s.html();
  assert.equal(html.match(/class="card done"/g).length, 2);
  const [first, second] = html.match(/<template id="call-[^]*?<\/template>/g);
  assert.match(first, /completed · blocking_findings · 2 findings · critique round 1\/3/);
  assert.match(first, /R1-F1 · major[^]*Missing language\.[^]*Use &lt;span lang=&quot;fr&quot;&gt;\./);
  assert.match(first, /Title \| heading[^]*Read &lt;h1&gt;Bonjour&lt;\/h1&gt;\./);
  assert.doesNotMatch(first, /resolved|not_verifiable/);
  assert.match(second, /completed · no_blocking_findings · 0 findings · critique round 2\/3/);
  assert.match(second, /R1-F1 · resolved[^]*French span added\.[^]*R1-F2 · not_verifiable[^]*List unavailable\./);
  assert.doesNotMatch(second, /Joined words/);
  assert.match(s.md(), /Title &#124; heading/);
  for (const output of [html, s.md()]) {
    assert.equal(output.match(/Missing language\./g).length, 1);
    assert.match(output, /R1-F2 · minor[^]*Joined words\./);
    assert.match(output, /R1-F1 · resolved[^]*French span added\./);
  }
  assert.doesNotMatch(s.records(), /Private/);
});

test('detail limits preserve counts and do not expose findings from other successful reports', t => {
  const s = session(t);
  s.start('review', 'eduardo');
  s.finish('review', undefined, { version: 'eduardo.report.v1', status: 'completed',
    findings: [{ id: 'F1', claim: 'Unrelated review.' }] });
  s.start('critic', 'socrates', undefined, JSON.stringify({
    version: 'rafael.work-order.v1', workstreams: [
      { contact: 'bruno', inputs: ['round: 1'] },
      { contact: 'socrates', inputs: ['round: 2'], assignment: 'A'.repeat(1000) + 'Private tail.' },
    ],
  }));
  s.finish('critic', undefined, { version: 'socrates.report.v1', status: 'completed',
    findings: Array.from({ length: 17 }, (_, i) => ({ id: `R2-F${i + 1}`, claim: `Issue ${i + 1}.` })) });
  for (const output of [s.html(), s.md()]) {
    assert.ok(output.includes('A'.repeat(999) + '…'));
    assert.match(output, /17 findings · critique round 2\/3/);
    assert.match(output, /Issue 16\.[^]*Details recorded: 16 of 17\./);
  }
  assert.doesNotMatch(s.records(), /Unrelated review|Private tail|Issue 17\./);
});

test('rebuilding a legacy critique shows its count without inventing findings or resolutions', t => {
  const s = session(t);
  s.start('old', 'socrates', undefined, 'Unstructured private prompt.');
  fs.appendFileSync(path.join(s.dir, 'sessions', 'board-test.jsonl'), JSON.stringify({
    ev: 'postToolUse', ts: 2000, seq: 4, tcid: 'old', kind: 'task', rtype: 'success',
    rep: { v: 'socrates.report.v1', status: 'completed', assessment: 'blocking_findings', round: 1, findings: 3 },
  }) + '\n');
  s.send('render');
  assert.doesNotMatch(s.records(), /Unstructured private prompt/);
  for (const output of [s.html(), s.md()]) {
    assert.match(output, /No order details were recorded/);
    assert.match(output, /3 findings · critique round 1\/3/);
    assert.match(output, /Details recorded: 0 of 3\./);
    assert.doesNotMatch(output, /R1-F1|resolved/);
  }
});

test('blocking questions survive both return events and render as text in every board view', t => {
  const s = session(t);
  s.start('lead', 'bruno');
  const report = { status: 'blocked', open_questions: [
    { blocking: true, question: 'Use <main> or A | B?' },
    { blocking: false, question: 'Optional detail?' },
    { blocking: true, question: 'Who approves the change?' },
  ] };
  s.send('subagentStop', { agentId: 'lead', agentName: 'agentsteam:bruno',
    response: '```json\n' + JSON.stringify(report) + '\n```' });
  s.finish('lead', undefined, { status: 'blocked' });
  s.send('render');
  const html = s.html();
  for (const section of [html.match(/<button class="card blocked"[^]*?<\/button>/)[0],
    html.match(/<button class="event"[^]*?<\/ol>/)[0], html.match(/<div class="outcome">[^]*?<\/div>/)[0]]) {
    assert.match(section, /Use &lt;main&gt; or A \| B\?[^]*Who approves the change\?/);
  }
  assert.match(html, /2 blocking questions/);
  assert.doesNotMatch(s.records(), /Optional detail/);
  assert.match(s.md(), /Use &lt;main&gt; or A &#124; B\?<br>Who approves the change\?/);
});

test('denials, failed verification and tool errors explain the outcome without exposing unrelated fields', t => {
  const s = session(t);
  s.start('order', 'rafael');
  s.finish('order', undefined, { status: 'blocked_contacts_unavailable', blocked_reason: 'Team unavailable.' });
  s.start('refusal', 'bruno');
  s.finish('refusal', undefined, { status: 'rejected', findings: ['No approval for this scope.'], evidence: ['Unrelated log'] });
  s.start('review', 'pedro');
  s.finish('review', undefined, { status: 'completed', verdict: 'fail', findings: ['Missing title.'] });
  s.start('verification', 'bruno');
  s.finish('verification', undefined, { status: 'verification_failed', verification: [
    { verdict: 'pass', summary: 'Unrelated check' }, { verdict: 'fail', summary: 'Layout check failed.' },
  ] });
  s.start('denied', 'julia');
  s.send('postToolUse', { toolName: 'task', toolCallId: 'denied',
    toolResult: { resultType: 'denied', textResultForLlm: '{"message":"Write permission denied."}' } });
  s.start('rejected', 'sofia');
  s.send('subagentStop', { agentName: 'agentsteam:sofia', agentId: 'rejected',
    response: 'Blocker: Invalid request.\n```json\n{"status":"rejected"}\n```' });
  s.finish('rejected', undefined, { status: 'rejected' });
  s.send('render');
  assert.doesNotMatch(s.records(), /Unrelated log|Unrelated check/);
  for (const output of [s.html(), s.md()]) {
    for (const reason of ['Team unavailable.', 'No approval for this scope.', 'Missing title.',
      'Layout check failed.', 'Write permission denied.', 'Invalid request.']) assert.ok(output.includes(reason), reason);
  }
});

test('workflow retains the original failure and links a later call through a new lead invocation', t => {
  const s = session(t);
  s.start('r', 'rafael');
  s.start('b1', 'bruno', 'r');
  s.start('p1', 'pedro', 'b1');
  s.send('postToolUseFailure', { agentId: 'b1', toolName: 'task', toolCallId: 'p1', error: 'Missing <revision>' });
  s.finish('b1', 'r', { status: 'blocked', open_questions: [{ blocking: true }] });
  s.start('b2', 'bruno', 'r');
  s.start('p2', 'pedro', 'b2');
  s.finish('p2', 'b2', { status: 'completed', verdict: 'pass' });
  s.send('render');
  const html = s.html();
  assert.match(html, /Missing &lt;revision&gt;/);
  assert.match(html, /1 blocking question/);
  assert.match(html, /No reason was recorded for this call/);
  assert.match(html, /Later call · Pedro/);
  assert.match(html, /Earlier call · Pedro/);
  assert.match(html, /class="card passed"/);
  const ids = [...html.matchAll(/id="(event-[^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of html.matchAll(/data-open="([^"]+)"/g)) assert.ok(ids.includes(id), id);
  s.finish('b2', 'r', { status: 'blocked' });
  s.send('userPromptSubmitted', { prompt: 'Different task' });
  s.start('b3', 'bruno', 'r');
  assert.equal(s.html().match(/Later call · Bruno after/g).length, 1);
});

function taskLanes(html) {
  const lanes = {};
  for (const [, lane, body] of html.matchAll(/<section class="tlane (\w+)">([^]*?)<\/section>/g)) {
    for (const [, id] of body.matchAll(/<strong class="tid">([^<]+)<\/strong>/g)) lanes[id] = lane;
  }
  return lanes;
}

function taskCard(html, id) {
  return html.match(new RegExp(`<button class="tcard [^"]+" data-task="[^"]+">\\s*<span class="row"><strong class="tid">${id}</strong>[^]*?</button>`))[0];
}

function taskTargets(html) {
  return [...html.matchAll(/<button\b[^>]*\sdata-task="([^"]+)"/g)].map(m => m[1]);
}

function taskOrder(plan) {
  return (task, operation, extra = {}) => JSON.stringify({ version: 'bruno.task.v1', operation, task_id: task, task_plan: plan, ...extra });
}

function delivery(id, contact, title, deps = []) {
  return {
    wo_id: id, contact, assignment: title, inputs: [], deliverables: [`Output: ${title}`],
    acceptance_criteria: [`Criterion: ${title}`], definition_of_done: [`Done: ${title}`],
    verification: [`Verify: ${title}`], writes: [], depends_on: deps,
  };
}

function assignment(selected, plan = [selected], note = null, inputs = ['private working data']) {
  return `Rafael work order to ${selected.contact}.\n` + JSON.stringify({
    version: 'rafael.work-order.v1', user_approval: 'approved', activity_id: '20261217-report',
    wo_id: selected.wo_id, dispatch_note: note,
    workstreams: plan.map(w => w === selected ? { ...w, inputs } : w),
  });
}

function specialistPlan(wo, owner, checks = []) {
  return [{ task_id: wo.wo_id, title: wo.assignment, owner, checks, depends_on: [] }];
}

function result(wo, plan, status = 'passed') {
  return {
    version: `${wo.contact}.report.v1`, status: 'completed',
    wo_result: {
      wo_id: wo.wo_id, task_plan: plan,
      acceptance: [{ status, evidence: `Observed <${wo.wo_id}>` }],
      done: [{ status, evidence: `Check for ${wo.wo_id}` }],
    },
  };
}

function design(version = 1) {
  const report = { version: 'andre.report.v1', status: 'completed', operation: 'design', files_changed: [],
    files_read: [], findings: ['Static design'], evidence: ['Source A'], open_questions: [], verdict: null };
  const body = `## WO-2/v${version} · Seleção\r\n` + ('Synthetic design details'.padEnd(82, '.') + '\r\n').repeat(440);
  const end = 'Private payload end\r\n```json\r\n' + JSON.stringify(report) + '\r\n```';
  return body + 'a'.repeat(37399 - Buffer.byteLength(body + end)) + end;
}

function review(file, verdict = 'pass') {
  return JSON.stringify({ version: 'vanessa.report.v1', status: 'completed', operation: 'review',
    files_changed: [], files_read: [file], evidence: ['Full design reviewed'], verdict });
}

test('a versioned design travels intact with a compact report and a session-scoped checksum even without ATLAS', t => {
  const s = session(t);
  const original = design();
  const sha = createHash('sha256').update(original).digest('hex');
  const before = s.records();
  const response = s.stop('a', 'andre', original, 'off');
  assert.ok(Buffer.byteLength(response) < 2048 && response.includes(sha));
  assert.match(response, /WO-2\/v1 by andre, 37399 UTF-8 bytes/);
  assert.deepEqual(JSON.parse(response.split('```json')[1].split('```')[0]), JSON.parse(original.split('```json')[1].split('```')[0]));
  const file = response.split('\n').find(line => path.isAbsolute(line));
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.equal(s.stop('a', 'andre', original, 'off'), response);
  assert.match(s.stop('v', 'vanessa', review(file), 'off'), /checked file integrity/);
  const other = session(t);
  other.stop('a', 'andre', original, 'off');
  assert.match(other.stop('v', 'vanessa', review(file), 'off'), /"status":"blocked"/);
  const changed = original.replace('payload', 'changed');
  fs.writeFileSync(file, changed);
  assert.match(s.stop('v', 'vanessa', review(file), 'off'), /"status":"blocked"/);
  assert.match(s.stop('a', 'andre', original, 'off'), /"status":"blocked"/);
  assert.equal(fs.readFileSync(file, 'utf8'), changed);
  assert.equal(s.records(), before);
  const plain = original.slice(original.indexOf('\n') + 1);
  assert.equal(s.stop('a', 'andre', plain, 'off'), plain);
  assert.equal(s.stop('a', 'andre', original + '\nIncomplete report', 'off'), original + '\nIncomplete report');
  assert.equal(s.stop('other', 'vanessa', original, 'off'), original);
  assert.equal(s.send('subagentStop', { agentName: 'other:andre', response: original }, 'off'), '');
});

test('an oversized report remains in the file instead of returning a partial success', t => {
  const s = session(t);
  const original = design().replace('Source A', 'Example: ```json. ' + 'Long finding. '.repeat(1200));
  const reply = s.stop('a', 'andre', original);
  assert.match(reply, /Full report in the attachment only/);
  assert.doesNotMatch(reply, /Long finding|completed/);
  assert.equal(fs.readFileSync(reply.split('\n').find(line => path.isAbsolute(line)), 'utf8'), original);
});

test('preflight rejects incomplete team assignments before dispatch, not consultations or other agents', t => {
  const s = session(t);
  fs.mkdirSync(path.join(s.dir, 'session-state', 'board-test'), { recursive: true });
  const preflight = (agent, prompt, board = 'on') => s.send('preToolUse', {
    toolName: 'task', toolCallId: 'record', toolArgs: { agent_type: agent, prompt },
  }, board, true);
  const prefix = 'Rafael work order to tomas.\n';
  const record = { version: 'rafael.work-order.v1', user_approval: 'approved', activity_id: '20261217-report',
    memory: { checkpoint_id: '20261217-report.1', decision_ids: ['DEC-20261217-report-1'] },
    workstreams: [{ contact: 'tomas', assignment: 'record', inputs: ['private facts', 'Quoted example: ```json {"a":1} ```'] }] };
  const before = s.records();
  for (const [agent, prompt] of [
    ['tomas', prefix + JSON.stringify(record).slice(0, -5) + ','],
    ['tomas', prefix + JSON.stringify({ ...record, memory: { checkpoint_id: 'different.1', decision_ids: [] } })],
    ['tomas', prefix + JSON.stringify({ ...record, workstreams: [] })],
    ['tomas', prefix + JSON.stringify({ ...record, wo_id: 'WO-7' })],
    ['bruno', prefix + JSON.stringify(record)],
    ['bruno', 'Rafael work order to bruno.\n{"version":"rafael.work-order.v1","workstreams":[{"contact":"bruno","wo_id":"WO-1"}]}'],
    ['pedro', 'Bruno task to pedro.\n```json\n{"version":"bruno.task.v1","inputs":["private facts",'],
  ]) {
    const denial = JSON.parse(preflight(`agentsteam:${agent}`, prompt));
    assert.equal(denial.permissionDecision, 'deny');
    assert.match(denial.permissionDecisionReason, /AgentsTeam/);
    assert.doesNotMatch(denial.permissionDecisionReason, /private facts/);
  }
  assert.equal(JSON.parse(preflight('agentsteam:tomas', prefix + '{', 'off')).permissionDecision, 'deny');
  const malformed = 'Bruno task to pedro.\n{"version":"bruno.task.v1","scope":["private",""test"]}';
  const error = JSON.parse(preflight('agentsteam:pedro', malformed));
  assert.equal(error.permissionDecision, 'deny');
  assert.match(error.permissionDecisionReason, /position \d+/);
  assert.doesNotMatch(error.permissionDecisionReason, /private/);
  assert.equal(preflight('other:tomas', prefix + '{', 'off'), '');
  assert.equal(preflight('agentsteam:rafael', 'Helena consultation to Rafael: no work is authorized.\nDescribe {', 'off'), '');
  assert.equal(preflight('agentsteam:tomas', prefix + '```json\r\n' + JSON.stringify(record) + '\r\n```', 'off'), '');
  assert.equal(JSON.parse(preflight('agentsteam:tomas', prefix + '```json\n' + JSON.stringify(record) + '\n```\n{', 'off')).permissionDecision, 'deny');
  assert.equal(s.records(), before);
  assert.equal(preflight('agentsteam:tomas', prefix + JSON.stringify(record)), '');
  assert.match(s.records(), /20261217-report\.1/);
  assert.doesNotMatch(s.records(), /private facts/);
});

test('long verification, memory and coordinator reports keep their bytes and outcome, never document authorship', t => {
  const s = session(t);
  const text = 'Private body áß. '.repeat(1400);
  const reports = [
    ['pedro', { status: 'completed', operation: 'verify', verdict: 'fail', evidence: [text], findings: ['Edge case failed'] }],
    ['tomas', { status: 'recorded', operation: 'record', applied_text: text, files_changed: ['project.md'] }],
    ['rafael', { status: 'dispatched', dispatch_state: 'partially_sent', blocked_reason: 'WO-5 failed',
      workstreams: [{ inputs: [text] }], memory: { outcome: 'recorded' } }],
  ];
  let reference;
  for (const [id, fields] of reports) {
    const version = id === 'rafael' ? 'rafael.work-order.v1' : `${id}.report.v1`;
    const original = `Short outcome.\r\n\`\`\`json\r\n${JSON.stringify({ version, ...fields })}\r\n\`\`\``;
    s.start(id, id);
    const response = s.stop(id, id, original);
    assert.ok(Buffer.byteLength(response) < 4096);
    assert.match(response, /AgentsTeam report:/);
    assert.ok(response.includes(createHash('sha256').update(original).digest('hex')));
    const file = response.split('\n').find(line => path.isAbsolute(line));
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    assert.ok(response.includes(fields.status));
    if (id === 'pedro') {
      reference = file;
      assert.match(response, /fail/);
      const preview = s.finish(id, undefined, 'Output too large to read at once. Saved to: private-temp');
      assert.ok(JSON.parse(preview).additionalContext.includes(file));
    } else {
      if (id === 'rafael') assert.match(response, /Short outcome\.[^]*WO-5 failed/);
      s.finish(id, undefined, response);
    }
    const receipt = s.records().trim().split('\n').map(line => JSON.parse(line)).find(r => r.aid === id && r.receipt).receipt;
    assert.equal(receipt.issued, undefined);
    assert.equal(receipt.report.bytes, Buffer.byteLength(original));
  }
  assert.match(s.md(), /Report handoff/);
  assert.match(s.html(), /Verdict: fail/);
  for (const output of [s.md(), s.html(), s.records()]) assert.doesNotMatch(output, /Private body|private-temp|session-state/);
  const read = JSON.stringify({ version: 'eduardo.report.v1', status: 'completed', operation: 'review',
    files_read: [reference], files_changed: [], verdict: 'pass' });
  assert.match(s.stop('e', 'eduardo', read, 'off'), /checked file integrity/);
  const other = session(t);
  assert.match(other.stop('e', 'eduardo', read, 'off'), /"status":"blocked"/);
  fs.writeFileSync(reference, 'changed');
  assert.match(s.stop('e', 'eduardo', read, 'off'), /"status":"blocked"/);
});

test('background collection recovers a large report by the original handle without replacing its verdict', t => {
  const s = session(t);
  const wo = delivery('WO-1', 'bruno', 'Transform');
  const id = 'background';
  s.start('r', 'rafael');
  s.send('preToolUse', { agentId: 'r', toolName: 'task', toolCallId: 'dispatch',
    toolArgs: { mode: 'background', agent_type: 'agentsteam:bruno', prompt: assignment(wo) } });
  s.send('subagentStart', { agentId: id, parentAgentId: 'r', agentName: 'agentsteam:bruno' });
  s.finish('dispatch', 'r', { agent_id: id, status: 'running' });
  const original = JSON.stringify({ ...result(wo, [], 'failed'), status: 'verification_failed',
    evidence: ['long evidence'.repeat(1600)], not_verified: ['omitted'.repeat(1500)] });
  const response = s.stop(id, 'bruno', original);
  assert.match(response, /"omitted":\["not_verified"\]/);
  assert.doesNotMatch(response, /long evidence/);
  const file = response.split('\n').find(line => path.isAbsolute(line));
  const args = { agentId: 'r', toolName: 'read_agent', toolCallId: 'collect' };
  s.send('preToolUse', { ...args, toolArgs: { agent_id: id } });
  const context = s.send('postToolUse', { ...args, toolResult: { resultType: 'success',
    textResultForLlm: 'Output too large to read at once. Saved to: private-temp' } });
  assert.ok(JSON.parse(context).additionalContext.includes(file));
  assert.match(taskCard(s.html(), 'WO-1'), /Verification failed/);
  assert.doesNotMatch(s.records(), /private-temp|long evidence|session-state/);
});

test('a review that requires a QA report must confirm that report, not just return pass', t => {
  const s = session(t);
  const wo = delivery('WO-1', 'bruno', 'Export');
  const plan = specialistPlan(wo, 'gabriel', ['pedro', 'eduardo']);
  const prompt = taskOrder(plan);
  s.start('r', 'rafael');
  s.start('b', 'bruno', 'r', assignment(wo));
  s.start('work', 'gabriel', 'b', prompt('WO-1', 'implement'));
  s.finish('work', 'b', { status: 'completed' });
  s.start('qa', 'pedro', 'b', prompt('WO-1', 'verify', { user_approval: 'approved' }));
  const qa = s.stop('qa', 'pedro', JSON.stringify({ version: 'pedro.report.v1', status: 'completed', operation: 'verify',
    verdict: 'pass', evidence: ['private diff'.repeat(1400)], files_changed: [] }));
  const file = qa.split('\n').find(line => path.isAbsolute(line));
  assert.ok(file);
  s.finish('qa', 'b', qa);
  s.start('reader', 'eduardo', 'b', prompt('WO-1', 'review', { target_files: [file] }));
  const read = s.stop('reader', 'eduardo', JSON.stringify({ version: 'eduardo.report.v1', status: 'completed',
    operation: 'review', verdict: 'pass', files_read: [file], files_changed: [] }));
  s.finish('reader', 'b', read);
  s.finish('b', 'r', result(wo, plan));
  assert.equal(taskLanes(s.html())['WO-1'], 'accepted');
  assert.doesNotMatch(s.records(), /private diff|session-state/);

  // Replay without confirmation of the requested file, leaving both verdicts intact.
  const events = s.records().trim().split('\n').map(line => JSON.parse(line));
  const reader = events.find(e => e.ev === 'subagentStop' && e.aid === 'reader');
  delete reader.receipt;
  fs.writeFileSync(path.join(s.dir, 'sessions', 'board-test.jsonl'), events.map(e => JSON.stringify(e)).join('\n') + '\n');
  s.send('render');
  assert.equal(taskLanes(s.html())['WO-1'], 'blocked');
  assert.match(s.md(), /No integrity confirmation for a required report attachment/);
});

test('the evaluation schema passes an attachment through evidence_files and evidence', t => {
  const s = session(t);
  const wo = delivery('WO-2', 'sofia', 'Assess reference');
  const plan = specialistPlan(wo, 'matheus', ['isabela']);
  const order = { task_id: wo.wo_id, task_plan: plan };
  s.start('r', 'rafael');
  s.start('s', 'sofia', 'r', assignment(wo));
  s.start('a', 'matheus', 's', JSON.stringify({ ...order, version: 'sofia.task.v1', operation: 'analyze' }));
  const reply = s.stop('a', 'matheus', design().replace('andre.report', 'matheus.report').replace('"design"', '"analyze"'));
  const file = reply.split('\n').find(line => path.isAbsolute(line));
  s.finish('a', 's', reply);
  s.start('v', 'isabela', 's', JSON.stringify({ ...order, version: 'sofia.evaluation-assignment.v1',
    operation: 'compare', evidence_files: [file] }));
  const checked = s.stop('v', 'isabela', JSON.stringify({ version: 'isabela.report.v1', operation: 'compare',
    status: 'completed', overall_verdict: 'pass', evidence: [file] }));
  assert.match(checked, /checked file integrity/);
  s.finish('v', 's', checked);
  s.finish('s', 'r', result(wo, plan));
  assert.equal(taskLanes(s.html())['WO-2'], 'accepted');
});

function deliverDesign(s, wo, { recovery = true, issue } = {}) {
  const plan = specialistPlan(wo, 'andre', ['vanessa']);
  const task = (operation, files = []) => JSON.stringify({ version: 'marina.task.v1', task_id: wo.wo_id,
    task_plan: plan, operation, target_files: files });
  s.start('a', 'andre', 'm', task('design'));
  const reply = s.stop('a', 'andre', design());
  const fileFrom = text => text.split('\n').find(line => path.isAbsolute(line));
  let file = fileFrom(reply);
  let lead = 'm';
  if (recovery) {
    const fallback = s.finish('a', lead, 'Output too large to read at once (36.5 KB). Saved to: private-temp\nPreview (first 500 characters):\n' + design().slice(0, 500));
    file = fileFrom(JSON.parse(fallback).additionalContext);
    assert.equal(file, fileFrom(reply));
    s.finish(lead, 'r', { ...result(wo, plan, 'not_run'), status: 'blocked', blocked_reason: `Preview only: ${file}` });
    lead = 'retry';
    if (issue === 'different version') file = fileFrom(s.stop('another', 'andre', design(2), 'off'));
    if (issue === 'changed plan') plan[0].title = 'Another assignment';
    const prompt = assignment(wo, [wo], null, [file]);
    s.start(lead, 'marina', 'r', issue === 'unmarked' ? prompt : prompt.replace('.\n', '.\nWO recovery.\n'));
  } else s.finish('a', lead, reply);
  s.start('v', 'vanessa', lead, task('review', [file]));
  if (issue === 'changed bytes') fs.writeFileSync(file, design(2));
  if (issue === 'deleted file') fs.unlinkSync(file);
  const report = review(issue === 'undeclared read' ? 'other.txt' : file, issue === 'failed review' ? 'fail' : 'pass');
  const checked = s.stop('v', 'vanessa', report);
  if (issue === 'deleted file') assert.match(checked, /"status":"blocked"/);
  // Some clients still return the original response after a failed integrity check.
  s.finish('v', lead, issue === 'deleted file' ? report : checked);
  s.finish(lead, 'r', result(wo, plan));
  return file;
}

function handoffScenario(t, options) {
  const s = session(t);
  const wo = delivery('WO-2', 'marina', 'Static design');
  const next = delivery('WO-4', 'bruno', 'Use design', [wo.wo_id]);
  s.start('r', 'rafael');
  s.start('m', 'marina', 'r', assignment(wo, [wo, next]));
  return { s, file: deliverDesign(s, wo, options), next };
}

test('upgrade on a copy, interrupted append and rollback preserve missing proof and recover pending work once', t => {
  const { capture, append } = require(path.join(scripts, 'events.cjs'));
  const old = process.env.AGENTSTEAM_PREVIOUS_PLUGIN;
  const entry = old ? path.resolve(old, 'scripts', 'board.cjs') : hook;
  const version = old ? JSON.parse(fs.readFileSync(path.join(old, 'plugin.json'))).version : 'current';
  const s = session(t, 'agentsteam:helena', entry);
  const missing = delivery('WO-1', 'alexandre', 'Review');
  const designOrder = delivery('WO-2', 'marina', 'Static design');
  const consumer = delivery('WO-3', 'bruno', 'Consume', ['WO-1']);
  s.start('r', 'rafael');
  s.start('check', 'alexandre', 'r', assignment(missing, [missing, designOrder, consumer]));
  s.finish('check', 'r', { version: 'alexandre.report.v1', status: 'completed' });
  s.start('m', 'marina', 'r', assignment(designOrder));
  if (version === '0.23.0') s.finish('m', 'r', { version: 'marina.report.v1', status: 'completed' });
  else deliverDesign(s, designOrder, { recovery: false, issue: 'deleted file' });
  const before = s.records();
  if (old) assert.doesNotMatch(before, /"eid":/);
  const expected = taskLanes(s.html());
  assert.deepEqual(expected, { 'WO-1': 'blocked', 'WO-2': 'blocked', 'WO-3': 'blocked' });
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-upgrade-'));
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  fs.cpSync(path.join(s.dir, 'sessions'), path.join(copy, 'sessions'), { recursive: true });
  fs.copyFileSync(path.join(s.dir, 'index.json'), path.join(copy, 'index.json'));
  const history = path.join(copy, 'sessions', 'board-test.jsonl');
  const snapshot = path.join(copy, 'board.snapshot.html');
  const render = script => {
    fs.rmSync(snapshot, { force: true });
    execFileSync(process.execPath, [script, 'render'], { cwd: copy,
      env: { ...process.env, AGENTSTEAM_BOARD: 'on', AGENTSTEAM_BOARD_DIR: copy, COPILOT_HOME: copy } });
    const html = fs.readFileSync(snapshot, 'utf8');
    assert.deepEqual(taskLanes(html), expected);
    assert.match(taskCard(html, 'WO-3'), /Blocked by WO-1/);
    const targets = new Set(taskTargets(html));
    assert.deepEqual(targets, new Set(taskTargets(s.html())));
    for (const id of targets) assert.ok(html.includes(`id="${id}"`));
  };
  render(hook);
  assert.equal(fs.readFileSync(history, 'utf8'), before);
  const pending = { ev: 'agentStop', ts: 9000, sid: 'board-test' };
  capture(copy, pending);
  append(history, { ...pending, root: pending.sid, seq: 5000 });
  const interrupted = fs.readFileSync(history, 'utf8');
  render(entry);
  assert.equal(fs.readFileSync(history, 'utf8'), interrupted);
  assert.equal(fs.readdirSync(path.join(copy, 'pending')).length, old ? 1 : 0);
  render(hook);
  assert.equal(fs.readFileSync(history, 'utf8'), interrupted);
  assert.deepEqual(fs.readdirSync(path.join(copy, 'pending')), []);
  assert.equal(s.records(), before);
});

test('a fresh review of the original attachment recovers only that WO and releases its dependent', t => {
  const { s, file, next } = handoffScenario(t);
  s.send('render');
  const html = s.html();
  assert.deepEqual(taskLanes(html), { 'WO-2': 'accepted', 'WO-4': 'ready' });
  assert.match(taskCard(html, 'WO-2'), /Recovered and verified/);
  assert.match(s.md(), /1 of 2 plan tasks accepted[^]*Work delivered by Andre · design · completed[^]*Review by Vanessa passed/);
  assert.match(s.md(), /Preview only/);
  assert.match(html, /attempt 1[^]*attempt 2/);

  const plan = specialistPlan(next, 'leonardo');
  s.start('b', 'bruno', 'r', assignment(next, [next], null, [file]));
  s.start('l', 'leonardo', 'b', taskOrder(plan)(next.wo_id, 'analyze', { target_files: [file] }));
  const response = s.stop('l', 'leonardo', JSON.stringify({ version: 'leonardo.report.v1', status: 'completed',
    operation: 'analyze', files_read: [file], files_changed: [], verdict: null }));
  assert.match(response, /checked file integrity: WO-2\/v1 by andre/);
  s.finish('l', 'b', response);
  s.finish('b', 'r', result(next, plan));
  assert.deepEqual(taskLanes(s.html()), { 'WO-2': 'accepted', 'WO-4': 'accepted' });
  assert.match(s.md(), /2 of 2 plan tasks accepted/);
  for (const output of [s.html(), s.md(), s.records()]) {
    assert.ok(!output.includes('Private payload end') && !output.includes('private-temp') && !output.includes(path.basename(file)));
    assert.ok(!output.includes('session-state'));
  }
});

test('an attachment cannot replace a matching plan, an intact file or a passing review', t => {
  for (const issue of ['unmarked', 'changed plan', 'undeclared read', 'changed bytes', 'deleted file', 'different version', 'failed review']) {
    const { s } = handoffScenario(t, { issue });
    assert.deepEqual(taskLanes(s.html()), { 'WO-2': 'blocked', 'WO-4': 'blocked' }, issue);
    if (issue === 'failed review') assert.match(s.md(), /verdict fail/);
  }
});

test('a lead can pass the attachment straight to its verifier without a recovery', t => {
  const { s } = handoffScenario(t, { recovery: false });
  assert.deepEqual(taskLanes(s.html()), { 'WO-2': 'accepted', 'WO-4': 'ready' });
  assert.doesNotMatch(taskCard(s.html(), 'WO-2'), /Recovered/);
  assert.match(s.md(), /File integrity · WO-2\/v1 · 37399 bytes · SHA-256 [a-f0-9]{64}/);
  const missing = handoffScenario(t, { recovery: false, issue: 'undeclared read' });
  assert.equal(taskLanes(missing.s.html())['WO-2'], 'blocked');
});

test('sequential eight-order control never overlaps work and preserves the failure branch', t => eightOrders(t, true));
test('one contract releases three simultaneous Bruno WOs; reversed starts and late reports preserve 6/8 and the blocker', t => eightOrders(t, false));

function eightOrders(t, serial) {
  const s = session(t);
  const data = delivery('WO-1', 'sofia', 'Rules');
  const design = delivery('WO-2', 'marina', 'Static design');
  const policy = delivery('WO-3', 'victor', 'Policy');
  const contract = delivery('WO-4', 'bruno', 'Contract', ['WO-1', 'WO-2', 'WO-3']);
  const branches = ['Adapter', 'Evaluation', 'Screen'].map((title, i) => ({
    ...delivery(`WO-${5 + i}`, 'bruno', title, ['WO-4']), reads: ['contract'], writes: [title],
  }));
  const integration = delivery('WO-8', 'bruno', 'Integration', branches.map(w => w.wo_id));
  const specialist = (wo, parent, agent, plan, op, verdict = null, suffix = '') => {
    const id = `${parent}-${agent}${suffix}`;
    s.start(id, agent, parent, JSON.stringify({ version: `${wo.contact}.task.v1`, task_id: wo.wo_id, task_plan: plan, operation: op }));
    s.finish(id, parent, { version: `${agent}.report.v1`, status: 'completed', verdict });
  };
  s.start('r', 'rafael', undefined, '{"version":"helena.briefing.v1","objective":"Assess one profile"}');
  s.start('m', 'marina', 'r', assignment(design, [data, design, policy, contract, ...branches, integration]));
  if (serial) deliverDesign(s, design);
  else for (const wo of [data, policy]) s.start(wo.wo_id, wo.contact, 'r', assignment(wo));
  s.advance(1000);
  for (const [wo, owner] of [[data, 'matheus'], [policy, 'arthur']]) {
    if (serial) s.start(wo.wo_id, wo.contact, 'r', assignment(wo));
    const plan = specialistPlan(wo, owner);
    specialist(wo, wo.wo_id, owner, plan, 'analyze');
    s.finish(wo.wo_id, 'r', result(wo, plan));
  }
  if (!serial) deliverDesign(s, design);
  s.start('contract', 'bruno', 'r', assignment(contract));
  const definition = specialistPlan(contract, 'leonardo');
  specialist(contract, 'contract', 'leonardo', definition, 'design');
  s.finish('contract', 'r', result(contract, definition));
  for (const wo of branches) assert.equal(taskLanes(s.html())[wo.wo_id], 'ready');
  const agentName = 'agentsteam:bruno';
  const launch = wo => {
    s.send('preToolUse', { agentId: 'r', toolName: 'task', toolCallId: wo.wo_id,
      toolArgs: { agent_type: agentName, prompt: assignment(wo) } });
  };
  // Copilot can omit parentToolCallId on start but sends the actual assignment to the child.
  const begin = wo => {
    const child = { agentId: `child-${wo.wo_id}`, parentAgentId: 'r', agentType: agentName };
    s.send('subagentStart', { ...child, agentName });
    s.send('userPromptSubmitted', { ...child, prompt: assignment(wo) });
  };
  if (!serial) {
    branches.forEach(launch);
    [...branches].reverse().forEach(begin);
    s.advance(10000);
  }
  const finish = (wo, owner, failed, used) => {
    if (serial) {
      launch(wo);
      begin(wo);
      s.advance(10000);
    }
    const parent = `child-${wo.wo_id}`;
    const plan = specialistPlan(wo, owner, ['pedro', 'eduardo']);
    specialist(wo, parent, owner, plan, 'implement');
    specialist(wo, parent, 'pedro', plan, 'verify', 'pass');
    specialist(wo, parent, 'eduardo', plan, 'review', failed ? 'fail' : 'pass');
    if (failed) specialist(wo, parent, 'pedro', plan, 'verify', 'fail', '-confirm');
    const evidence = [`bruno: corrections ${used}/30`];
    if (failed) evidence.push('bruno: D5 | WO-5 | refused input | 3/3 | exhausted | final mismatch');
    s.finish(wo.wo_id, 'r', { ...result(wo, plan, failed ? 'failed' : 'passed'),
      status: failed ? 'verification_failed' : 'completed', evidence });
  };
  finish(branches[1], 'gabriel', false, 11);
  finish(branches[0], 'rodrigo', true, 14);
  assert.equal(taskLanes(s.html())['WO-7'], serial ? 'ready' : 'progress');
  finish(branches[2], 'julia', false, 11);
  const summary = { version: 'rafael.work-order.v1', status: 'dispatched', blocked_reason: 'D5 still open' };
  s.stop('r', 'rafael', JSON.stringify(summary));
  s.finish('r', undefined, summary);
  s.start('retrieve', 'rafael', undefined, 'Helena consultation to Rafael: no work is authorized.\nReport recovery.');
  s.finish('retrieve', undefined, 'Short outcome.');
  s.advance(3600000 - (serial ? 31000 : 11000));
  s.send('agentStop');
  s.advance(7200000);
  s.send('sessionEnd');
  s.send('render');
  const html = s.html();
  assert.deepEqual(taskLanes(html), { 'WO-1': 'accepted', 'WO-2': 'accepted', 'WO-3': 'accepted', 'WO-4': 'accepted',
    'WO-5': 'blocked', 'WO-6': 'accepted', 'WO-7': 'accepted', 'WO-8': 'blocked' });
  assert.match(taskCard(html, 'WO-5'), /Verification failed/);
  assert.match(taskCard(html, 'WO-8'), /Blocked by WO-5/);
  assert.match(taskCard(html, 'WO-7'), /Julia/);
  assert.equal(html.match(/class="objective panel"/g).length, 1);
  assert.match(html, /6 of 8 plan tasks accepted/);
  assert.match(html, /75% of plan tasks accepted/);
  const overview = html.slice(html.indexOf('<div id="overview">'), html.indexOf('<nav class="tabs"'));
  for (const text of [overview, s.md()]) {
    assert.match(text, /WO-5 · Verification failed/);
    assert.match(text, /WO-8 · Blocked by WO-5/);
    assert.match(text, /14\/30 corrections/);
    assert.match(text, /D5 3\/3/);
    if (serial) assert.doesNotMatch(text, /Bruno peak:/);
    else assert.match(text, /Bruno peak: 3/);
    assert.match(text, /To last reply: 1h 0m/);
  }
  const failed = s.md().split('### WO-5 ·')[1].split('### WO-6 ·')[0];
  assert.match(failed, /Verification by Pedro failed[^]*Review by Eduardo failed/);
  assert.doesNotMatch(failed, /by (Pedro|Eduardo) passed/);
  assert.doesNotMatch(s.records(), /private working data/);
  const { assess } = require('../evals/parallel.cjs');
  const assessment = assess(s.dir, 'board-test', serial ? 'sequential' : 'parallel');
  assert.equal(assessment.trace.peak.bruno, serial ? 1 : 3);
  assert.equal(assessment.trace.corrections, 14);
  assert.deepEqual(assessment.gaps, []);
  if (serial) return;

  // A legacy record knows the lead outcomes but cannot prove byte identity.
  const legacy = s.records().trim().split('\n').map(line => {
    const event = JSON.parse(line);
    delete event.receipt;
    if (event.wo?.id === 'WO-2') delete event.wo.orders.find(o => o.id === 'WO-1')?.reads;
    if (event.wo?.consultation) delete event.wo;
    if (event.rep) delete event.rep.ledger;
    if (event.ev === 'subagentStop' && event.aid === 'r') {
      event.rep.responses = [{ id: 'WO-5', contact: 'bruno', summary: 'D5 3/3. Correções 14/30.' }];
    }
    if (event.ev === 'postToolUse' && event.tcid === 'r') event.rep = { note: 'Output too large to read at once.' };
    return JSON.stringify(event);
  });
  fs.writeFileSync(path.join(s.dir, 'sessions', 'board-test.jsonl'), legacy.join('\n') + '\n');
  s.send('render');
  assert.match(s.md(), /6\/8 reported complete \(75%\) · 2\/8 accepted with recorded evidence/);
  assert.match(s.md(), /14\/30 corrections · D5 3\/3/);
  assert.equal(s.html().match(/class="objective panel"/g).length, 1);
  assert.match(taskCard(s.html(), 'WO-2'), /Unverified recovery/);
  assert.match(taskCard(s.html(), 'WO-5'), /Verification failed/);
  assert.match(taskCard(s.html(), 'WO-8'), /Blocked by WO-5/);
  assert.doesNotMatch(s.md(), /Work delivered by Andre · Not started/);
}

test('unmatched concurrent children cannot silently donate their work to a different WO', t => {
  const s = session(t);
  const pair = [delivery('WO-1', 'bruno', 'Reader'), delivery('WO-2', 'bruno', 'Mapper')];
  s.start('r', 'rafael');
  for (const wo of pair) {
    s.send('preToolUse', { agentId: 'r', toolName: 'task', toolCallId: wo.wo_id,
      toolArgs: { agent_type: 'agentsteam:bruno', prompt: assignment(wo) } });
  }
  for (const wo of pair) {
    const id = `child-${wo.wo_id}`;
    const plan = specialistPlan(wo, 'gabriel');
    s.send('subagentStart', { agentId: id, parentAgentId: 'r', agentName: 'agentsteam:bruno' });
    s.start(`author-${id}`, 'gabriel', id, taskOrder(plan)(wo.wo_id, 'implement'));
    s.finish(`author-${id}`, id, { status: 'completed' });
  }
  for (const wo of pair) s.finish(wo.wo_id, 'r', result(wo, specialistPlan(wo, 'gabriel')));
  assert.match(s.md(), /Unmatched call/);
  assert.match(s.html(), /0 of 2 plan tasks accepted/);
  assert.doesNotMatch(s.md(), /Bruno peak: 2/);
});

test('a prepaid probe correction retains the author only for the same independently identified artifact and fresh checks', t => {
  for (const change of [false, true]) {
    const s = session(t);
    const wo = { ...delivery('WO-1', 'bruno', 'Apply rule'), writes: ['rule.js'] };
    const plan = specialistPlan(wo, 'gabriel', ['pedro', 'eduardo']);
    const prompt = taskOrder(plan);
    const check = (lead, verdict, identity) => {
      const id = `qa-${lead}`;
      s.start(id, 'pedro', lead, prompt(wo.wo_id, 'verify', {
        user_approval: 'approved', correction: lead === 'retry' ? 'D1: corrected probe' : null,
      }));
      s.send('postToolUse', { agentId: id, toolName: 'powershell', toolArgs: { description: 'ATLAS verify WO-1 identity' },
        toolResult: { structuredContent: { exitCode: 0 }, textResultForLlm: `ATLAS identity 1 ${identity.repeat(64)}` } });
      s.finish(id, lead, { version: 'pedro.report.v1', status: 'completed', verdict });
    };
    s.start('r', 'rafael');
    s.start('initial', 'bruno', 'r', assignment(wo));
    s.start('author', 'gabriel', 'initial', prompt(wo.wo_id, 'implement'));
    s.finish('author', 'initial', { version: 'gabriel.report.v1', status: 'completed' });
    check('initial', 'inconclusive', 'a');
    s.finish('initial', 'r', { ...result(wo, plan, 'not_run'), status: 'verification_failed' });
    s.start('retry', 'bruno', 'r', assignment(wo, [wo], null, ['bruno: prepaid D1 1/3 1/30 probe']));
    check('retry', 'pass', change ? 'b' : 'a');
    assert.notEqual(taskLanes(s.html())['WO-1'], 'accepted');
    s.start('review', 'eduardo', 'retry', prompt(wo.wo_id, 'review'));
    s.finish('review', 'retry', { version: 'eduardo.report.v1', status: 'completed', verdict: 'pass' });
    s.finish('retry', 'r', result(wo, plan));
    assert.equal(taskLanes(s.html())['WO-1'], change ? 'blocked' : 'accepted');
    assert.match(s.md(), /1\/30 corrections/);
    assert.match(s.md(), change ? /Probe identity not confirmed/ : /Reverified unchanged work/);
    if (change) continue;

    // An actual product failure cannot be cleared by a probe-only dispatch.
    const history = s.records().trim().split('\n').map(line => JSON.parse(line));
    history.find(e => e.ev === 'postToolUse' && e.tcid === 'qa-initial').rep.verdict = 'fail';
    fs.writeFileSync(path.join(s.dir, 'sessions', 'board-test.jsonl'), history.map(e => JSON.stringify(e)).join('\n') + '\n');
    s.send('render');
    assert.equal(taskLanes(s.html())['WO-1'], 'blocked');
    assert.match(s.md(), /Probe identity not confirmed/);
  }
});

test('a shared read is compatible; exclusive resources hold only conflicting WOs and overlaps cannot earn acceptance', t => {
  const s = session(t);
  const one = { ...delivery('WO-1', 'alexandre', 'Produce'), writes: ['build\\output'], reads: ['contract'] };
  const two = { ...delivery('WO-2', 'olivia', 'Consume'), reads: ['build/output/results'] };
  const three = { ...delivery('WO-3', 'alexandre', 'Other'), reads: ['contract'], writes: ['build/output-other'] };
  s.start('r', 'rafael');
  s.start('one', 'alexandre', 'r', assignment(one, [one, two, three]));
  assert.deepEqual(taskLanes(s.html()), { 'WO-1': 'progress', 'WO-2': 'backlog', 'WO-3': 'ready' });
  assert.match(taskCard(s.html(), 'WO-2'), /Resource in use by WO-1/);
  s.start('two', 'olivia', 'r', assignment(two));
  s.finish('two', 'r', result(two, []));
  s.finish('one', 'r', result(one, []));
  assert.match(taskCard(s.html(), 'WO-2'), /Resource conflict/);
  assert.equal(taskLanes(s.html())['WO-1'], 'blocked');
  assert.equal(taskLanes(s.html())['WO-3'], 'ready');
});

test('path conflicts follow the volume while explicit logical resources stay distinct', t => {
  const { caseSensitive, resourceConflict } = require(path.join(scripts, 'resources.cjs'));
  const s = session(t);
  const conflicts = (write, read, sensitive) =>
    resourceConflict({ writes: [write] }, { writes: [], reads: [read] }, sensitive);
  for (const mode of [true, false, null]) {
    assert.equal(conflicts('build\\output', 'BUILD/output/results', mode), !mode);
    assert.equal(conflicts('build/output', 'build/output-other', mode), false);
    assert.equal(conflicts('test-output:A', 'test-output:a', mode), false);
    assert.equal(conflicts('port:9000', 'port:9000', mode), true);
  }
  const writer = { ...delivery('WO-1', 'alexandre', 'Produce'), writes: ['build/output'] };
  const reader = { ...delivery('WO-2', 'olivia', 'Consume'), reads: ['BUILD/output/results'] };
  s.start('r', 'rafael');
  s.start('one', 'alexandre', 'r', assignment(writer, [writer, reader]));
  const sensitive = !fs.existsSync(path.join(s.dir, 'BOARD.HTML'));
  assert.equal(caseSensitive(s.dir), sensitive);
  assert.equal(taskLanes(s.html())['WO-2'], sensitive ? 'ready' : 'backlog');
});

test('the observed mode records a misclassified financial WO without altering Standard dispatch', t => {
  const s = session(t);
  const wo = delivery('WO-1', 'bruno', 'Discount threshold');
  s.start('r', 'rafael');
  s.start('b', 'bruno', 'r', assignment(wo, [wo], 'risk=financial; suggested=express; change one line'));
  const records = s.records().trim().split('\n').map(JSON.parse);
  const mode = records.find(r => r.wo?.id === 'WO-1').wo.mode;
  assert.equal(mode.suggested, 'enterprise');
  assert.equal(mode.matches, false);
  assert.equal(mode.applied, 'standard');
  assert.equal(taskLanes(s.html())['WO-1'], 'progress');
});

test('the opt-in hook holds uncertain or misrouted work and prevents dropped or self-assigned checks without ATLAS', t => {
  const s = session(t);
  fs.mkdirSync(path.join(s.dir, 'session-state', 'board-test'), { recursive:true });
  fs.mkdirSync(path.join(s.dir, '.agentsteam'));
  fs.writeFileSync(path.join(s.dir, '.agentsteam', 'config.json'), '{"version":1,"experimentalModes":true,"mode":"auto"}');
  const wo = delivery('WO-1', 'bruno', 'Change');
  const send = (agent, prompt) => s.send('preToolUse', { toolName: 'task',
    toolArgs: { agent_type: `agentsteam:${agent}`, prompt } }, 'off', true);
  assert.match(send('bruno', assignment(wo, [wo], 'risk=uncertain; suggested=standard; applied=standard; scope')), /clarif/i);
  assert.match(send('bruno', assignment(wo, [wo], 'risk=financial; suggested=express; applied=express; one line')), /enterprise/);
  const note = 'risk=financial; suggested=enterprise; applied=enterprise; discount';
  assert.match(send('bruno', assignment(wo, [wo], note)), /review/);
  assert.equal(send('bruno', assignment(wo, [wo], note, ['review: finance', 'trace: threshold case', 'recovery: revert rule'])), '');
  for (const checks of [['gabriel', 'pedro'], []]) {
    const prompt = taskOrder(specialistPlan(wo, 'gabriel', checks))('WO-1', 'implement');
    assert.match(send('gabriel', `Bruno task to gabriel.\n${prompt}`), /independent/i);
  }
});

test('experimental dispatch leaves model and effort to the client and agent profiles', t => {
  const s = session(t);
  const plan = specialistPlan(delivery('WO-1', 'bruno', 'Date'), 'caio', ['pedro']);
  const prompt = `Bruno task to caio.\n${taskOrder(plan)('WO-1', 'fix')}`;
  const send = options => s.send('preToolUse', { toolName: 'task',
    toolArgs: { agent_type: 'agentsteam:caio', prompt, ...options } }, 'off', true);
  const override = { model: 'alternate', reasoning_effort: 'xhigh' };
  assert.equal(send(override), '');
  fs.mkdirSync(path.join(s.dir, '.agentsteam'));
  fs.writeFileSync(path.join(s.dir, '.agentsteam', 'config.json'), '{"version":1,"experimentalModes":true}');
  assert.equal(send({}), '');
  for (const options of [override, { reasoning_effort: 'xhigh' }, { context_tier: 'long_context' }]) {
    assert.match(send(options), /override/);
  }
  assert.equal(send({ ...override, agent_type: 'unrelated' }), '');
});

test('changed experimental risk reopens the plan; compact dispatch does not waive a required critique', t => {
  const s = session(t);
  fs.mkdirSync(path.join(s.dir, '.agentsteam'));
  fs.writeFileSync(path.join(s.dir, '.agentsteam', 'config.json'),
    '{"version":1,"experimentalModes":true,"mode":"express","critique":"skip-optional"}');
  const wo = delivery('WO-1', 'alexandre', 'Inspect');
  s.start('r', 'rafael', undefined, JSON.stringify({ version: 'helena.briefing.v1', constraints: ['critique: required'] }));
  const note = 'risk=clear,low,reversible,testable; suggested=express; applied=express; local';
  const dispatch = assignment(wo, [wo], note);
  s.start('a', 'alexandre', 'r', dispatch);
  s.finish('a', 'r', result(wo, []));
  assert.equal(taskLanes(s.html())['WO-1'], 'accepted');
  const changed = 'risk=dependency; suggested=standard; applied=standard; ';
  s.start('b', 'alexandre', 'r', assignment(wo, [wo], changed + 'new input'));
  s.finish('b', 'r', result(wo, []));
  assert.match(taskCard(s.html(), 'WO-1'), /Risk changed/);
  s.start('c', 'alexandre', 'r', assignment(wo, [wo], changed + 'reopened; checked new input'));
  s.finish('c', 'r', result(wo, []));
  assert.equal(taskLanes(s.html())['WO-1'], 'accepted');
  s.finish('r', undefined, { version: 'rafael.work-order.v1', status: 'completed' });
  assert.match(s.html(), /Required critique missing/);
  const records = s.records().trim().split('\n').map(JSON.parse);
  const { sessionModel } = require(hook);
  const { observe } = require(path.join(scripts, 'metrics.cjs'));
  const metrics = observe(sessionModel(records, 'board-test', 'helena', new Map()));
  assert.equal(metrics.calls[0].assignmentBytes, Buffer.byteLength(dispatch));
  assert.equal(metrics.calls[0].reportBytes, Buffer.byteLength(JSON.stringify(result(wo, []))));
  assert.deepEqual(metrics.calls.map(c => c.mode), ['express', 'standard', 'standard']);
  assert.doesNotMatch(s.records(), /private working data/);
});

test('a recorded project capacity permits disjoint work at one lead, not excess or duplicate attempts', t => {
  const s = session(t);
  fs.mkdirSync(path.join(s.dir, '.agentsteam'));
  const config = path.join(s.dir, '.agentsteam', 'config.json');
  fs.writeFileSync(config, '{"version":1,"maxParallel":2}');
  const plan = [1, 2, 3].map(n => delivery(`WO-${n}`, 'bruno', `Output ${n}`));
  s.start('r', 'rafael');
  s.start('a', 'bruno', 'r', assignment(plan[0], plan));
  s.start('b', 'bruno', 'r', assignment(plan[1]));
  assert.equal(taskLanes(s.html())['WO-2'], 'progress');
  s.start('c', 'bruno', 'r', assignment(plan[2]));
  fs.writeFileSync(config, '{"version":1,"maxParallel":4}');
  s.start('d', 'bruno', 'r', assignment(plan[0]));
  assert.equal(taskLanes(s.html())['WO-3'], 'blocked');
  assert.match(taskCard(s.html(), 'WO-3'), /Capacity exceeded/);
  assert.match(taskCard(s.html(), 'WO-1'), /Overlapping attempts/);
});

test('a versioned criterion binds the current accepted WO to its own tagged identity and tests', t => {
  const s = session(t);
  const wo = delivery('WO-1', 'bruno', 'Filter');
  wo.acceptance_criteria = ['REQ-01/AC-01@1 Exclude completed'];
  const plan = specialistPlan(wo, 'julia', ['pedro']);
  const hash = 'a'.repeat(64);
  const file = path.join(s.dir, '.agentsteam', 'evidence.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const publish = digest => fs.writeFileSync(file, JSON.stringify({ version: 1,
    requirements: [{ id: 'REQ-01', source: 'Synthetic brief' }],
    criteria: [{ requirement: 'REQ-01', criterion: 'AC-01', revision: 1, wo: 'WO-1', check: 'date-edge',
      artifact: 'filter', dependsOn: [] }], artifacts: { filter: digest } }));
  publish(hash);
  s.start('r', 'rafael');
  s.start('b', 'bruno', 'r', assignment(wo));
  s.start('w', 'julia', 'b', taskOrder(plan)('WO-1', 'implement'));
  s.finish('w', 'b', { version: 'julia.report.v1', status: 'completed' });
  s.start('qa', 'pedro', 'b', taskOrder(plan)('WO-1', 'verify', { user_approval: 'approved' }));
  for (const [stage, text] of [['identity', `ATLAS identity 2 ${hash}`], ['cases', 'ATLAS result 4/4']]) {
    s.send('postToolUse', { sessionId: 'qa', toolName: 'bash', toolArgs: { description: `ATLAS verify WO-1 ${stage}` },
      toolResult: { resultType: 'success', structuredContent: { exitCode: 0 }, textResultForLlm: text } });
  }
  s.finish('qa', 'b', { version: 'pedro.report.v1', status: 'completed', verdict: 'pass' });
  const reply = result(wo, plan);
  reply.wo_result.acceptance[0].evidence = 'date-edge passed 4/4';
  s.finish('b', 'r', reply);
  const board = require(hook);
  const current = () => board.renderProject(s.dir, s.dir, board.readIndex(s.dir)).project.coverage;
  assert.equal(current().verified, 1);
  const key = current().items[0].taskKey;
  assert.ok(s.html().includes(`data-task="task-${key}"`));
  assert.match(s.html(), /1\/1 requirements verified/);
  assert.match(s.html(), /REQ-01\/AC-01@1 · date-edge · verified · WO-1 · Pedro: pass/);
  assert.ok(s.md().includes(`](#task-${key})`) && s.md().includes(`id="task-${key}"`));
  s.send('sessionStart', { sessionId: 'second', agentType: 'agentsteam:helena', timestamp: 2000, initialPrompt: 'Unrelated' });
  assert.match(s.md(), /C1 delivery[^\n]*1\/1 requirements verified/);
  assert.match(s.md(), /C2 delivery[^\n]*No mapped requirements here/);
  if (process.env.AGENTSTEAM_BROWSER_TESTS === '1') {
    execFileSync('python', [path.resolve(__dirname, '..', 'evals', 'visible.py'), '--delivery', s.dir, hook],
      { stdio: 'inherit', timeout: 60000 });
  }
  publish('b'.repeat(64));
  assert.equal(current().items[0].state, 'stale');
  assert.match(s.md(), /0\/1 requirements verified · 0 pending · 1 stale/);
  assert.equal(taskLanes(s.html())['WO-1'], 'accepted');
});

test('delivery summaries bind human choices and usage explicitly and keep unmatched scope visible', t => {
  const s = session(t);
  const local = path.join(s.dir, 'usage.json');
  fs.mkdirSync(path.join(s.dir, '.agentsteam'));
  fs.writeFileSync(path.join(s.dir, '.agentsteam', 'evidence.json'), JSON.stringify({ version: 1,
    requirements: [{ id: 'REQ-1', source: 'Brief' }, { id: 'REQ-2', source: 'No tests yet' }],
    criteria: [{ requirement: 'REQ-1', criterion: 'AC-1', revision: 1, wo: 'WO-2', check: 'pending-case',
      artifact: 'output', dependsOn: [] }], artifacts: {} }));
  const activity = '20261218-pilot';
  const id = `DEC-${activity}-1`;
  s.start('r', 'rafael');
  s.start('mem', 'tomas', 'r', `Rafael work order to tomas.\n${JSON.stringify({
    version: 'rafael.work-order.v1', user_approval: 'approved', activity_id: activity,
    memory: { checkpoint_id: `${activity}.1`, decision_ids: [id, `DEC-${activity}-2`] },
    workstreams: [{ contact: 'tomas', assignment: 'record',
      inputs: [`human decision: ${id} | Include <today>`, `human decision: DEC-${activity}-3 | Not declared`, 'Private rationale'] }],
  })}`);
  s.send('preToolUse', { timestamp: 2000, toolName: 'ask_user', toolCallId: 'q' });
  s.send('postToolUse', { timestamp: 5000, toolName: 'ask_user', toolCallId: 'q' });
  s.send('agentStop', { timestamp: 9000 });
  const other = { sessionId: 'second', agentType: 'agentsteam:helena' };
  s.send('sessionStart', { ...other, timestamp: 3000, initialPrompt: 'Second' });
  s.send('agentStop', { ...other, timestamp: 11000 });
  const source = (session, replyAt, totalNanoAiu) => ({
    session, replyAt, totalNanoAiu, source: 'copilot-cli', aiCreditsStatus: 'complete',
  });
  const a = source('board-test', 9000, 1250000000);
  const b = source('second', 11000, 500000000);
  const update = sessions => {
    fs.writeFileSync(local, JSON.stringify({ version: 1, sessions }));
    s.send('render');
    return s.md();
  };
  for (const invalid of [[a, a], [{ ...a, source: 'unknown' }], [{ ...a, replyAt: 4000 }], [{ ...a, aiCreditsStatus: 'partial' }]]) {
    assert.doesNotMatch(update(invalid), /1\.25 credits/);
  }
  assert.match(update([a]), /Project delivery[^\n]*Credits unavailable/);
  const md = update([a, b]);
  for (const doc of [md, s.html()]) {
    assert.match(doc, /0\/2 requirements verified · 1 pending · 0 stale/);
    assert.match(doc, /Uncovered: REQ-2/);
    assert.match(doc, /pending-case · pending · WO-2/);
    assert.match(doc, /DEC-20261218-pilot-1 · Include &lt;today&gt;/);
    assert.doesNotMatch(doc, /Not declared|Private rationale|DEC-20261218-pilot-2/);
    assert.match(doc, /Elapsed 10s · Work 9s · Human wait 3s/);
    assert.match(doc, /1\.75 credits \(Copilot CLI\)/);
  }
  assert.match(md, /C1 delivery[^\n]*Elapsed 8s · Work 5s · Human wait 3s[^\n]*1\.25 credits/);
  assert.match(md, /C2 delivery[^\n]*Elapsed 8s · Work 8s · Human wait 0s[^\n]*0\.5 credits/);
  s.send('userPromptSubmitted', { ...other, timestamp: 12000, prompt: 'Another request' });
  assert.match(s.md(), /C2 delivery[^\n]*Credits unavailable/);
});

test('interrupted verification preserves tagged execution only, without storing code, output or inventing a verdict', t => {
  const s = session(t);
  const wo = delivery('WO-5', 'bruno', 'Check adapter');
  const plan = specialistPlan(wo, 'rodrigo', ['pedro']);
  s.start('r', 'rafael');
  s.start('b', 'bruno', 'r', assignment(wo));
  s.start('work', 'rodrigo', 'b', taskOrder(plan)('WO-5', 'implement'));
  s.finish('work', 'b', { status: 'completed' });
  s.start('qa', 'pedro', 'b', `Bruno task to pedro.\n${taskOrder(plan)('WO-5', 'verify', { user_approval: 'approved' })}`);
  const observation = (sessionId, description, text, exitCode) => s.send('postToolUse', {
    sessionId, toolName: 'powershell', toolCallId: 'qa-test',
    toolArgs: { description, command: 'private command' },
    toolResult: { resultType: 'success', structuredContent: { exitCode }, textResultForLlm: `private output\n${text}` },
  });
  const before = s.records();
  observation('qa', 'Other shell command', 'ATLAS result 1/1', 0);
  observation('work', 'ATLAS verify WO-5 suite', 'ATLAS result 2/2', 0);
  observation('qa', 'ATLAS verify WO-6 suite', 'ATLAS result 3/3', 0);
  observation('qa', 'ATLAS verify WO-5 suite', 'ATLAS result 4/4\n<shellId: abc completed with exit code 1>', 0);
  assert.equal(s.records(), before);
  observation('qa', 'ATLAS verify WO-5 cases', 'ATLAS result 1/5\nATLAS result 5/5', 0);
  assert.match(s.md(), /cases · no counts · exit 0/);
  observation('qa', 'ATLAS verify WO-5 suite', 'ATLAS result 72/72\n<shellId: abc completed with exit code 0>');
  assert.match(s.md(), /suite · 72\/72 · exit 0/);
  observation('qa', 'ATLAS verify WO-5 cases', 'ATLAS result 88/88', 0);
  observation('qa', 'ATLAS verify WO-5 identity', `ATLAS identity 10 ${'a'.repeat(64)}`, 0);
  s.send('postToolUseFailure', { agentId: 'b', toolName: 'task', toolCallId: 'qa', error: '400 invalid_prompt' });
  s.finish('b', 'r', { ...result(wo, plan, 'not_run'), status: 'blocked' });
  s.send('render');
  assert.equal(taskLanes(s.html())['WO-5'], 'blocked');
  assert.match(taskCard(s.html(), 'WO-5'), /Execution without verdict/);
  for (const text of [s.html(), s.md()]) {
    assert.match(text, /suite · 72\/72 · exit 0/);
    assert.match(text, /cases · 88\/88 · exit 0/);
    assert.match(text, /identity · 10 files · SHA-256 a{64}/);
    assert.doesNotMatch(text, /Verification by Pedro passed/);
  }
  assert.doesNotMatch(s.records(), /private command|private output|private working data/);
});

test('Rafael publishes all WOs, collects parallel branches and releases only current cross-team dependencies', t => {
  const s = session(t);
  const api = delivery('WO-1', 'bruno', 'Report contract');
  const data = delivery('WO-2', 'sofia', 'Reference <totals>');
  const policy = delivery('WO-3', 'victor', 'Visibility rules');
  const button = delivery('WO-4', 'bruno', 'Export by month', ['WO-1', 'WO-2']);
  const integration = delivery('WO-5', 'bruno', 'Integration', ['WO-3', 'WO-4']);
  const plan = [api, data, policy, button, integration];
  s.start('raf', 'rafael', undefined, '{"version":"helena.briefing.v1","objective":"Monthly report"}');
  const launch = (id, wo, items) => {
    const agentName = `agentsteam:${wo.contact}`;
    s.send('preToolUse', { agentId: 'raf', toolName: 'task', toolCallId: `call-${id}`,
      toolArgs: { mode: 'background', agent_type: agentName, prompt: assignment(wo, items) } });
    s.finish(`call-${id}`, 'raf', { status: 'completed', agent_id: `handle-${id}` });
    s.send('subagentStart', { agentId: id, agentName, parentAgentId: 'raf', toolCallId: `call-${id}` });
  };
  const collect = (id, report) => {
    const fields = { agentId: 'raf', toolName: 'read_agent', toolCallId: `read-${id}` };
    s.send('preToolUse', { ...fields, toolArgs: { agent_id: `handle-${id}` } });
    s.send('postToolUse', { ...fields, toolResult: { resultType: 'success', textResultForLlm: JSON.stringify(report) } });
  };
  const deliver = (id, wo, owner, operation, check, verdict = 'pass') => {
    const tasks = specialistPlan(wo, owner, check ? [check] : []);
    const prompt = (op, version = `${wo.contact}.task.v1`) =>
      JSON.stringify({ version, operation: op, task_id: wo.wo_id, task_plan: tasks });
    s.start(`${id}-work`, owner, id, prompt(operation));
    s.finish(`${id}-work`, id, { version: `${owner}.report.v1`, status: 'completed',
      verdict: ['assess', 'verify'].includes(operation) ? 'pass' : null });
    if (check) {
      const evaluation = check === 'isabela';
      s.start(`${id}-check`, check, id, evaluation ? prompt('compare', 'sofia.evaluation-assignment.v1') : prompt('verify'));
      assert.equal(taskLanes(s.html())[wo.wo_id], 'testing');
      s.finish(`${id}-check`, id, { version: `${check}.report.v1`, status: 'completed',
        [evaluation ? 'overall_verdict' : 'verdict']: verdict });
    }
    return result(wo, tasks, verdict === 'pass' ? 'passed' : 'failed');
  };
  launch('api', api, plan);
  const initial = s.html();
  assert.deepEqual(taskLanes(initial), { 'WO-1': 'progress', 'WO-2': 'ready', 'WO-3': 'ready', 'WO-4': 'backlog', 'WO-5': 'backlog' });
  assert.match(initial, /0 of 5 plan tasks accepted · 5 work orders/);
  assert.match(taskCard(initial, 'WO-2'), /Reference &lt;totals&gt;[^]*Sofia/);
  const buttonKey = taskCard(initial, 'WO-4').match(/data-task="([^"]+)"/)[1];
  assert.match(initial, /Criterion: Export by month[^]*Done: Export by month[^]*Depends on[^]*WO-1 · Report contract[^]*Unblocks[^]*WO-5 · Integration/);
  assert.match(s.md(), /## Work order status[^]*WO-4 · Bruno · Waits for WO-1, WO-2/);
  launch('data', data);
  launch('policy', policy);
  assert.deepEqual(taskLanes(s.html()), { 'WO-1': 'progress', 'WO-2': 'progress', 'WO-3': 'progress', 'WO-4': 'backlog', 'WO-5': 'backlog' });
  assert.match(s.md(), /Now: Bruno · WO-1; Sofia · WO-2; Victor · WO-3/);
  const apiReport = deliver('api', api, 'leonardo', 'design', 'pedro');
  collect('api', { status: 'running' });
  assert.equal(taskLanes(s.html())['WO-1'], 'progress');
  collect('api', apiReport);
  assert.equal(taskLanes(s.html())['WO-1'], 'accepted');
  const failed = deliver('data', data, 'luiza', 'analyze', 'isabela', 'fail');
  s.send('subagentStop', { agentId: 'data', agentName: 'agentsteam:sofia', response: JSON.stringify(failed) });
  assert.equal(taskLanes(s.html())['WO-4'], 'blocked');
  assert.match(taskCard(s.html(), 'WO-4'), /Blocked by WO-2/);
  s.start('correct', 'sofia', 'raf', assignment(data, [data], 'Synchronous correction'));
  s.finish('correct', 'raf', deliver('correct', data, 'luiza', 'analyze', 'isabela'));
  assert.deepEqual(taskLanes(s.html()), { 'WO-1': 'accepted', 'WO-2': 'accepted', 'WO-3': 'progress', 'WO-4': 'ready', 'WO-5': 'backlog' });
  s.start('button', 'bruno', 'raf', assignment(button, plan));
  s.finish('button', 'raf', deliver('button', button, 'julia', 'implement', 'pedro'));
  assert.equal(taskLanes(s.html())['WO-5'], 'backlog');
  collect('policy', deliver('policy', policy, 'elisa', 'assess'));
  assert.equal(taskLanes(s.html())['WO-5'], 'ready');
  s.start('integration', 'bruno', 'raf', assignment(integration));
  s.finish('integration', 'raf', deliver('integration', integration, 'pedro', 'verify'));
  s.finish('raf', undefined, { version: 'rafael.work-order.v1', status: 'dispatched' });
  s.send('render');
  const html = s.html();
  assert.equal((html.match(/class="tid"/g) || []).length, 5);
  assert.match(html, /5 of 5 plan tasks accepted · 5 work orders/);
  assert.match(html, /Observed &lt;WO-2&gt;[^]*Check for WO-2/);
  assert.match(html, /Synchronous correction[^]*attempt 1[^]*attempt 2/);
  assert.doesNotMatch(html, /· (attempt \d+|\w+) <small class="muted">\(\1\)/);
  assert.ok(taskCard(html, 'WO-4').includes(`data-task="${buttonKey}"`));
  assert.equal((html.match(/data-wo-count="5"/g) || []).length, 1);
  assert.match(s.md(), /### WO-4 · Bruno · Export by month · Accepted[^]*Specialist plan: WO-4 · julia · checks: pedro/);
  assert.doesNotMatch(s.records(), /private working data/);
  for (const id of taskTargets(html)) assert.ok(html.includes(`<template id="${id}">`), id);
});

test('coordinated WOs reject early checks, stale dependencies, missing evidence and incomplete reports', t => {
  const s = session(t);
  const source = delivery('WO-7', 'bruno', 'Contract');
  const dependent = delivery('WO-8', 'alexandre', 'Map uses', ['WO-7']);
  const plan = specialistPlan(source, 'gabriel', ['pedro']);
  const prompt = taskOrder(plan);
  s.start('raf', 'rafael');
  s.start('first', 'bruno', 'raf', assignment(source, [source, dependent]));
  s.start('work', 'gabriel', 'first', prompt('WO-7', 'implement'));
  s.start('early', 'pedro', 'first', prompt('WO-7', 'verify'));
  s.finish('work', 'first', { status: 'completed' });
  s.finish('early', 'first', { status: 'completed', verdict: 'pass' });
  s.finish('first', 'raf', result(source, plan));
  assert.equal(taskLanes(s.html())['WO-7'], 'blocked');
  assert.match(s.md(), /started before the latest work returned/);
  s.start('too-early', 'alexandre', 'raf', assignment(dependent));
  s.finish('too-early', 'raf', result(dependent, []));
  const correct = id => {
    s.start(id, 'bruno', 'raf', assignment(source));
    s.start(`${id}-fix`, 'gabriel', id, prompt('WO-7', 'fix'));
    s.finish(`${id}-fix`, id, { status: 'completed' });
    s.start(`${id}-test`, 'pedro', id, prompt('WO-7', 'verify'));
    s.finish(`${id}-test`, id, { status: 'completed', verdict: 'pass' });
  };
  correct('second');
  s.finish('second', 'raf', result(source, plan));
  assert.deepEqual(taskLanes(s.html()), { 'WO-7': 'accepted', 'WO-8': 'blocked' });
  s.start('missing', 'alexandre', 'raf', assignment(dependent));
  const missing = result(dependent, []);
  missing.wo_result.done[0].evidence = '';
  s.finish('missing', 'raf', missing);
  assert.equal(taskLanes(s.html())['WO-8'], 'blocked');
  s.start('fresh', 'alexandre', 'raf', assignment(dependent));
  s.finish('fresh', 'raf', result(dependent, []));
  assert.equal(taskLanes(s.html())['WO-8'], 'accepted');
  correct('third');
  s.finish('third', 'raf', { status: 'completed' });
  assert.deepEqual(taskLanes(s.html()), { 'WO-7': 'blocked', 'WO-8': 'blocked' });
  assert.match(s.md(), /Started before the current acceptance of WO-7/);
  assert.match(s.md(), /Specialist plan: WO-7 · gabriel · checks: pedro · title: Contract · local dependencies: none/);
});

// New dispatches must be denied. Replay the same input as a legacy recording
// to retain the historical model and independent-branch assertions.
function rejectedAndReplay(s, id, agent, prompt, reason) {
  const fields = { agentId:'raf', toolName:'task', toolCallId:id,
    toolArgs:{agent_type:'agentsteam:'+agent,prompt} };
  const denied = JSON.parse(s.send('preToolUse',fields,'on',true));
  assert.equal(denied.permissionDecision,'deny');
  assert.match(denied.permissionDecisionReason,reason);
  const { extract } = require(path.join(scripts,'protocol.cjs'));
  const r = extract('preToolUse',{...fields,sessionId:'board-test',timestamp:1000},new Map());
  const last = JSON.parse(s.records().trim().split('\n').at(-1));
  fs.appendFileSync(path.join(s.dir,'sessions','board-test.jsonl'),
    JSON.stringify({...r,root:'board-test',seq:last.seq+0.5})+'\n');
  s.send('subagentStart',{agentId:id,agentName:'agentsteam:'+agent,parentAgentId:'raf'});
}

test('invalid coordinated plan branches cannot be accepted or hide independent work', t => {
  const s = session(t);
  const duplicate = delivery('WO-9', 'olivia', 'Scope');
  const ready = delivery('WO-13', 'marina', 'Static sizing');
  s.start('raf', 'rafael');
  rejectedAndReplay(s, 'scope', 'olivia', assignment(duplicate, [
    duplicate, duplicate, delivery('WO-10', 'bruno', 'A', ['WO-11']),
    delivery('WO-11', 'sofia', 'B', ['WO-10']), delivery('WO-12', 'marina', 'C', ['WO-99']), ready,
  ]), /duplicate/);
  s.finish('scope', 'raf', result(duplicate, []));
  assert.deepEqual(taskLanes(s.html()), { 'WO-9': 'blocked', 'WO-10': 'blocked', 'WO-11': 'blocked', 'WO-12': 'blocked', 'WO-13': 'ready' });
  assert.match(s.md(), /Duplicate ID WO-9/);
  assert.match(s.md(), /Dependency cycle through WO-10/);
  assert.match(s.md(), /WO-99, which is not in the plan/);
  s.finish('raf', undefined, { version: 'rafael.work-order.v1', status: 'dispatched' });
  s.start('next', 'rafael');
  s.start('collision', 'olivia', 'next', assignment(duplicate));
  s.finish('collision', 'next', result(duplicate, []));
  assert.match(s.md(), /Duplicate ID WO-9 from another objective/);
  assert.equal(taskLanes(s.html())['WO-9'], 'blocked');
});

test('a new cross-team prerequisite holds an existing WO without renumbering it or allowing the edge to disappear', t => {
  const s = session(t);
  const map = delivery('WO-1', 'alexandre', 'Map data sources');
  const screen = delivery('WO-2', 'bruno', 'Show verified totals', ['WO-1']);
  const totals = delivery('WO-3', 'sofia', 'Verify reference totals');
  s.start('raf', 'rafael');
  s.start('map', 'alexandre', 'raf', assignment(map, [map, screen]));
  s.finish('map', 'raf', result(map, []));
  assert.equal(taskLanes(s.html())['WO-2'], 'ready');
  const revised = { ...screen, depends_on: ['WO-1', 'WO-3'] };
  s.start('totals', 'sofia', 'raf', assignment(totals, [totals, revised]));
  assert.equal(taskLanes(s.html())['WO-2'], 'backlog');
  s.start('evaluation', 'isabela', 'totals', '{"version":"sofia.evaluation-assignment.v1","operation":"verify"}');
  s.finish('evaluation', 'totals', { version: 'isabela.report.v1', status: 'completed', overall_verdict: 'pass' });
  s.finish('totals', 'raf', { ...result(totals, []), status: 'verified', overall_verdict: 'pass' });
  assert.deepEqual(taskLanes(s.html()), { 'WO-1': 'accepted', 'WO-2': 'ready', 'WO-3': 'accepted' });
  assert.match(taskCard(s.html(), 'WO-2'), /Depends on: WO-1, WO-3/);
  rejectedAndReplay(s, 'dropped', 'bruno', assignment(screen), /depends_on/);
  assert.equal(taskLanes(s.html())['WO-2'], 'blocked');
  assert.match(s.md(), /Conflicting definitions of WO-2/);
});

test('a plan task is accepted only after every planned check passes on its latest work', t => {
  const s = session(t);
  s.start('lead', 'bruno');
  assert.match(s.html(), /No task plan recorded yet/);
  assert.doesNotMatch(s.md(), /## Tasks/);
  const order = taskOrder([
    { task_id: 'T1', title: 'Build the <page>', owner: 'agentsteam:gabriel', checks: ['pedro', 'Eduardo'], depends_on: [] },
    { task_id: 'T2', title: 'Add the form', owner: 'julia', checks: ['pedro'], depends_on: ['T1'] },
    { task_id: 'T3', title: 'Write the notes', owner: 'julia', checks: [], depends_on: [] },
  ]);
  s.start('w1', 'gabriel', 'lead', order('T1', 'implement', { acceptance_criteria: ['Valid HTML.'] }));
  assert.deepEqual(taskLanes(s.html()), { T1: 'progress', T2: 'backlog', T3: 'ready' });
  assert.match(taskCard(s.html(), 'T2'), /Waits for T1/);
  s.finish('w1', 'lead', { status: 'completed' });
  assert.match(taskCard(s.html(), 'T1'), /Awaiting Pedro &amp; Eduardo/);
  s.start('v1', 'pedro', 'lead', order('T1', 'verify'));
  assert.equal(taskLanes(s.html()).T1, 'testing');
  s.finish('v1', 'lead', { status: 'completed', verdict: 'pass' });
  assert.match(taskCard(s.html(), 'T1'), /2\/3[^]*Awaiting Eduardo/);
  s.start('r1', 'eduardo', 'lead', order('T1', 'review'));
  assert.equal(taskLanes(s.html()).T1, 'review');
  s.finish('r1', 'lead', { status: 'completed', verdict: 'fail', findings: ['Missing <title>.'] });
  assert.equal(taskLanes(s.html()).T1, 'blocked');
  assert.match(taskCard(s.html(), 'T1'), /Review failed/);
  s.start('f1', 'caio', 'lead', order('T1', 'fix'));
  assert.match(taskCard(s.html(), 'T1'), /Rework by Caio/);
  s.finish('f1', 'lead', { status: 'completed' });
  // The earlier pass and failure checked older work, so both checks are due again.
  assert.match(taskCard(s.html(), 'T1'), /1\/3[^]*Awaiting Pedro &amp; Eduardo/);
  s.start('v2', 'pedro', 'lead', order('T1', 'verify'));
  s.finish('v2', 'lead', { status: 'completed', verdict: 'pass' });
  s.start('r2', 'eduardo', 'lead', order('T1', 'review'));
  s.finish('r2', 'lead', { status: 'completed', verdict: 'pass' });
  s.start('w3', 'julia', 'lead', order('T3', 'implement'));
  s.finish('w3', 'lead', { status: 'completed' });
  s.start('map', 'nicolas', 'lead', 'Map the calls.');
  s.finish('map', 'lead', { status: 'completed' });
  let html = s.html();
  assert.deepEqual(taskLanes(html), { T1: 'accepted', T2: 'ready', T3: 'accepted' });
  assert.match(taskCard(html, 'T3'), /Accepted · no check planned/);
  assert.match(html, /1 call from Bruno without a task_id stays on the Kanban\./);
  assert.match(html, /2\/3 plan tasks accepted/);
  assert.match(html, /67%<\/strong>\s*<small class="muted">Plan progress only · not product acceptance/);
  assert.equal(html.match(/<button class="card [^]*?<\/button>/g).length, 9);
  const t1 = html.match(/<template id="task-1-5431">[^]*?<\/template>/)[0];
  assert.match(t1, /Build the &lt;page&gt;[^]*Definition of done · 3\/3[^]*Valid HTML\./);
  assert.match(t1, /\(earlier work\)[^]*\(earlier check\)[^]*\(work\)[^]*\(check\)/);
  const templates = [...html.matchAll(/<template id="(task-[^"]+)">/g)].map(m => m[1]);
  for (const id of taskTargets(html)) assert.ok(templates.includes(id), id);
  const events = [...html.matchAll(/id="(event-[^"]+)"/g)].map(m => m[1]);
  for (const [, id] of html.matchAll(/data-open="([^"]+)"/g)) assert.ok(events.includes(id), id);
  s.finish('lead', undefined, { status: 'completed' });
  html = s.html();
  assert.equal(taskLanes(html).T2, 'blocked');
  assert.match(taskCard(html, 'T2'), /Not dispatched/);
  assert.match(html, /Lead reported completed/);
  const md = s.md();
  assert.match(md, /## Tasks\n\n2 of 3 plan tasks accepted \(67%\)/);
  assert.match(md, /### WO-1 · Bruno · Task lead · Lead reported completed/);
  assert.match(md, /\| \*\*T1\*\* Build the &lt;page&gt; \| Accepted \| Gabriel \| \[x\] Work delivered by Caio<br>\[x\] Verification by Pedro passed<br>\[x\] Review by Eduardo passed \|/);
  assert.match(md, /\| \*\*T2\*\* Add the form \| Blocked or failed \| Julia \| \[ \] Work delivered by Julia \(pending\)[^\n]*Not dispatched/);
  assert.match(md, /## Call details/);
  assert.doesNotMatch(md, /## Task details/);
});

test('blocked work, tasks outside the plan and early dependents are flagged, not accepted', t => {
  const s = session(t);
  s.start('lead', 'bruno');
  const order = taskOrder([
    { task_id: 'T1', title: 'API', owner: 'gabriel', checks: ['pedro', 'eduardo'], depends_on: [] },
    { task_id: 'T2', title: 'UI', owner: 'julia', checks: [], depends_on: ['T1', 'T7'] },
  ]);
  s.start('w2', 'julia', 'lead', order('T2', 'implement'));
  s.finish('w2', 'lead', { status: 'completed' });
  s.start('x', 'gabriel', 'lead', order('T9', 'implement'));
  s.finish('x', 'lead', { status: 'completed' });
  s.start('w1', 'gabriel', 'lead', order('T1', 'fix'));
  s.send('postToolUse', { agentId: 'lead', toolName: 'task', toolCallId: 'w1',
    toolResult: { resultType: 'denied', textResultForLlm: '{"message":"Write permission denied."}' } });
  s.start('v1', 'pedro', 'lead', order('T1', 'verify'));
  s.finish('v1', 'lead', { status: 'completed', verdict: 'pass' });
  s.start('r1', 'eduardo', 'lead', order('T1', 'review'));
  s.finish('r1', 'lead', { status: 'completed', verdict: 'pass' });
  const html = s.html();
  assert.deepEqual(taskLanes(html), { T1: 'blocked', T2: 'accepted', T9: 'blocked' });
  assert.match(taskCard(html, 'T1'), /Work blocked/);
  assert.match(html, /Gabriel: Write permission denied\./);
  assert.match(taskCard(html, 'T9'), /Not in plan/);
  for (const warning of ['Started before T1 was accepted.', 'Depends on T7, which is not in the plan.',
    'This task ID is not in the lead&#39;s published plan.']) assert.ok(html.includes(warning), warning);
  assert.match(html, /1\/3 plan tasks accepted/);
});

test('a blocked parallel check keeps its task blocked and a returned lead leaves pending tasks not accepted', t => {
  const s = session(t);
  s.start('lead', 'bruno');
  const order = taskOrder([
    { task_id: 'T1', title: 'API', owner: 'gabriel', checks: ['pedro', 'eduardo'], depends_on: [] },
    { task_id: 'T2', title: 'Docs', owner: 'julia', checks: ['eduardo'], depends_on: [] },
  ]);
  s.start('w1', 'gabriel', 'lead', order('T1', 'implement'));
  s.finish('w1', 'lead', { status: 'completed' });
  s.start('v1', 'pedro', 'lead', order('T1', 'verify'));
  s.start('r1', 'eduardo', 'lead', order('T1', 'review'));
  s.finish('r1', 'lead', { status: 'completed', verdict: 'pass' });
  assert.match(taskCard(s.html(), 'T1'), /Awaiting Pedro/);
  s.finish('v1', 'lead', { status: 'blocked', blocked_reason: 'No shell access.' });
  assert.match(taskCard(s.html(), 'T1'), /Verification blocked/);
  assert.match(s.html(), /Pedro: check blocked\. No shell access\./);
  s.start('w2', 'julia', 'lead', order('T2', 'implement'));
  s.finish('w2', 'lead', { status: 'completed' });
  s.finish('lead', undefined, { status: 'blocked', blocked_reason: 'Verification needs a shell.' });
  const html = s.html();
  assert.deepEqual(taskLanes(html), { T1: 'blocked', T2: 'blocked' });
  assert.match(taskCard(html, 'T2'), /Not accepted/);
  assert.match(html, /The work order returned before acceptance \(blocked\)\./);
  assert.match(html, /0\/2 plan tasks accepted/);
});

test('early checks and invalid plan entries are not accepted, and task keys survive a plan revision', t => {
  const s = session(t);
  s.start('lead', 'bruno');
  const plan = [
    { task_id: 'T1', title: 'API', owner: 'gabriel', checks: ['pedro'], depends_on: [] },
    { task_id: 'T2', title: 'Self-checked', owner: 'julia', checks: ['julia'], depends_on: [] },
    { task_id: 'T3', title: 'Bad checks', owner: 'julia', checks: 'pedro', depends_on: [] },
  ];
  const order = taskOrder(plan);
  s.start('w1', 'gabriel', 'lead', order('T1', 'implement'));
  s.start('v1', 'pedro', 'lead', order('T1', 'verify'));
  assert.match(taskCard(s.html(), 'T1'), /Gabriel working/);
  s.finish('v1', 'lead', { status: 'completed', verdict: 'pass' });
  s.finish('w1', 'lead', { status: 'completed' });
  let html = s.html();
  assert.match(taskCard(html, 'T1'), /Awaiting Pedro/);
  assert.ok(html.includes('Pedro&#39;s verification started before the latest work returned, so it does not count.'));
  assert.match(html, /\(early check\)/);
  s.start('v1b', 'pedro', 'lead', order('T1', 'verify'));
  s.finish('v1b', 'lead', { status: 'completed', verdict: 'inconclusive' });
  assert.match(taskCard(s.html(), 'T1'), /Verification inconclusive/);
  s.start('v2', 'pedro', 'lead', order('T1', 'verify'));
  s.finish('v2', 'lead', { status: 'completed', verdict: 'pass' });
  for (const id of ['T2', 'T3']) {
    s.start(`w${id}`, 'julia', 'lead', order(id, 'implement'));
    s.finish(`w${id}`, 'lead', { status: 'completed' });
  }
  html = s.html();
  assert.deepEqual(taskLanes(html), { T1: 'accepted', T2: 'blocked', T3: 'blocked' });
  assert.match(html, /verify <small class="muted">\(check\)<\/small> · Inconclusive/);
  assert.match(taskCard(html, 'T2'), /Plan entry invalid/);
  assert.ok(html.includes('The plan lists Julia as both owner and check of this task; a check must be independent.'));
  assert.ok(html.includes('The plan gives this task a checks value that is not a list of IDs.'));
  const key = (page, id) => page.match(new RegExp(`data-task="([^"]+)">\\s*<span class="row"><strong class="tid">${id}<`))[1];
  const before = key(html, 'T3');
  const revised = taskOrder([plan[0], { task_id: 'T1b', title: 'Extra', owner: 'gabriel', checks: [], depends_on: [] }, ...plan.slice(1)]);
  s.start('wT1b', 'gabriel', 'lead', revised('T1b', 'implement'));
  assert.equal(key(s.html(), 'T3'), before);
});

test('conversations in one project share the board with stable numbers and see each other', t => {
  const s = session(t);
  const href = pathToFileURL(path.join(s.dir, 'board.html')).href;
  const plan = [{ task_id: 'T1', title: 'Build', owner: 'gabriel', checks: [], depends_on: [] }];
  s.start('lead', 'bruno', undefined, taskOrder(plan)('T1', 'implement'));
  const other = { sessionId: 'translate', timestamp: 2000 };
  const context = JSON.parse(s.send('sessionStart', { ...other, agentType: 'agentsteam:helena',
    initialPrompt: 'Translate the landing page' })).additionalContext.split('\n');
  assert.equal(context[0], `AgentsTeam board URL: ${href}`);
  assert.equal(context[1], 'This conversation is C2 on the project board.');
  assert.match(context[3], /^- C1 · working · updated [\d: -]+ · prompt: "Search <customers> & \{\{board\}\}"$/);
  assert.equal(context.length, 4);
  s.send('preToolUse', { ...other, toolName: 'task', toolCallId: 'lead2',
    toolArgs: { agent_type: 'agentsteam:bruno', description: 'Task lead2', prompt: taskOrder(plan)('T1', 'implement') } });
  // The client can reuse an agent ID in a different session.
  s.send('subagentStart', { ...other, agentId: 'lead', agentName: 'agentsteam:bruno', parentAgentId: 'translate' });
  s.send('preToolUse', { ...other, agentId: 'lead', toolName: 'task', toolCallId: 'page',
    toolArgs: { agent_type: 'agentsteam:julia', description: 'Translate the page' } });
  s.send('sessionEnd');
  const html = s.html();
  assert.match(html, /2 conversations on this project · 1 working/);
  for (const n of ['1', '2']) assert.ok(html.includes(`data-conv-filter="${n}"`), n);
  assert.match(html, /Search &lt;customers&gt;[^]*Translate the landing page|Translate the landing page[^]*Search &lt;customers&gt;/);
  const cards = html.match(/<button class="card [^]*?<\/button>/g);
  assert.equal(cards.length, 3);
  assert.match(cards.find(c => c.includes('Translate the page')), /data-conv="2"/);
  assert.match(cards.find(c => c.includes('Task lead2')), /data-conv="2"/);
  assert.match(cards.find(c => c.includes('Task lead<')), /data-conv="1"/);
  const keys = taskTargets(html);
  assert.equal(new Set(keys).size, 2);
  for (const id of keys) assert.ok(html.includes(`<template id="${id}">`), id);
  const md = s.md();
  assert.match(md, /## Conversations\n\n- \*\*C1\*\* · main agent · Ended [^\n]*\n- \*\*C2\*\* · main agent · Working [^\n]*Translate the landing page\n/);
  assert.match(md, /### WO-1 · C1 · Main agent · Search [^\n]* · Session ended\n/);
  assert.match(md, /### WO-2 · C2 · Main agent · Translate the landing page · In progress\n/);
  assert.match(md, /- `[\d: -]+` C1 · Session ended\n/);
  const again = JSON.parse(s.send('userPromptSubmitted', { agentType: 'agentsteam:helena', timestamp: 3000 })).additionalContext;
  assert.match(again, /This conversation is C1 on the project board\.\n[^\n]+\n- C2 · working · /);
});

test('the 51st conversation keeps the first accepted task accessible live and after a rebuild', t => {
  const s = session(t);
  const order = taskOrder([{ task_id: 'T1', title: 'Build landing page', owner: 'julia', checks: [], depends_on: [] }]);
  s.start('lead', 'bruno');
  s.start('page', 'julia', 'lead', order('T1', 'implement'));
  s.finish('page', 'lead', { status: 'completed' });
  s.finish('lead', undefined, { status: 'completed' });
  s.send('sessionEnd');
  for (let i = 2; i <= 51; i++) {
    s.send('sessionStart', { sessionId: `chat-${i}`, agentType: 'agentsteam:helena',
      timestamp: 1000 * i, initialPrompt: `Follow-up ${i}` });
  }
  function checkBoard() {
    const html = s.html();
    assert.equal(html.match(/data-conv-filter="\d+"/g)?.length, 51);
    assert.ok(html.includes('data-conv-filter="1"') && html.includes('data-conv-filter="51"'));
    assert.ok(html.includes('WO-1 · C1 · Bruno'));
    assert.deepEqual(taskLanes(html), { T1: 'accepted' });
    const key = taskCard(html, 'T1').match(/data-task="([^"]+)"/)[1];
    const drawer = html.match(new RegExp(`<template id="${key}">[^]*?</template>`))[0];
    assert.match(drawer, /Build landing page/);
    const event = drawer.match(/data-open="([^"]+)"/)[1];
    assert.ok(html.includes(`<li data-conv="1"><button class="event" id="${event}"`));
    assert.match(s.md(), /\*\*C51\*\* [^\n]*Follow-up 51[^]*### WO-1 · C1 · Bruno[^]*Build landing page \| Accepted/);
  }
  checkBoard();
  s.send('render');
  checkBoard();

  // Older installations removed all but 50 roots from the index, not their records.
  const file = path.join(s.dir, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete index.roots['board-test'];
  delete index.n;
  for (const meta of Object.values(index.roots)) delete meta.n;
  fs.writeFileSync(file, JSON.stringify({ ...index, agents: {} }));
  s.send('render');
  checkBoard();
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).roots['board-test'].n, 1);
});

test('an inconclusive probe cannot unlock dependent work until corrected on the same task', t => {
  const s = session(t);
  const order = taskOrder([
    { task_id: 'T0', title: 'Baseline', owner: 'pedro', checks: [], depends_on: [] },
    { task_id: 'T1', title: 'API', owner: 'gabriel', checks: ['pedro'], depends_on: ['T0'] },
  ]);
  s.start('lead', 'bruno');
  s.start('probe', 'pedro', 'lead', order('T0', 'verify'));
  s.finish('probe', 'lead', { status: 'completed', verdict: 'inconclusive' });
  assert.deepEqual(taskLanes(s.html()), { T0: 'blocked', T1: 'backlog' });
  s.start('corrected', 'pedro', 'lead', order('T0', 'verify', { correction: 'Use one executable' }));
  s.finish('corrected', 'lead', { status: 'completed', verdict: 'pass' });
  assert.deepEqual(taskLanes(s.html()), { T0: 'accepted', T1: 'ready' });
  assert.match(s.html(), /Task probe/);
});

test('correcting a verifier probe keeps the implementation and other independent checks', t => {
  const s = session(t);
  const order = taskOrder([{ task_id: 'T1', title: 'Login', owner: 'gabriel', checks: ['eduardo', 'pedro'], depends_on: [] }]);
  s.start('lead', 'bruno');
  s.start('build', 'gabriel', 'lead', order('T1', 'implement'));
  s.finish('build', 'lead', { status: 'completed' });
  s.start('review', 'eduardo', 'lead', order('T1', 'review'));
  s.finish('review', 'lead', { status: 'completed', verdict: 'pass' });
  s.start('probe', 'pedro', 'lead', order('T1', 'verify'));
  s.finish('probe', 'lead', { status: 'completed', verdict: 'inconclusive' });
  assert.equal(taskLanes(s.html()).T1, 'blocked');
  s.start('check', 'pedro', 'lead', order('T1', 'verify', { correction: 'Separate malformed input per API contract' }));
  assert.equal(taskLanes(s.html()).T1, 'testing');
  s.finish('check', 'lead', { status: 'completed', verdict: 'pass' });
  const html = s.html();
  assert.equal(taskLanes(html).T1, 'accepted');
  assert.match(html, /1 of 1 plan tasks accepted · 1 work order/);
  assert.match(html, /verify <small class="muted">\(check\)<\/small> · Inconclusive/);
});

test('a new work order folds the previous blocked plan but keeps its status and tasks', t => {
  const s = session(t);
  const order = taskOrder([{ task_id: 'T1', title: 'Build', owner: 'julia', checks: [], depends_on: [] }]);
  s.start('raf', 'rafael');
  s.start('first', 'bruno', 'raf');
  s.start('w1', 'julia', 'first', order('T1', 'implement'));
  s.finish('w1', 'first', { status: 'blocked' });
  s.finish('first', 'raf', { status: 'blocked' });
  assert.match(s.html(), /<details id="wo-1" open>/);
  s.start('second', 'bruno', 'raf', 'Rafael work order to bruno.\n' + JSON.stringify({
    version: 'rafael.work-order.v1', objective: 'Another demand', workstreams: [{ contact: 'bruno', inputs: ['WO recovery.'] }],
  }));
  s.start('w2', 'julia', 'second', order('T1', 'implement'));
  const html = s.html();
  assert.match(html, /<details id="wo-1">\s*<summary [^]*?WO-1 · Bruno[^]*?Blocked[^]*?0\/1[^]*?<\/summary>[^]*?data-task="task-1-5431"/);
  assert.match(html, /<details id="wo-2" open>/);
  assert.match(html, /0\/2 plan tasks accepted/);
});

test('a marked recovery keeps the WO and both attempts, but counts only fresh work and checks', t => {
  const s = session(t);
  const order = taskOrder([{ task_id: 'T1', title: 'Build', owner: 'julia', checks: ['pedro'], depends_on: [] }]);
  const recovery = 'Rafael work order to bruno.\nWO recovery.\n{"version":"rafael.work-order.v1","workstreams":[{"contact":"bruno"}]}';
  s.start('raf', 'rafael');
  s.start('first', 'bruno', 'raf');
  s.start('w1', 'julia', 'first', order('T1', 'implement'));
  s.finish('w1', 'first', { status: 'blocked' });
  s.finish('first', 'raf', { status: 'blocked' });
  s.start('second', 'bruno', 'raf', recovery);
  s.start('w2', 'julia', 'second', order('T1', 'implement'));
  s.finish('w2', 'second', { status: 'completed' });
  assert.match(s.html(), /Awaiting Pedro/);
  s.start('v2', 'pedro', 'second', order('T1', 'verify'));
  s.finish('v2', 'second', { status: 'completed', verdict: 'pass' });
  s.finish('second', 'raf', { status: 'completed' });
  const html = s.html();
  assert.equal(html.match(/<details id="wo-/g).length, 1);
  assert.match(html, /1 of 1 plan tasks accepted · 1 work order/);
  assert.match(html, /WO-1 · Attempt 1 · 0\/1 tasks accepted[^]*?WO-1 · Attempt 2 \(recovery\) · 1\/1 tasks accepted/);
  assert.match(s.md(), /WO-1 · Attempt 1 · 0\/1 tasks accepted · Task first · Blocked/);
  assert.doesNotMatch(s.md(), /WO-2/);
  s.start('another', 'bruno', 'raf', recovery);
  s.start('other', 'julia', 'another', order('T1', 'implement'));
  assert.match(s.html(), /<details id="wo-2" open>/);
});

test('an objective lists every call Rafael makes and stays open until he reports back', t => {
  const s = session(t);
  s.start('raf', 'rafael', undefined, JSON.stringify({ version: 'helena.briefing.v1', objective: 'Publish the <landing> page',
    acceptance_criteria: ['Page renders offline.', 'Links work.'] }));
  let html = s.html();
  assert.match(html, /<section class="objective panel" data-conv="1" data-active="1">/);
  assert.match(html, /<strong>Now:<\/strong> Rafael is coordinating; no call is running/);
  assert.doesNotMatch(html, /No task plan recorded yet|Team plan tasks/);
  const order = taskOrder([{ task_id: 'T1', title: 'Build page', owner: 'julia', checks: [], depends_on: [] }]);
  s.start('lead', 'bruno', 'raf', 'Build the page.');
  s.start('page', 'julia', 'lead', order('T1', 'implement'));
  s.finish('page', 'lead', { status: 'completed' });
  s.finish('lead', 'raf', { status: 'completed' });
  s.start('critic', 'socrates', 'raf', JSON.stringify({ version: 'rafael.critique.v1', round: 1 }));
  html = s.html();
  // The plan is fully accepted, but the objective is still running a critique.
  assert.match(html, /1 of 1 plan tasks accepted · 1 work order · 1 objective still in progress/);
  assert.match(html, /<strong>Now:<\/strong> Socrates · critique round 1\/3/);
  assert.ok(html.indexOf('class="objective panel"') < html.indexOf('<section class="order sub" data-conv="1"'));
  assert.match(s.md(), /## Objectives\n\n[^\n]*\n\n### Objective 1 · Publish the &lt;landing&gt; page · In progress\n\nNow: Socrates · critique round 1\/3\n\n1\. Bruno · WO-1 · 1\/1 tasks accepted · Task lead · Lead reported completed\n2\. Socrates · critique round 1\/3 · advice, not a plan task · Working\n3\. Report to you · Pending/);
  s.finish('critic', 'raf', { version: 'socrates.report.v1', status: 'completed', assessment: 'no_blocking_findings', round: 1, findings: [] });
  s.finish('raf', undefined, { version: 'rafael.work-order.v1', status: 'dispatched', lead_responses: [
    { contact: 'socrates', delivery: 'completed', summary: 'Round 1/3: no blocking findings.' },
    { contact: 'agentsteam:bruno', delivery: 'completed', summary: 'Page built; T1 accepted.' },
  ] });
  html = s.html();
  const goal = html.match(/<section class="objective panel"[^]*?<\/section>/)[0];
  assert.doesNotMatch(goal, /data-active|<strong>Now:/);
  assert.doesNotMatch(html, /id="progresstext">[^<]*objective/);
  assert.match(goal, /Rafael's record: Page built; T1 accepted\.[^]*Rafael's record: Round 1\/3: no blocking findings\./);
  assert.match(goal, /Report to you<\/strong>\s*<small>Returned at [^<]+<\/small><\/span>\s*<span class="badge row done">[^]*?Reported to you/);
  const drawer = html.match(/<template id="objective-1">[^]*?<\/template>/)[0];
  assert.match(drawer, /Acceptance criteria · 2[^]*Page renders offline\.[^]*Links work\./);
  const templates = [...html.matchAll(/<template id="([^"]+)">/g)].map(m => m[1]);
  for (const id of taskTargets(html)) assert.ok(templates.includes(id), id);
  const md = s.md();
  assert.match(md, /### Objective 1 · Publish the &lt;landing&gt; page · Reported to you\n\n1\. [^\n]*\n   - Rafael's record: Page built; T1 accepted\.\n2\. Socrates · critique round 1\/3 · no\\_blocking\\_findings · 0 findings · advice, not a plan task · Done\n   - Rafael's record: Round 1\/3: no blocking findings\.\n3\. Report to you · Reported to you/);
  assert.match(md, /## Tasks\n\n1 of 1 plan tasks accepted \(100%\)/);
});

test('an objective that reports a blocker shows its reason, and runs without Rafael keep only work orders', t => {
  const s = session(t);
  s.start('raf', 'rafael', undefined, 'Translate the page.');
  s.finish('raf', undefined, { version: 'rafael.work-order.v1', status: 'dispatched', blocked_reason: 'No translator is <installed>.' });
  let html = s.html();
  assert.match(html, /<span class="badge row blocked">[^]*?Reported a blocker/);
  assert.match(html, /data-lane="done"[^]*?Calls returned[^]*?<button class="card blocked"[^]*?Reported a blocker/);
  assert.match(html, /class="objective panel"[^]*?Delivery blocked/);
  assert.match(html, /<div class="alert "><span>No translator is &lt;installed&gt;\.<\/span><\/div>/);
  assert.match(s.md(), /### Objective 1 · Task raf · Reported a blocker\n\nReason: No translator is &lt;installed&gt;\.\n\n1\. Report to you · Reported a blocker/);
  const plain = session(t);
  plain.start('lead', 'bruno');
  plain.start('w', 'julia', 'lead', taskOrder([{ task_id: 'T1', title: 'Page', owner: 'julia', checks: [], depends_on: [] }])('T1', 'implement'));
  html = plain.html();
  assert.doesNotMatch(html, /<section class="objective|<section class="order sub/);
  assert.doesNotMatch(plain.md(), /## Objectives/);
});
test('v2 closure hands Helena the board decision and named contributors', t => {
  for (const fail of [false,true]) {
    const s = session(t);
    const wo = {...delivery('WO-1','bruno','Monthly filter'),
      acceptance_criteria:['REQ-01/AC-01@1 [test] UTC offset'], definition_of_done:['DOD-1@1 [scope] files']};
    const plan = specialistPlan(wo,'gabriel',['pedro','eduardo']);
    const prompt = taskOrder(plan);
    s.start('r','rafael');
    s.start('lead','bruno','r',assignment(wo));
    for (const [name,op] of [['gabriel','implement'],['pedro','verify'],['eduardo','review']]) {
      s.start(name,name,'lead',prompt('WO-1',op,{user_approval:'approved'}));
      if (name==='pedro') {
        for (const [stage,output] of [['identity','ATLAS identity 1 '+'a'.repeat(64)],
          ['cases',fail?'ATLAS result 16/18':'ATLAS case AC-01@1.lower pass\nATLAS result 1/1']]) {
          s.send('postToolUse',{agentId:name, toolName:'bash',toolCallId:'run-'+stage,
            toolArgs:{description:'ATLAS verify WO-1 '+stage},
            toolResult:{structuredContent:{exitCode:0},textResultForLlm:output}});
        }
      }
      s.finish(name,'lead',{version:name+'.report.v1',status:'completed',verdict:'pass'});
    }
    const report = result(wo,plan);
    Object.assign(report.wo_result.acceptance[0],{id:'AC-01@1',kind:'test'});
    Object.assign(report.wo_result.done[0],{id:'DOD-1@1',kind:'scope'});
    s.finish('lead','r',report);
    const reply = s.stop('r','rafael',JSON.stringify({version:'rafael.work-order.v1',status:'dispatched'}));
    assert.match(reply,fail?/NOT ACCEPTED/:/v2 — ACCEPTED/);
    assert.match(reply, /"id":"AC-01@1","status":"pass"/);
    assert.match(reply, /"id":"DOD-1@1","status":"pass"/);
    if (!fail) assert.match(reply, /AC-01@1.lower=pass/);
    assert.match(reply,/implement=gabriel.*verify=pedro.*review=eduardo/);
    assert.equal(taskLanes(s.html())['WO-1'],fail?'blocked':'accepted');
  }
});

test('preflight to closure: automatic scoped QA and recovery across hook processes',t=>{
  const s=session(t,undefined,hook,true);
  fs.writeFileSync(path.join(s.dir,'spec.md'),'original');
  fs.writeFileSync(path.join(s.dir,'code.cjs'),'module.exports=0');
  const wo={...delivery('WO-1','bruno','Change'),reads:['spec.md','code.cjs'],writes:['code.cjs'],
    acceptance_criteria:['REQ-01/AC-01@1 [test] result'],definition_of_done:['DOD-1@1 [scope] spec']};
  const plan=specialistPlan(wo,'gabriel',['pedro','eduardo']);
  const prompt=taskOrder(plan);
  s.start('r','rafael');
  s.start('lead','bruno','r',assignment(wo));
  const key=fs.readdirSync(path.join(s.dir,'.agentsteam','board','qa'))[0];
  const folder=path.join('qa',key);
  const get=()=>JSON.parse(s.read(path.join(folder,'evidence.json')));
  assert.equal(get().baseline.rows.length,2);
  s.start('author','gabriel','lead',prompt('WO-1','implement'));
  fs.writeFileSync(path.join(s.dir,'code.cjs'),'module.exports=1');
  s.finish('author','lead',{version:'gabriel.report.v1',status:'completed'});
  const request=prompt('WO-1','verify',{user_approval:'approved'});
  s.start('p','pedro','lead',request);
  assert.match(s.send('userPromptSubmitted',{agentId:'p',prompt:request}),/evidence.json/);
  const output=execFileSync(process.execPath,['-e',"require('./.agentsteam/board/qa/"+key+"/run.cjs').run({'AC-01@1.ok':()=>require('./code.cjs')===1})"],{cwd:s.dir,encoding:'utf8'});
  s.send('postToolUse',{agentId:'p',toolName:'bash',toolCallId:'check',toolArgs:{description:'ATLAS verify WO-1 suite'},
    toolResult:{structuredContent:{exitCode:0},textResultForLlm:output}});
  s.finish('p','lead',{version:'pedro.report.v1',status:'completed',verdict:'pass'});
  assert.equal(get().history.find(r=>r.role==='pedro').runs[0].cases[0].status,'pass');
  s.start('e','eduardo','lead',prompt('WO-1','review'));
  s.finish('e','lead',{version:'eduardo.report.v1',status:'completed',verdict:'pass'});
  const report=result(wo,plan);
  Object.assign(report.wo_result.acceptance[0],{id:'AC-01@1',kind:'test'});
  Object.assign(report.wo_result.done[0],{id:'DOD-1@1',kind:'scope'});
  s.finish('lead','r',report);
  assert.equal(taskLanes(s.html())['WO-1'],'accepted');
  fs.writeFileSync(path.join(s.dir,'spec.md'),'changed');
  s.send('render');
  assert.equal(taskLanes(s.html())['WO-1'],'blocked');
});
