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
  function start(id, agent, parent) {
    const agentName = `agentsteam:${agent}`;
    send('preToolUse', { agentId: parent, toolName: 'task', toolCallId: id,
      toolArgs: { agent_type: agentName, description: `Task ${id}` } });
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
