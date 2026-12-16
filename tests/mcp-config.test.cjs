'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const agentsDir = path.join(root, 'com.github.copilot', 'agents');
const sourceTools = {
  'microsoft-learn': [
    'microsoft_docs_search',
    'microsoft_docs_fetch',
    'microsoft_code_sample_search',
  ],
  'aws-knowledge': [
    'search_documentation',
    'read_documentation',
    'list_regions',
    'get_regional_availability',
  ],
};
const microsoftTools = sourceTools['microsoft-learn'].map(tool => `microsoft-learn/${tool}`);
const awsTools = sourceTools['aws-knowledge'].map(tool => `aws-knowledge/${tool}`);
const expectedGrants = {
  andre: microsoftTools,
  ricardo: awsTools,
  carolina: [...microsoftTools, ...awsTools],
  laura: [...microsoftTools, ...awsTools],
  matheus: [...microsoftTools, ...awsTools],
};

function readProfileTools(profileName) {
  const file = path.join(agentsDir, `${profileName}.agent.md`);
  const content = fs.readFileSync(file, 'utf8');
  const frontmatterEnd = content.indexOf('\n---\n', 4);
  assert.notEqual(frontmatterEnd, -1, `${profileName} profile has closed frontmatter`);
  const frontmatter = content.slice(0, frontmatterEnd);
  const toolsLine = /^tools:\s*(.+)$/m.exec(frontmatter);
  assert.ok(toolsLine, `${profileName} profile declares tools`);
  const tools = JSON.parse(toolsLine[1]);
  const hasDocumentationTool = tools.some(tool =>
    tool.startsWith('microsoft-learn/') || tool.startsWith('aws-knowledge/'));
  if (hasDocumentationTool) {
    assert.match(frontmatter, /^strict-tools-list: true$/m);
  }
  return tools;
}

test('plugin MCP configuration contains only official read-only documentation endpoints', () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'mcp.json'), 'utf8'));
  assert.deepEqual(Object.keys(config).sort(), ['$schema', 'mcpServers'].sort());
  assert.equal(config.$schema, 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
  assert.deepEqual(Object.keys(config.mcpServers).sort(), Object.keys(sourceTools).sort());

  const expectedUrls = {
    'microsoft-learn': 'https://learn.microsoft.com/api/mcp',
    'aws-knowledge': 'https://knowledge-mcp.global.api.aws',
  };
  for (const [serverName, server] of Object.entries(config.mcpServers)) {
    assert.deepEqual(server, {
      type: 'streamable-http',
      url: expectedUrls[serverName],
    });
  }
});

test('documentation MCP tools are restricted to agents with source-dependent roles', () => {
  const actualGrants = [];
  for (const file of fs.readdirSync(agentsDir).filter(name => name.endsWith('.agent.md'))) {
    const profileName = file.slice(0, -'.agent.md'.length);
    for (const tool of readProfileTools(profileName)) {
      if (tool.startsWith('microsoft-learn/') || tool.startsWith('aws-knowledge/')) {
        actualGrants.push(`${profileName}/${tool}`);
      }
    }
  }

  const expected = Object.entries(expectedGrants)
    .flatMap(([profileName, tools]) => tools.map(tool => `${profileName}/${tool}`))
    .sort();
  assert.deepEqual(actualGrants.sort(), expected);
});

test('plugin manifest and marketplace versions stay aligned', () => {
  const plugin = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
  const marketplace = JSON.parse(
    fs.readFileSync(path.join(root, '.github', 'plugin', 'marketplace.json'), 'utf8'),
  );
  const listing = marketplace.plugins.find(item => item.name === plugin.name);

  assert.ok(listing, 'marketplace lists the plugin');
  assert.equal(listing.version, plugin.version);
});
