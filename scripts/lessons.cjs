'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isUtf8 } = require('node:buffer');

const maxHistory = 64 * 1024;
const baseFields = ['version', 'id', 'revision', 'status', 'destination', 'approval'];
const contentFields = ['source', 'context', 'appliesTo', 'evidence', 'validFrom', 'expires', 'lesson'];
const code = (value, prefix) => typeof value === 'string' && value.startsWith(prefix) && /^[A-Z]-[A-Za-z0-9]{1,32}$/.test(value);
const generic = value => typeof value === 'string' && value.trim() && value.length <= 500 && !/[\x00-\x1f<>@\\/]/.test(value);

function globalMemoryDir() {
  return process.env.AGENTSTEAM_MEMORY_HOME
    ? path.resolve(process.env.AGENTSTEAM_MEMORY_HOME)
    : path.join(os.homedir(), '.agentsteam', 'memory');
}

function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value);
}

function parseLesson(line) {
  let item;
  try {
    item = JSON.parse(line);
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    return null;
  }
  if (item?.version !== 1 || !code(item.id, 'L') || !code(item.approval, 'A') ||
      typeof item.destination !== 'string' || !/^(team|agent):[a-z][a-z-]{0,59}$/.test(item.destination) ||
      !Number.isSafeInteger(item.revision) || item.revision < 1) return null;
  if (item.status === 'revoked') return item.revision > 1 && Object.keys(item).length === baseFields.length ? item : null;
  if (item.status !== 'approved' || Object.keys(item).length !== baseFields.length + contentFields.length ||
      !code(item.source, 'S') || !code(item.evidence, 'E') ||
      ![item.lesson, item.context, item.appliesTo].every(generic) ||
      !date(item.validFrom) || !date(item.expires) || item.expires <= item.validFrom) return null;
  return item;
}

function validPromotion(order, roster) {
  const inputs = order.workstreams[0]?.inputs;
  if (order.user_approval !== 'approved' || order.workstreams.length !== 1 ||
      !Array.isArray(inputs) || inputs.length < 2 || inputs[0] !== `memory_home: ${globalMemoryDir()}` ||
      inputs.some(s => typeof s !== 'string' || /[\r\n]/.test(s))) return false;
  const teams = new Set(Object.values(roster).map(info => info.team));
  const seen = new Set();
  for (let i = 1; i < inputs.length; i++) {
    const match = /^(proposal|reject): ([\w.-]{1,120})$/.exec(inputs[i]);
    if (!match || seen.has(match[2])) return false;
    seen.add(match[2]);
    if (match[1] === 'reject') continue;
    const line = inputs[++i];
    if (!line?.startsWith('- ')) return false;
    const item = parseLesson(line.slice(2));
    if (!item) return false;
    const [kind, id] = item.destination.split(':');
    if (kind === 'team' ? !teams.has(id) : !Object.hasOwn(roster, id)) return false;
  }
  return true;
}

// Never inject a prefix of the history: it might omit a subsequent revocation.
function readLessons(file, destination, limit, today = new Date().toISOString().slice(0, 10)) {
  const unavailable = '[Cross-project lessons unavailable: check format, revisions, file type and size with Tomas.]';
  let history;
  try {
    for (const dir of [path.dirname(path.dirname(file)), path.dirname(file)]) {
      if (!fs.lstatSync(dir).isDirectory()) return unavailable;
    }
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxHistory) return unavailable;
    history = fs.readFileSync(file);
    if (history.length !== stat.size || !isUtf8(history)) return unavailable;
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    if (err.syscall) return unavailable;
    throw err;
  }
  const latest = new Map();
  for (const line of history.toString('utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const item = line.startsWith('- ') && parseLesson(line.slice(2));
    if (!item || item.destination !== destination || item.revision !== (latest.get(item.id)?.revision || 0) + 1) return unavailable;
    latest.delete(item.id);
    latest.set(item.id, item);
  }
  const lines = [];
  for (const item of [...latest.values()].reverse()) {
    if (item.status !== 'approved' || today < item.validFrom || today >= item.expires) continue;
    const line = `- ${JSON.stringify(item)}`;
    if (Buffer.byteLength([...lines, line].join('\n')) > limit - 64) {
      lines.push('[Older active lessons omitted for size.]');
      break;
    }
    lines.push(line);
  }
  return lines.join('\n') || null;
}

module.exports = { globalMemoryDir, validPromotion, readLessons };
