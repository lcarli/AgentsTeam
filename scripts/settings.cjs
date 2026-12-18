'use strict';

const { projectData, ProjectDataError } = require('./history.cjs');
const { properties } = require('./config.schema.json');

function validate(config) {
  if (config?.version !== properties.version.const) return 'version';
  for (const [key, value] of Object.entries(config)) {
    if (!Object.hasOwn(properties, key)) return /^[a-zA-Z]\w{0,39}$/.test(key) ? key : 'unknown property';
    const field = properties[key];
    if (field.enum && !field.enum.includes(value)) return key;
    if (key === 'language' && (typeof value !== 'string' || !new RegExp(field.pattern).test(value))) return key;
    if (key === 'maxParallel' && (!Number.isInteger(value) || value < field.minimum || value > field.maximum)) return key;
    if (field.type === 'boolean' && typeof value !== 'boolean') return key;
    if (key === 'standards') {
      const valid = new RegExp(field.items.pattern);
      if (!Array.isArray(value) || value.length > field.maxItems || new Set(value).size !== value.length ||
          value.some(v => typeof v !== 'string' || v.length > field.items.maxLength || !valid.test(v))) return key;
    }
  }
  return null;
}

function settings(root, env = process.env) {
  let config;
  let issue;
  try {
    config = projectData(root, 'config.json', 16384);
    if (config !== undefined) issue = validate(config);
  } catch (err) {
    if (!(err instanceof ProjectDataError || err instanceof SyntaxError || err.syscall)) throw err;
    issue = 'unreadable, malformed or too large';
  }
  if (issue) return { board: 'off', memory: false, diagnostic: `Invalid .agentsteam/config.json: ${issue}` };
  const off = key => /^(0|off|false|no)$/i.test(env[key] || '');
  return { ...config, board: off('AGENTSTEAM_BOARD') ? 'off' : config?.board ?? 'link',
    memory: !off('AGENTSTEAM_MEMORY') && (config?.memory ?? true) };
}

function settingsContext(root) {
  const data = settings(root);
  if (!data.version && !data.diagnostic) return '';
  return `<agentsteam-settings trust="data">${JSON.stringify(data)}</agentsteam-settings>`;
}

module.exports = { settings, settingsContext };
