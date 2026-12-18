'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { PLUGIN_ROOT } = require('./roster.cjs');

function readCatalog(root = PLUGIN_ROOT) {
  const agents = 'com.github.copilot/agents';
  const names = ['AGENTS.md',
    ...fs.readdirSync(path.join(root, agents)).filter(n => n.endsWith('.agent.md')).map(n => `${agents}/${n}`),
    ...fs.readdirSync(path.join(root, 'skills'), { withFileTypes: true })
      .filter(d => d.isDirectory()).map(d => `skills/${d.name}/SKILL.md`)];
  return names.map(name => ({ path: name, text: fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n') }));
}

// The distribution uses single-line scalar fields and JSON tool arrays.
function validate(files) {
  const errors = [];
  const agents = new Map();
  const skills = new Map();
  const names = new Set();
  const delegates = new Set(['helena', 'rafael', 'bruno', 'marina', 'victor', 'sofia']);
  const known = /^(read|search|agent|read_agent|execute|edit|web|ask_user|skill|browser\/(openBrowserPage|readPage|runPlaywrightCode|screenshotPage)|(?:microsoft-learn|aws-knowledge)\/[\w-]+)$/;
  for (const { path: file, text } of files) {
    const fail = (field, reason) => errors.push(`${file}: ${field}: ${reason}`);
    for (const [, block] of text.matchAll(/^```json\n([\s\S]*?)^```/gm)) {
      try {
        const parsed = JSON.parse(block);
        if (!parsed || typeof parsed !== 'object') fail('json', 'expected a structured example');
      } catch (err) {
        fail('json', err.message);
      }
    }
    if (file === 'AGENTS.md') continue;
    const header = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1];
    if (!header) { fail('frontmatter', 'missing or unclosed'); continue; }
    const field = key => {
      const values = [...header.matchAll(new RegExp(`^ *${key}: *(.*)$`, 'gm'))];
      if (values.length !== 1 || !values[0][1]) fail(key, 'expected exactly one value');
      return values[0]?.[1].trim().replace(/^["']|["']$/g, '') || '';
    };
    const isSkill = file.endsWith('/SKILL.md');
    const id = isSkill ? file.split('/')[1] : path.basename(file, '.agent.md');
    const name = field('name');
    if (names.has(name)) fail('name', `duplicate ID ${name}`);
    names.add(name);
    if (name !== id || !/^[a-z][a-z0-9-]*$/.test(name)) fail('name', `expected ${id}`);
    const description = field('description');
    if (isSkill) {
      const roles = field('agentsteam-allowed-roles').split(/\s+/);
      const prefix = `AgentsTeam role-restricted skill. Allowed roles: ${roles.join(', ')} only.`;
      if (!description.startsWith(prefix)) fail('description', 'inconsistent Allowed roles');
      if (new Set(roles).size !== roles.length) fail('agentsteam-allowed-roles', 'duplicate role');
      skills.set(id, { fail, roles });
      continue;
    }
    for (const key of ['strict-tools-list', 'include-custom-instructions']) {
      if (field(key) !== 'true') fail(key, 'must be true');
    }
    if (id !== 'helena' && field('user-invocable') !== 'false') fail('user-invocable', 'must be false');
    if (!text.includes('Apply `agentsteam.contract.v1`') || !text.includes('## Memory responsibilities')) {
      fail('contract', 'missing shared policy or memory responsibilities');
    }
    const caller = /invoked only by ([a-z-]+)/i.exec(description)?.[1].toLowerCase();
    const contacts = id === 'helena' ? ['rafael'] :
      [...text.matchAll(/^\| [^|]+ \| `([a-z-]+)` \|/gm)].map(m => m[1]);
    const section = (text.split('## Connected skills')[1] || '').split('\n## ')[0];
    const links = [...section.matchAll(/^- `(agentsteam-[\w-]+)`/gm)].map(m => m[1]);
    let tools;
    try { tools = JSON.parse(field('tools')); } catch { fail('tools', 'expected JSON'); }
    if (!Array.isArray(tools) || !tools.length || tools.some(x => typeof x !== 'string' || !known.test(x))) {
      fail('tools', 'expected a nonempty array of recognized tools');
      tools = [];
    }
    if (tools.includes('skill') !== Boolean(links.length) || (delegates.has(id) && links.length)) fail('tools', 'inconsistent skill access');
    if (tools.includes('agent') !== delegates.has(id) || !!contacts.length !== delegates.has(id)) fail('tools', 'inconsistent delegation access');
    if (tools.includes('ask_user') !== (id === 'helena') || tools.includes('read_agent') !== (id === 'rafael')) fail('tools', 'unexpected interaction or collection grant');
    for (const [field, values] of Object.entries({ tools, contacts, links })) {
      if (new Set(values).size !== values.length) fail(field, 'duplicate entry');
    }
    agents.set(id, { fail, caller, contacts, links });
  }
  for (const [id, { fail, caller, contacts, links }] of agents) {
    if (id !== 'helena' && !agents.get(caller)?.contacts.includes(id)) fail('description', `missing caller link from ${caller}`);
    for (const contact of contacts) {
      if (agents.get(contact)?.caller !== id) fail('contacts', `invalid link to ${contact}`);
    }
    for (const link of links) if (!skills.get(link)?.roles.includes(id)) fail('Connected skills', `missing grant for ${link}`);
  }
  for (const [id, { fail, roles }] of skills) {
    for (const role of roles) if (!agents.get(role)?.links.includes(id)) fail('agentsteam-allowed-roles', `missing link from ${role}`);
  }
  return errors;
}

module.exports = { readCatalog, validate };
