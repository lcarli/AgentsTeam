'use strict';

// The stop hook sees the full response before Copilot may replace it with a preview.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const HEADER = /^## (WO-[1-9]\d{0,11})\/(v[1-9]\d{0,5})(?=\s)/;
const FILE = /^(WO-[1-9]\d{0,11})\.(v[1-9]\d{0,5})\.([a-z][a-z-]{0,39})\.([1-9]\d{0,6})\.([a-f0-9]{64})\.txt$/;
const SESSIONS = path.resolve(process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot'), 'session-state');
const sessionPath = SESSIONS.split(path.sep).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(String.raw`[\\/]`);
const PRIVATE_FILE = new RegExp(sessionPath + String.raw`[\\/][\w-]+[\\/]files[\\/]agentsteam[\\/]\w+[\\/][\w.-]+\.txt`, 'gi');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const canonical = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);

// A blocker or summary can quote the receipt even though the board omits private inputs.
function redactReferences(text) {
  return text.replace(PRIVATE_FILE, '[AgentsTeam attachment]');
}

function references(files) {
  if (!Array.isArray(files)) return [];
  return files.filter(file => typeof file === 'string' && path.isAbsolute(file) && FILE.test(path.basename(file))
    && path.basename(path.dirname(path.dirname(file))) === 'agentsteam');
}

function referenceIds(files, wo) {
  return references(files).filter(file => path.basename(file).startsWith(`${wo}.`)).map(file => digest(canonical(file)));
}

function directory(sid, cwd, create) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(sid || '') || !path.isAbsolute(cwd)) throw new Error('Unknown session or project');
  let dir = path.join(SESSIONS, sid);
  if (!fs.lstatSync(dir).isDirectory()) throw new Error('Invalid session directory');
  for (const part of ['files', 'agentsteam', digest(canonical(cwd)).slice(0, 16)]) {
    dir = path.join(dir, part);
    if (create) {
      try {
        fs.mkdirSync(dir, { mode: 0o700 });
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
      }
    }
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('Invalid session directory');
  }
  return dir;
}

function verify(dir, file) {
  const name = path.basename(file);
  const [, wo, revision, author, length, sha256] = FILE.exec(name);
  const target = path.join(dir, name);
  if (canonical(file) !== canonical(target)) throw new Error('Different project or session');
  const info = fs.lstatSync(target);
  const bytes = Number(length);
  if (!info.isFile() || info.nlink !== 1 || info.size !== bytes || digest(fs.readFileSync(target)) !== sha256) {
    throw new Error('File identity mismatch');
  }
  return { id: digest(canonical(target)), wo, revision, author, bytes, sha256 };
}

function describe(ref) {
  return `${ref.wo}/${ref.revision} by ${ref.author}, ${ref.bytes} UTF-8 bytes, SHA-256 ${ref.sha256}`;
}

// A client may still spill the original reply. Reissue only the exact local
// reference, never open the path printed in the client's preview.
function previewContext(sid, cwd, ref) {
  const name = `${ref.wo}.${ref.revision}.${ref.author}.${ref.bytes}.${ref.sha256}.txt`;
  if (!FILE.test(name)) return 'Invalid attachment reference. Do not accept the preview.';
  try {
    const dir = directory(sid, cwd, false);
    const file = path.join(dir, name);
    const checked = verify(dir, file);
    if (checked.id !== ref.id) throw new Error('Reference mismatch');
    return `AgentsTeam attachment: ${describe(checked)}.\n${file}\nFull report in the attachment only. Do not rely on the preview.`;
  } catch (err) {
    return `AgentsTeam could not verify the attachment (${err.code || err.message}). Do not accept the preview.`;
  }
}

function handoff(payload, agent, report) {
  if (!agent || report?.version !== `${agent}.report.v1` || report.status !== 'completed' ||
      (Array.isArray(report.open_questions) && report.open_questions.some(q => q?.blocking))) return;
  const evaluation = agent === 'isabela' && ['compare', 'verify'].includes(report.operation);
  if (!evaluation && (!Array.isArray(report.files_changed) || report.files_changed.length)) return;
  const header = HEADER.exec(payload.response);
  const publish = header && ['analyze', 'design', 'propose'].includes(report.operation) && !report.verdict;
  const files = references(evaluation ? report.evidence : report.files_read);
  if (!publish && !files.length) return;

  try {
    // Nested agents have different sessionId values but the same root transcript.
    const transcript = payload.transcriptPath;
    const sid = transcript && path.basename(path.dirname(transcript));
    if (!sid || canonical(transcript) !== canonical(path.join(SESSIONS, sid, 'events.jsonl'))) throw new Error('Unknown session');
    const dir = directory(sid, payload.cwd, publish);
    const checked = files.map(file => verify(dir, file));
    const receipt = { checked: checked.map(ref => ref.id) };
    const lines = checked.map(ref => `AgentsTeam checked file integrity: ${describe(ref)}.`);
    if (!publish) return { receipt, response: [...lines, payload.response].join('\n') };

    const [, wo, revision] = header;
    const bytes = Buffer.from(payload.response, 'utf8');
    const file = path.join(dir, `${wo}.${revision}.${agent}.${bytes.length}.${digest(bytes)}.txt`);
    try {
      fs.writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    receipt.issued = { ...verify(dir, file), operation: report.operation };
    lines.push(`AgentsTeam attachment: ${describe(receipt.issued)}.`, file);
    const json = JSON.stringify(report);
    if (Buffer.byteLength(json) > 12 * 1024) {
      lines.push('Full report in the attachment only. Resolve it before accepting the work.');
    } else {
      lines.push('```json', json, '```');
    }
    return { receipt, response: lines.join('\n') };
  } catch (err) {
    const reason = `AgentsTeam could not ${publish ? 'publish' : 'verify'} the attachment (${err.code || err.message}). Do not accept a preview or retry the work.`;
    const failure = { version: 'agentsteam.handoff.v1', status: 'blocked', blocked_reason: reason };
    return { failure, response: `Blocker: ${reason}\n\`\`\`json\n${JSON.stringify(failure)}\n\`\`\`` };
  }
}

module.exports = { handoff, referenceIds, previewContext, redactReferences };
