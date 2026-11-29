import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeIntent,resultReferences} from '../src/lib/server/workflow-intent.ts';
import {conversation} from '../src/lib/server/workflow-session.ts';

test('result order and key types survive an operation switch',()=>{
  const refs=resultReferences('forms.list',[{id:91},{id:72}],{});
  /** @type {import('../src/lib/server/workflow-intent.ts').Workflow} */
  const prior={operation:'forms.list',phase:'complete',fields:{},missing:[],refs};
  const ref={field:'templateVersionId',position:2};
  /** @param {typeof prior|undefined} state */
  const run=(state)=>mergeIntent('assessment.create',{}, {references:[ref]},state,['templateVersionId'],'두 번째');
  assert.deepEqual(run(prior).command?.arguments,{templateVersionId:72});
  assert.ok(run(undefined).question);
  assert.ok(run({...prior,refs:resultReferences('register',{residentId:72},{})}).question);
  assert.equal(resultReferences('forms.get',{id:91,items:[{id:1}]},{})[0].keys.templateVersionId,91);
});

test('a clarification updates pending fields and a new task starts empty',()=>{
  /** @type {import('../src/lib/server/workflow-intent.ts').Workflow} */
  const prior={operation:'admit',phase:'collecting',fields:{residentId:15},missing:['admittedAt'],refs:[]};
  /** @param {'new'|'continue'} mode */
  const run=(mode)=>mergeIntent('admit',{admittedAt:'2026-11-28T09:00:00+09:00'},{mode},prior,['residentId','admittedAt'],'오늘 오전 9시').command?.arguments;
  assert.equal(run('continue')?.residentId,15);
  assert.equal(run('new')?.residentId,undefined);
});

test('another session and a discarded review cannot resolve the saved token',()=>{
  const token=conversation('a',undefined).save({command:{operation:'register',arguments:{name:'예시'}}});
  assert.equal(conversation('b',token).state,undefined);
  conversation('b',token).discard();
  assert.ok(conversation('a',token).state);
  conversation('a',token).discard();
  assert.equal(conversation('a',token).state,undefined);
});

test('changing the named subject drops bound IDs but keeps the requested date',()=>{
  /** @type {import('../src/lib/server/workflow-intent.ts').Workflow} */
  const prior={operation:'plan.create',fields:{name:'예시가람',residentId:1,admissionId:1,
    assessmentIds:[7],effectiveFrom:'2026-11-14'},phase:'collecting',missing:[],refs:[]};
  const allowed=['name','residentId','admissionId','effectiveFrom','assessmentIds'];
  const changed=mergeIntent('plan.create',{name:'예시나래'},{mode:'continue'},prior,allowed,'예시나래로 변경');
  assert.deepEqual(changed.command?.arguments,{name:'예시나래',effectiveFrom:'2026-11-14'});
  const fresh=mergeIntent('plan.create',{name:'예시나래'},{mode:'new'},prior,allowed,'새로 작성');
  assert.deepEqual(fresh.command?.arguments,{name:'예시나래'});
});

test('a new read about the same resident and day accepts a repeated model date',()=>{
  /** @type {import('../src/lib/server/workflow-intent.ts').Workflow} */
  const prior={operation:'plan.effective',fields:{admissionId:1,residentId:8,name:'예시가람',date:'2026-11-14'},phase:'complete',missing:[],refs:[]};
  const result=mergeIntent('review.day',{date:'2026-11-14'},{mode:'new'},prior,['name','residentId','date'],'그분 같은 날의 하루 기록도');
  assert.deepEqual(result.command?.arguments,{name:'예시가람',residentId:8,date:'2026-11-14'});
});
