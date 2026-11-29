import test from 'node:test';
import assert from 'node:assert/strict';
import {bindRelativeTime,contractArguments} from '../src/lib/server/chat-argument-contract.ts';
const now=new Date('2026-11-29T15:22:34.891Z');
test('a facility day and an event instant have different precision and respect midnight',()=>{
  const day={date:''},event={returnedAt:''};
  bindRelativeTime(day,['menu','date'],'8-2 메뉴 오늘 업무 기록',now);
  assert.equal(day.date,'2026-11-30');
  assert.deepEqual(bindRelativeTime(event,['outingId','returnedAt'],'지금 복귀',now),{key:'returnedAt',quote:'지금'});
  assert.equal(event.returnedAt,'2026-11-30T00:22:34+09:00');
  for(const utterance of ['오늘 말고 어제','오늘부터 내일까지','오늘 오후 3시']){
    /** @type {Record<string,unknown>} */
    const fields={};bindRelativeTime(fields,['date','at'],utterance,now);assert.deepEqual(fields,{});
  }
});
test('model output is bounded by the offered fields, menu capabilities and enum values',()=>{
  const props={menu:{},performer:{},proxyReason:{},kind:{},layout:{}};
  assert.deepEqual(contractArguments('workspace.record',props,{menu:'8-2',performer:'직원',unexpected:4},'8-2'),{menu:'8-2'});
  assert.deepEqual(contractArguments('workspace.record',props,{performer:'staff'},'3-1'),{performer:'staff'});
  assert.deepEqual(contractArguments('admissionFiles.create',props,{kind:'contract'},undefined),{kind:'contract'});
  assert.deepEqual(contractArguments('review.confirmDay',props,{layout:'review.day'},undefined),{});
});
test('an incomplete row or unresolved nested reference returns the whole list to its input form',()=>{
  const props={entries:{items:{required:['admissionId','planItemId','status']}}};
  const row={admissionId:1,planItemId:2,status:'provided'};
  for(const entries of [[row,{...row,admissionId:'@2'}],[{planItemId:2}],[]]){
    assert.deepEqual(contractArguments('batch',props,{entries},undefined),{});
  }
  assert.deepEqual(contractArguments('batch',props,{entries:[row]},undefined),{entries:[row]});
});
test('a model may only supply a declared choice when grounded in the employee request',()=>{
  const props={type:{},category:{}};
  assert.deepEqual(contractArguments('forms.install',props,{type:'basic'},undefined,'새 양식 등록'),{});
  assert.deepEqual(contractArguments('forms.install',props,{type:'basic',category:'fall'},undefined,'낙상 기초 평가 등록'),{type:'basic',category:'fall'});
});
