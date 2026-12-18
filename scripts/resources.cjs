'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Probe an existing entry; do not create test files in a user's project.
function caseSensitive(root) {
  try {
    const entry = fs.readdirSync(root).find(s => /[a-z]/i.test(s));
    if (!entry) return null;
    const other = entry.replace(/[a-z]/i, c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase());
    const first = fs.lstatSync(path.join(root, entry), { bigint: true });
    try {
      const second = fs.lstatSync(path.join(root, other), { bigint: true });
      return first.ino !== second.ino || first.dev !== second.dev;
    } catch (err) {
      if (err.code === 'ENOENT') return true;
      throw err;
    }
  } catch (err) {
    if (['EPERM', 'EACCES', 'ENOENT'].includes(err.code)) return null;
    throw err;
  }
}

function resourceConflict(a, b, sensitive) {
  const logical = value => /^[a-z][\w-]+:/i.test(value);
  const key = value => {
    const normalized = path.posix.normalize(value.replaceAll('\\', '/')).replace(/\/$/, '');
    return sensitive ? normalized : normalized.toLowerCase();
  };
  const overlaps = (write, other) => {
    if (logical(write) || logical(other)) return write === other;
    const x = key(write);
    const y = key(other);
    return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`) || x === '.' || y === '.';
  };
  const writesInto = (source, other) => source.writes.some(w =>
    [...other.writes, ...(other.reads || [])].some(r => overlaps(w, r)));
  return writesInto(a, b) || writesInto(b, a);
}

module.exports = { caseSensitive, resourceConflict };
