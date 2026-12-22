'use strict';

const path = require('node:path');
const fs = require('node:fs');
const {hash,snapshot,compare,listing} = require('./qa-runner.cjs');
const {localData,writeAtomic,withLock} = require('./history.cjs');

function location(board,key,create=false) {
  if (!/^[0-9a-f]{24}$/.test(key)) throw Error('Invalid reference');
  let dir=board;
  for (const part of ['qa',key]) {
    dir=path.join(dir,part);
    if(create) {
      try {fs.mkdirSync(dir,{mode:0o700});} catch(e) {if(e.code!=='EEXIST') throw e;}
    }
    if (!fs.lstatSync(dir).isDirectory()) throw Error('Invalid evidence directory');
  }
  return dir;
}

function retain(root,dir,writes,rows,first) {
  // Retain bounded source for a textual diff without Git. Never execute it.
  for (const [index,row] of rows.entries()) {
    if (!writes.includes(row.file) || !row.sha256 || row.bytes>512*1024 ||
        !/\.(?:[cm]?[jt]sx?|py|java|cs|go|rs|rb|php|swift|kt|c|cpp|h)$/i.test(row.file)) continue;
    const bytes=fs.readFileSync(path.join(root,row.file));
    if (hash(bytes)!==row.sha256) throw Error('Source changed before capture');
    if (bytes.includes(0) || !Buffer.from(bytes.toString()).equals(bytes)) continue;
    row.original=first ? 'original-'+index+'.txt' : 'revision-'+index+'-'+row.sha256+'.txt';
    if (!first && fs.lstatSync(path.join(dir,row.original),{throwIfNoEntry:false})) {
      checkSource(dir,row,index,first);
      continue;
    }
    fs.writeFileSync(path.join(dir,row.original),bytes,{flag:'wx',mode:0o600});
  }
}

function checkSource(dir,row,index,first) {
    if (!row.original) return;
    if (row.original!==(first ? 'original-'+index+'.txt' : 'revision-'+index+'-'+row.sha256+'.txt')) throw Error('Invalid original name');
    const source=path.join(dir,row.original);
    const st=fs.lstatSync(source);
    if (!st.isFile() || st.nlink!==1 || st.size!==row.bytes || hash(fs.readFileSync(source))!==row.sha256)
      throw Error('Original source mismatch');
  }

function prepare(root,board,record) {
  const wo=record.wo, item=wo.orders.find(o=>o.id===wo.id);
  if (wo.integrity!=='v2' || item?.contact!=='bruno' || !item.writes.length) return;
  const normalize=f=>path.relative(root,path.resolve(root,f)).split(path.sep).join('/');
  const writes=item.writes.map(normalize);
  const files=[...new Set([...writes,...item.reads.map(normalize)])].sort();
  // File-based orders only. Do not expand logical resources, directories or globs.
  if (!files.length || files.length>100 || files.some(f=> !path.extname(f) || /[*?<>|]/.test(f))) return;
  const key=hash(JSON.stringify([record.sid,record.aid,wo.activity,wo.id])).slice(0,24);
  const dir=location(board,key,true);
  let ready=false;
  withLock(dir,()=>{
    let base=localData(dir,'baseline.json');
    if (!base) {
      if (fs.existsSync(path.join(dir,'run.cjs'))) throw Error('Baseline missing');
      base={version:1,wo:wo.id,writes,initial:snapshot(root,files),listing:listing(root,writes)};
      retain(root,dir,writes,base.initial.rows,true);
      writeAtomic(path.join(dir,'baseline.json'),JSON.stringify(base));
    }
    if (JSON.stringify(base.initial.rows.map(r=>r.file))!==JSON.stringify(files) ||
        JSON.stringify(base.writes)!==JSON.stringify(writes)) throw Error('Scope mismatch');
    const runner=path.join(dir,'run.cjs');
    const seal=path.join(dir,'seal');
    const digest=hash(JSON.stringify(base));
    if (!fs.existsSync(seal) && !fs.existsSync(runner)) fs.writeFileSync(seal,digest,{flag:'wx',mode:0o600});
    if (!fs.lstatSync(seal).isFile() || fs.readFileSync(seal,'utf8')!==digest) throw Error('Baseline changed');
    if (!fs.existsSync(runner)) fs.copyFileSync(path.join(__dirname,'qa-runner.cjs'),runner,fs.constants.COPYFILE_EXCL);
    verifyRunner(dir);
    const revision=snapshot(root,files);
    if (revision.sha256!==base.initial.sha256) retain(root,dir,writes,revision.rows,false);
    wo.qaRef={key,revision:revision.sha256===base.initial.sha256 ? undefined : revision,initial:base.initial.sha256,seal:hash(JSON.stringify(base))};
    ready=true;
  });
  if (!ready) throw Error('Evidence lock missing');
}

function verifyRunner(dir) {
  const file=path.join(dir,'run.cjs');
  const st=fs.lstatSync(file);
  if (!st.isFile() || st.nlink!==1 || st.size>65536 ||
      !fs.readFileSync(file).equals(fs.readFileSync(path.join(__dirname,'qa-runner.cjs')))) throw Error('Invalid QA helper');
}

function inspect(root,board,ref) {
  const dir=location(board,ref.key);
  verifyRunner(dir);
  const base=localData(dir,'baseline.json');
  if (!base || hash(JSON.stringify(base))!==ref.seal || base.initial.sha256!==ref.initial ||
      snapshotDigest(base.initial.rows)!==ref.initial) throw Error('Baseline mismatch');
  base.initial.rows.forEach((r,i)=>checkSource(dir,r,i,true));
  ref.revision?.rows.forEach((r,i)=>checkSource(dir,r,i,false));
  return {base,current:compare(root,base),dir};
}

function snapshotDigest(rows) {
  return hash(rows.map(r=>(r.sha256||'absent')+'  '+r.file+'\n').join(''));
}

// Rebuild from linked calls only. A missing current report never erases prior evidence.
function refresh(root,board,conversation,record) {
  if (!conversation) return;
  const contexts=[];
  for (const order of conversation.orders.filter(o=>o.coordinated)) for (const task of order.tasks) {
    const calls=task.calls.map(c=>c.card);
    const ref=calls.find(c=>c.wo?.qaRef)?.wo.qaRef;
    if (!ref) continue;
    const participant=record.aid && (order.caller===record.aid ||
      calls.some(c=>c.child===record.aid || c.caller===record.aid));
    if (!participant && record.ev!=='subagentStop') continue;
    try {
      const {base,current,dir}=inspect(root,board,ref);
      const revisions=[];
      for (const c of calls) {
        const prior=c.wo?.qaRef?.revision;
        if (!prior || c.wo.qaRef.key!==ref.key) continue;
        prior.rows.forEach((r,i)=>checkSource(dir,r,i,false));
        revisions.push({call:c.id,...prior});
      }
      const history=calls.map(c=>({call:c.id,role:c.callee,operation:c.wo?.op,status:c.report?.status,
        verdict:c.report?.verdict,runs:c.executions,obligations:c.report?.result?.acceptance,
        done:c.report?.result?.done,limitations:c.report?.reasons}));
      const evidence={version:1,activity:order.activity,wo:task.id,baseline:base.initial,revisions,current,history};
      writeAtomic(path.join(dir,'evidence.json'),JSON.stringify(evidence,null,2));
      const relative=path.relative(root,dir).split(path.sep).join('/');
      if (participant && !relative.startsWith('..') && record.ev==='userPromptSubmitted' && record.order===task.id) {
        contexts.push('ATLAS QA data for '+task.id+': '+relative+'/evidence.json. Use '+relative+'/run.cjs. '+
          'Initial SHA-256 '+ref.initial+'. Scope '+(current.ok?'unchanged outside declared writes':'changed')+'.');
      }
    } catch { if(participant) contexts.push('ATLAS QA evidence unavailable for '+task.id); }
  }
  return contexts.join('\n');
}
module.exports={prepare,inspect,refresh};
