'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const hook = path.resolve(__dirname, '..', 'scripts', 'board.cjs');

function session(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentsteam-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sid = 'board-test';
  const read = file => fs.readFileSync(path.join(dir, file), 'utf8');
  const send = (event, fields = {}) => {
    const input = JSON.stringify({ cwd: dir, sessionId: sid, timestamp: 1000, ...fields });
    const env = { ...process.env, AGENTSTEAM_BOARD: 'on', AGENTSTEAM_BOARD_DIR: dir, COPILOT_HOME: dir };
    assert.equal(execFileSync(process.execPath, [hook, event], { cwd: dir, input, env, encoding: 'utf8' }), '');
  };
  send('sessionStart', { agentType: 'agentsteam:helena', initialPrompt: 'Search <customers> & {{board}}' });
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
  return { start, finish, send, html: () => read('board.html'), md: () => read('board.md') };
}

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
