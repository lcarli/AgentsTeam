'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { readCatalog, validate } = require('../scripts/catalog.cjs');

test('the distribution has a consistent role graph, skill grants and JSON examples', () => {
  assert.deepEqual(validate(readCatalog()), []);
});

test('broken links, duplicate IDs, incorrect grants and malformed contracts name the file and field', () => {
  const files = readCatalog();
  const edit = (name, from, to) => {
    const file = files.find(f => f.path.endsWith(name));
    file.text = file.text.replace(from, to);
  };
  edit('bruno.agent.md', '| `nicolas` |', '| `ghost` |');
  edit('nicolas.agent.md', 'name: nicolas', 'name: bruno');
  edit('nicolas.agent.md', ', "skill"', '');
  edit('agentsteam-code-map/SKILL.md', 'Allowed roles: nicolas only', 'Allowed roles: bruno only');
  edit('AGENTS.md', '"WO-3",', '"WO-3"!');
  const errors = validate(files).join('\n');
  assert.match(errors, /bruno\.agent\.md: contacts.*ghost/);
  assert.match(errors, /nicolas\.agent\.md: name.*duplicate/);
  assert.match(errors, /nicolas\.agent\.md: tools.*skill/);
  assert.match(errors, /agentsteam-code-map\/SKILL\.md: description/);
  assert.match(errors, /AGENTS\.md: json/);
});
