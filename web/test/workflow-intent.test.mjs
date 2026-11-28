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
