import test from 'node:test';
import assert from 'node:assert/strict';
import {businessTool,candidateNames,permittedRoutes,explicitPeriod} from '../src/lib/server/intent-routing.ts';
import catalog from '../codemode/operations.json' with {type:'json'};

const names=catalog.map(op=>businessTool(op.operation));
const routes=permittedRoutes(names);
test('the action and domain select authorized business functions',()=>{
  for(const op of catalog){
    const intent={...op.intent,flow:/** @type {const} */('new'),conditions:[],menu:null};
    assert.ok(candidateNames(intent,routes,names).includes(businessTool(op.operation)));
  }
  const writeMeal={flow:/** @type {const} */('new'),domain:'식사',action:'작성',conditions:[],menu:null};
  assert.deepEqual(candidateNames(writeMeal,routes,names).sort(),['care_meal_record','care_meal_recordBatch']);
  assert.deepEqual(candidateNames(writeMeal,permittedRoutes(['compare_meal']),['compare_meal']),[]);
});
test('a correction after a lookup keeps the requested action',()=>{
  const intent={flow:/** @type {const} */('continue'),domain:'PC메뉴',action:'변경',conditions:[],menu:'3-1-2'};
  const prior={operation:'workspace.corrections',phase:/** @type {const} */('complete'),fields:{menu:'3-1-2'},missing:[],refs:[]};
  assert.deepEqual(candidateNames(intent,routes,names,prior),['care_workspace_correct']);
});
test('abbreviated end dates share the explicitly specified month and year',()=>{
  assert.deepEqual(explicitPeriod('2025년 11월 1일부터 28일까지','2026-11-29'),
    {from:'2025-11-01',to:'2025-11-28',quote:'2025년 11월 1일부터 28일까지'});
  assert.equal(explicitPeriod('여태까지','2026-11-29'),undefined);
});
test('every published outcome maps to exactly one authorized business tool',()=>{
  for(const route of routes){
    const intent={...route,flow:/** @type {const} */('new'),conditions:[],menu:null};
    assert.deepEqual(candidateNames(intent,routes,names),[route.name]);
    assert.deepEqual(candidateNames(intent,routes.filter(r=>r!==route),names),[]);
  }
});
test('referencing a previous result can request a different outcome within the same domain and action',()=>{
  const route=routes.find(r=>r.name===businessTool('workspace.corrections'));
  assert.ok(route);
  const prior={operation:'workspace.list',phase:/** @type {const} */('complete'),fields:{menu:'3-1-2'},missing:[],refs:[]};
  assert.deepEqual(candidateNames({...route,flow:'continue',conditions:[],menu:'3-1-2'},routes,names,prior),[route.name]);
});
test('a numbered direct object constrains the target of an action within authorized routes',async()=>{
  const {matchNumberedTarget,numberedTarget}=await import('../src/lib/server/intent-routing.ts');
  const daily=routes.find(r=>r.name===businessTool('review.confirmDay'));
  const migration=routes.find(r=>r.name===businessTool('migration.confirm'));
  assert.ok(daily);assert.ok(migration);
  assert.equal(matchNumberedTarget(daily,routes,'검토한 이전 작업 27번을 확정하자.'),migration);
  assert.equal(matchNumberedTarget(daily,[daily],'이전 작업 27번을 확정하자.'),undefined);
  assert.equal(numberedTarget('평가 5번을 참고해서 계획을 확정해'),undefined);
});
