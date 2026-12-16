'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const hook = path.resolve(__dirname, '..', 'scripts', 'board.cjs');

function session(t, agent = 'agentsteam:helena') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentsteam test #-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sid = 'board-test';
  const read = file => fs.readFileSync(path.join(dir, file), 'utf8');
  const send = (event, fields = {}) => {
    const input = JSON.stringify({ cwd: dir, sessionId: sid, timestamp: 1000, ...fields });
    const env = { ...process.env, AGENTSTEAM_BOARD: 'on', AGENTSTEAM_BOARD_DIR: dir, COPILOT_HOME: dir };
    const output = execFileSync(process.execPath, [hook, event], { cwd: dir, input, env, encoding: 'utf8' });
    if (event !== 'sessionStart' && event !== 'userPromptSubmitted') assert.equal(output, '');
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
    send('postToolUse', { agentId: parent, toolName: 'task', toolCallId: id,
      toolResult: { resultType: 'success', textResultForLlm: JSON.stringify(report) } });
  }
  return { start, finish, send, initial, dir, html: () => read('board.html'), md: () => read('board.md'),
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
  assert.equal(session(t, 'agentsteam:rafael').initial, '');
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
    workstreams: [
      { contact: 'socrates', assignment: 'Unrelated workstream.' },
      { contact: 'bruno', assignment: 'Build the <header> & menu.', inputs: ['Private context.'],
        deliverables: ['One HTML file.'], acceptance_criteria: ['Keyboard access.', 'Runs offline.'],
        verification: ['Check each link.', { log: 'Private log.' }] },
    ],
  }) + '\n```\nUnrelated prompt text.');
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

function taskOrder(plan) {
  return (task, operation, extra = {}) => JSON.stringify({ version: 'bruno.task.v1', operation, task_id: task, task_plan: plan, ...extra });
}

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
  assert.equal(html.match(/<button class="card [^]*?<\/button>/g).length, 9);
  const t1 = html.match(/<template id="task-1-5431">[^]*?<\/template>/)[0];
  assert.match(t1, /Build the &lt;page&gt;[^]*Definition of done · 3\/3[^]*Valid HTML\./);
  assert.match(t1, /\(earlier work\)[^]*\(earlier check\)[^]*\(work\)[^]*\(check\)/);
  const templates = [...html.matchAll(/<template id="(task-[^"]+)">/g)].map(m => m[1]);
  for (const [, id] of html.matchAll(/data-task="([^"]+)"/g)) assert.ok(templates.includes(id), id);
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
