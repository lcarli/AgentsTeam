'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { reserve, bind, reconcile, receipt, cases } = require('../scripts/integrity.cjs');
const { verificationRun } = require('../scripts/protocol.cjs');

test('WO-1 correction permits inputs only and monotone prerequisites', t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'wo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const order = { id:'WO-1', title:'Original', issues:[], deps:[] };
  const send = (orders, raw) => reserve(dir, { aid:'r', sid:'s', wo:{ activity:'a', orders } }, raw);
  assert.equal(send([order], [{assignment:'Original'}]), null);
  assert.equal(send([order], [{assignment:'Original',inputs:['D1']}]), null);
  assert.match(send([order], [{assignment:'D1'}]), /assignment/);
  assert.match(send([{...order,deps:['WO-1']}],[{assignment:'Original'}]), /cyclic/);
  assert.equal(send([{...order,deps:['WO-2']},{...order,id:'WO-2'}],[{assignment:'Original'},{}]), null);
  assert.match(send([order],[{assignment:'Original'}]), /depends_on/);
});

test('keyed evidence ignores ordering but rejects stale, shifted and duplicate results', () => {
  const texts = ['DOD-1@1 [scope] files', 'DOD-2@1 [review] D1'];
  const scope = {id:'DOD-1@1', kind:'scope', evidence:'inventory',status:'passed'};
  const review = {id:'DOD-2@1', kind:'review', evidence:'date normalization',status:'failed'};
  const match = items => bind(texts,items,'DOD').map(x=>x.status);
  assert.deepEqual(match([review,scope]), ['pass','fail']);
  for (const items of [[review],[scope,scope],[{...scope,id:'DOD-1@2'},review],[{...scope,kind:'review'},review]]) {
    assert.equal(match(items)[0], 'pending');
  }
});

test('zero exit and a larger green suite cannot erase unresolved failures', () => {
  const identity = { stage:'identity', exit:0, sha256:'a'.repeat(64) };
  const result = (id, status) => verificationRun({ toolArgs:{ description:'ATLAS verify WO-1 cases' },
    toolResult:{structuredContent:{exitCode:0},textResultForLlm:'ATLAS case '+id+' '+status+'\nATLAS result '+(status === 'pass' ? 1 : 0)+'/1'} });
  const runs = [identity,result('AC-01@1.lower','fail'),result('new','pass')];
  assert.match(reconcile(runs), /Unresolved/);
  runs.push(result('AC-01@1.lower','pass'));
  assert.equal(reconcile(runs),null);
  assert.match(reconcile([...runs,{...identity,sha256:'b'.repeat(64)}]), /identity/);
  assert.match(reconcile([identity,{exit:0,passed:16,total:18},{exit:0,passed:22,total:22}]), /Incomplete/);
  assert.deepEqual(cases('not an ATLAS case secret pass'),[]);
});

test('receipt retains both authors and blocks conflicting plans even after green reviews', () => {
  const calls = ['implement:gabriel','fix:caio','verify:pedro','review:eduardo'].map(pair => {
    const [op,callee] = pair.split(':');
    return {card:{state:'done',wo:{op},callee,report:{status:'completed'}}};
  });
  const task = {id:'WO-1',contact:'bruno',state:'blocked',label:'Invalid plan',reasons:[],calls};
  const read = () => receipt([{coordinated:true,tasks:[task]}]);
  assert.match(read(), /NOT ACCEPTED.*\n.*implement=gabriel.*fix=caio.*verify=pedro.*review=eduardo/);
  task.state='accepted';
  assert.match(read(), /v2 — ACCEPTED/);
});

test('a user constraint without a REQ does not hide identified requirement coverage', () => {
  const coverage = require('../scripts/trace.cjs').coverage;
  const items = [{ text:'REQ-01/AC-01@1 [test] month', id:'AC-01@1',status:'pass' },
    { text:'AC-3@1 [test] user API',id:'AC-3@1',status:'pass' }];
  const qa={wo:{op:'verify'},callee:'pedro',report:{verdict:'pass'},executions:[
    {stage:'identity',exit:0,sha256:'a'.repeat(64)},
    {stage:'cases',exit:0,passed:1,total:1,cases:[{id:'AC-01@1.lower',status:'pass'}]}]};
  const task={id:'WO-1',strict:true,state:'accepted',acceptance:items,calls:[{card:qa}]};
  const scope=coverage(__dirname,[{coordinated:true,tasks:[task]}]);
  assert.equal(scope.verified,1);
  assert.equal(scope.total,1);
  assert.equal(scope.source,'plan');
});

test('refuse mixed AC and DoD lists before starting a specialist', t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'plan-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const order={id:'WO-1',contact:'bruno',issues:[],deps:[],criteria:['AC-01@1 [test] month','DOD-1@1 [test] boundary'],done:['DOD-1@1 [test] boundary']};
  const record={sid:'s',aid:'r',wo:{id:'WO-1',integrity:'v2',activity:'a',orders:[order]}};
  assert.match(reserve(dir,record),/acceptance_criteria/);
  order.criteria.pop();
  assert.equal(reserve(dir,record),null);
});

test('new verifier call cannot discard failed cases from another call', () => {
  const {reconcileHistory}=require('../scripts/integrity.cjs');
  const qa=(id,status)=>({card:{callee:'pedro',wo:{op:'verify'},executions:[
    {stage:'identity',exit:0,sha256:'a'.repeat(64)},
    {stage:'cases',exit:status==='fail'?1:0,total:1,passed:status==='fail'?0:1,cases:[{id,status}]}]}});
  const calls=[{card:{wo:{op:'implement'}}},qa('AC-01@1.start-offset','fail'),qa('AC-01@1.month_bounds','pass')];
  assert.match(reconcileHistory(calls,['AC-01@1']), /start-offset/);
  calls.push(qa('AC-01@1.start-offset','pass'));
  assert.equal(reconcileHistory(calls,['AC-01@1']),null);
});
