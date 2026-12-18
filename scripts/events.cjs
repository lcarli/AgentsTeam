'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Only filtered records enter the queue. The ID belongs to this observation,
// not to the client, which may send two different events for the same call.
function capture(dir, record, transcriptRoot, agent) {
  const pending = path.join(dir, 'pending');
  fs.mkdirSync(pending, { recursive: true });
  record.eid = randomUUID();
  const name = `${Date.now()}-${String(process.hrtime.bigint()).padStart(24, '0')}-${record.eid}`;
  const tmp = path.join(pending, `${name}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify({ record, transcriptRoot, agent }), { flag: 'wx', mode: 0o600 });
  fs.renameSync(tmp, path.join(pending, `${name}.json`));
}

function queued(dir) {
  const pending = path.join(dir, 'pending');
  let files;
  try {
    files = fs.readdirSync(pending);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  return files.filter(name => name.endsWith('.json')).sort().map(name => {
    const file = path.join(pending, name);
    const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!entry.record?.eid || !name.endsWith(`-${entry.record.eid}.json`)) throw Error('Invalid pending event');
    return { ...entry, file };
  }).sort((a, b) => a.record.ts - b.record.ts);
}

// A crash may leave a full last line without its newline, or a torn line.
// Preserve the old bytes and keep the next record independently readable.
function append(file, record) {
  const fd = fs.openSync(file, 'a+');
  try {
    const { size } = fs.fstatSync(fd);
    const byte = Buffer.alloc(1);
    if (size) fs.readSync(fd, byte, 0, 1, size - 1);
    fs.writeFileSync(fd, (size && byte[0] !== 10 ? '\n' : '') + JSON.stringify(record) + '\n');
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { capture, queued, append };
