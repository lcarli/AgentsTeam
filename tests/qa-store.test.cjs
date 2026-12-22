'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const store=require('../scripts/qa-store.cjs');
const {verificationRun}=require('../scripts/protocol.cjs');
const {reconcile}=require('../scripts/integrity.cjs');

function setup(t) {
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'qa-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const board=path.join(root,'.agentsteam','board');
  fs.mkdirSync(board,{recursive:true});
  const record={sid:'s',aid:'r',wo:{id:'WO-1',activity:'20261221-test',integrity:'v2',
    orders:[{id:'WO-1',contact:'bruno',reads:['spec.md','code.cjs'],writes:['code.cjs']}]}};
  fs.writeFileSync(path.join(root,'spec.md'),'approved');
  fs.writeFileSync(path.join(root,'code.cjs'),'module.exports=1');
  store.prepare(root,board,record);
  const ref=record.wo.qaRef;
  const dir=path.join(board,'qa',ref.key);
  const execute=tests=> {
    const r=spawnSync(process.execPath,['-e',"require('./.agentsteam/board/qa/"+ref.key+"/run.cjs').run("+tests+")"],{cwd:root,encoding:'utf8'});
    const run=verificationRun({toolArgs:{description:'ATLAS verify WO-1 suite'},toolResult:{
      structuredContent:{exitCode:r.status},textResultForLlm:r.stdout}});
    return {run,exit:r.status};
  };
  return {board,root,record,dir,ref,execute};
}

test('generated runner measures scope and preserves failures and individual cases',t=>{
  const {root,board,record,ref,execute}=setup(t);
  fs.writeFileSync(path.join(root,'code.cjs'),'module.exports=2');
  store.prepare(root,board,record);
  const checked=store.inspect(root,board,ref);
  assert.deepEqual(checked.current.changed,['code.cjs']);
  const ok=execute("{'AC-01@1.api':()=>require('./code.cjs')===2}");
  assert.equal(ok.exit,0);
  assert.equal(reconcile([ok.run],['AC-01@1']),null);
  assert.equal(ok.run.inventory.after,checked.current.sha256);
  const fail=execute("{'AC-01@1.api':()=>false,'AC-02@1.empty':()=>{},'AC-03@1.assert':()=>{throw Error()}}");
  assert.equal(fail.exit,1);
  assert.equal(fail.run.cases.length,3);
  assert.equal(fail.run.passed,0);
  assert.match(reconcile([fail.run]),/failed/);
  const changed=execute("{'AC-01@1.api':()=>{require('node:fs').writeFileSync('code.cjs','changed');return true}}");
  assert.equal(changed.exit,1);
  assert.equal(changed.run.inventory.stable,false);
});

test('baseline cannot be silently replaced on correction and root changes are detected',t=>{
  const {root,board,record,ref,dir}=setup(t);
  fs.writeFileSync(path.join(root,'spec.md'),'modified');
  assert.deepEqual(store.inspect(root,board,ref).current.unexpected,['spec.md']);
  fs.writeFileSync(path.join(root,'new.txt'),'new');
  assert.equal(store.inspect(root,board,ref).current.rootMatch,false);
  fs.writeFileSync(path.join(dir,'baseline.json'),'{}');
  assert.throws(()=>store.prepare(root,board,record));
  assert.throws(()=>store.inspect(root,board,ref));
});

test('another assigned recipient recovers prior cases without any prior report text',t=>{
  const {root,board,record,dir,execute}=setup(t);
  const {run}=execute("{'AC-01@1.api':()=>true}");
  const calls=[{card:{id:'lead',child:'bruno',wo:record.wo}},{card:{id:'q',callee:'pedro',executions:[run]}},
    {card:{id:'later',child:'reader'}}];
  const conversation={orders:[{coordinated:true,activity:record.wo.activity,tasks:[{id:'WO-1',calls}]}]};
  const context=store.refresh(root,board,conversation,{aid:'reader',order:'WO-1',ev:'userPromptSubmitted'});
  assert.match(context,/evidence.json/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'evidence.json'))).history[1].runs[0].cases,run.cases);
  assert.equal(store.refresh(root,board,conversation,{aid:'outsider',order:'WO-1',ev:'userPromptSubmitted'}),'');
});
test('out-of-project targets and symbolic links are rejected',t=>{
  const {root,board,record}=setup(t);
  const item=record.wo.orders[0];
  record.aid='next';
  item.reads=['../outside.md'];
  assert.throws(()=>store.prepare(root,board,record));
  fs.symlinkSync(path.join(root,'spec.md'),path.join(root,'link.md'));
  item.reads=['link.md'];
  assert.throws(()=>store.prepare(root,board,record));
});

test('pre-edit source survives edits and redispatch, excludes read-only files and detects tampering',t=>{
  const {board,root,record,dir,ref}=setup(t);
  fs.writeFileSync(path.join(root,'code.cjs'),'module.exports=2');
  store.prepare(root,board,record);
  const [code,spec]=store.inspect(root,board,ref).base.initial.rows;
  assert.equal(spec.original,undefined);
  const copy=path.join(dir,code.original);
  assert.equal(fs.readFileSync(copy,'utf8'),'module.exports=1');
  fs.writeFileSync(copy,'module.exports=3');
  assert.throws(()=>store.inspect(root,board,ref),/Original source mismatch/);
});

test('redispatch preserves each pre-correction version by content',t=>{
  const {board,root,record,dir}=setup(t);
  const refs=[];
  for(const version of [2,3,2]){
    fs.writeFileSync(path.join(root,'code.cjs'),'module.exports='+version);
    store.prepare(root,board,record);
    refs.push(record.wo.qaRef);
  }
  assert.deepEqual(refs[0],refs[2]);
  for(const [i,ref] of refs.slice(0,2).entries()){
    store.inspect(root,board,ref);
    assert.equal(fs.readFileSync(path.join(dir,ref.revision.rows[0].original),'utf8'),'module.exports='+(i+2));
  }
});
