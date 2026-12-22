'use strict';

// Self-contained: the hook publishes an identical copy for the verifier.
// No application code runs on import. Tests are supplied only by the verifier.
const fs = require('node:fs');
const path = require('node:path');
const hash = bytes => require('node:crypto').createHash('sha256').update(bytes).digest('hex');

function snapshot(root, files) {
  let bytes = 0;
  const rows = files.map(file => {
    const parts = file.split('/');
    if (!parts.length || parts.some(s => !s || s === '.' || s === '..' || /[\\:\x00-\x1f]/.test(s)) ||
        /^\.(git|agentsteam)(?:\/|$)/i.test(file)) throw Error('Invalid QA target');
    let current = root;
    for (const part of parts) {
      current = path.join(current, part);
      const st = fs.lstatSync(current, {throwIfNoEntry:false});
      if (!st) return { file, bytes:null, sha256:null };
      if (st.isSymbolicLink()) throw Error('QA target is a symbolic link');
    }
    const st = fs.lstatSync(current);
    bytes += st.size;
    if (!st.isFile() || st.nlink !== 1 || bytes > 32*1024*1024) throw Error('Unsafe or oversized QA inventory');
    const data = fs.readFileSync(current);
    return { file, bytes:data.length, sha256:hash(data) };
  });
  const sha256 = hash(rows.map(r => (r.sha256 || 'absent') + '  ' + r.file + '\n').join(''));
  return {rows, sha256};
}

function compare(root, base) {
  const now = snapshot(root, base.initial.rows.map(r=>r.file));
  const changed = now.rows.filter((r,i)=>r.sha256 !== base.initial.rows[i].sha256).map(r=>r.file);
  const unexpected = changed.filter(f=>!base.writes.includes(f));
  // Only names/types at root, not contents of unlisted files or directory trees.
  const rootMatch = listing(root,base.writes) === base.listing;
  return {...now,changed,unexpected,rootMatch,ok:rootMatch && !unexpected.length};
}

function listing(root,writes) {
  return hash(JSON.stringify(fs.readdirSync(root,{withFileTypes:true})
    .filter(d=>!['.agentsteam','.git'].includes(d.name) && !writes.includes(d.name))
    .map(d=>[d.name,d.isFile()?'file':d.isDirectory()?'dir':'other']).sort()));
}

async function run(tests, dir=__dirname, root=process.cwd()) {
  const base = JSON.parse(fs.readFileSync(path.join(dir,'baseline.json'),'utf8'));
  const before = compare(root,base);
  const entries = Object.entries(tests);
  if (!entries.length || entries.length>1000 || entries.some(([id,fn])=>
      !/^(?:AC|DOD)-\d+@[1-9]\d*\.[a-zA-Z0-9_.-]+$/.test(id) || id.length>80 || typeof fn!=='function')) {
    throw Error('Use stable AC-01@1.case or DOD-1@1.case functions');
  }
  const results = [];
  for (const [id,fn] of entries) {
    let status = 'pass';
    try {
      if (await fn() !== true) status='fail';
    } catch { status='fail'; }
    results.push({id,status});
  }
  const after = compare(root,base);
  const passed = results.filter(r=>r.status==='pass').length;
  const stable = before.sha256 === after.sha256 && before.ok && after.ok;
  console.log('ATLAS identity '+after.rows.length+' '+after.sha256);
  for (const r of results) console.log('ATLAS case '+r.id+' '+r.status);
  console.log('ATLAS result '+passed+'/'+entries.length);
  console.log('ATLAS inventory '+before.sha256+' '+after.sha256+' '+(stable?'stable':'changed'));
  if (!stable || passed!==entries.length) process.exitCode=1;
  return {before,after,results};
}

module.exports = {run,snapshot,compare,listing,hash};
if (require.main===module) {
  const base = JSON.parse(fs.readFileSync(path.join(__dirname,'baseline.json'),'utf8'));
  const now = compare(process.cwd(),base);
  console.log(JSON.stringify({initial:base.initial,current:now}));
  console.log('ATLAS identity '+now.rows.length+' '+now.sha256);
  if (!now.ok) process.exitCode=1;
}
