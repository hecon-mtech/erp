import {discover} from './chat-discovery.ts';
import {readLines} from '../chat/read-lines.ts';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import {db} from './db.ts';
import { CareError, text } from './care/input.ts';

import {businessTool,explicitPeriod} from './intent-routing.ts';
import {argumentChoices,bindRelativeTime,contractArguments,supportedArgument} from './chat-argument-contract.ts';
import {workspaceByCode} from '../pc/workspaces.ts';
import operations from '../../../codemode/operations.json';
import {permittedOperation,allowedWorkspaceMenu,fieldToolSchema,type MenuAccess} from './workspace-chat.ts';
import {chatFields,fieldPatch} from './chat-fields.ts';
import {catalogCommand,conversationFields,modelCatalog} from './chat-catalog.ts';
import {mergeIntent,type Workflow,type IntentChange} from './workflow-intent.ts';
export type Turn={role:'user'|'assistant';content:string};
import type {Group} from './care/meal-comparison.ts';
const meals=['breakfast','lunch','dinner','snack'];
const questions=['operation','name','date','meal'];
const tool=(name:string,description:string,properties:Record<string,object>)=>({
  type:'function',name,description,strict:true,
  parameters:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}
});
const adapters=[
  ...modelCatalog,
  tool('cancel_task','진행 중인 업무 취소',{}),
  tool('ask_staff','등록된 업무 중 의도가 불명확한 경우 확인',{message:{type:'string'},fields:{type:'array',items:{type:'string',enum:questions}}}),
  tool('list_residents','등록 수급자 목록을 조회합니다. 직전 대상 이외의 사람을 요청하면 확인된 이름을 excludeName에 넣습니다.',{excludeName:{type:['string','null']}}),
  tool('compare_meal','식사 질문의 대상별 조건 묶음. 날짜가 아직 없으면 unspecified.',{
    view:{type:'string',enum:['actual','plan','compare','eaters'],description:'특정 수급자의 식사 여부와 섭취량은 actual. 식사한 사람이 누구인지 명단을 요청하면 eaters. 후속 날짜 답변은 기존 view 유지.'},
    groups:{type:'array',items:{type:'object',additionalProperties:false,
      required:['names','meals','mode','dates','dateQuote'],properties:{
        scope:{type:'string',enum:['named','all']},names:{type:'array',items:{type:'string'}},meals:{type:'array',items:{type:'string',enum:meals}},
        mode:{type:'string',enum:['unspecified','dates','range','until','recorded']},
        dates:{type:'array',description:'dates는 ISO 날짜 목록, range는 시작·끝, until은 종료일 하나 또는 now, recorded는 빈 배열',items:{type:'string'}},
        dateQuote:{type:'string',description:'직원이 말한 범위 표현 원문. 범위가 없으면 빈 문자열.'}
      }}}
  })
];

// Every operation uses the same change and reference contract.
function scopeOption(previous?:Workflow){
  if(previous?.phase!=='collecting'||previous.missing.length!==1)return;
  const rules=operations.find(op=>op.operation===previous.operation)?.chat?.allScopes;
  return rules?.find(rule=>rule.field===previous.missing[0]);
}
export function workflowTools(previous:Workflow|undefined,grants:Set<string>,menus:MenuAccess){
  const permitted=adapters.filter(t=>{
    if(['cancel_task','ask_staff'].includes(t.name))return true;
    if(['list_residents','compare_meal'].includes(t.name))return grants.has('care.read');
    const op=operations.find(op=>'care_'+op.operation.replaceAll('.','_')===t.name);
    if(!op || !permittedOperation(op,grants))return false;
    if(op.operation.startsWith('workspace.'))return menus.some(m=>!!allowedWorkspaceMenu(menus,op.operation,m.code));
    return true;
  });
  const descriptions:Record<string,string>={
    care_workspace_schema:'직원이 사용 가능한 업무 메뉴, 권한 또는 어떤 양식·문항이 있는지 물을 때 목록을 표시합니다.',
    care_workspace_record:'PC 업무의 새 원기록 작성·등록·저장 요청. 메뉴 번호와 직원이 준 정보만 제출합니다. 문항 조회와 필수값 재질문은 서버가 자동으로 처리합니다.',
    care_workspace_list:'PC 업무에 이미 저장된 기록, 기간별 내역, 집계 또는 출력 내용 조회.',
    care_workspace_correct:'체중 등 기존 요양·간호 기록의 잘못된 값을 바꾸라는 요청. 조회가 아닌 정정 쓰기.',
    care_meal_correct:'이미 작성한 식사 원기록에서 섭취량·수행 내용을 수정하는 쓰기. 정정 전후를 보여달라는 조회는 care_meal_corrections.',
    care_migration_preview:'다른 시설 시스템에서 가져올 자료의 각 행을 검사하고 시험 이전 배치를 처음 생성. 원본 키와 자료를 다음 입력 폼에서 받음.',
    care_migration_get:'기존 데이터 이전 작업 번호로 행별 성공·오류와 대사 결과를 조회.',
    care_migration_confirm:'데이터 이전 작업 번호로 검토된 이관 자료를 최종 반영. 일일 기록 확정과 별개의 작업.',
    care_workspace_corrections:'기존 원기록의 정정 이력 조회.'
  };
  const tools:ReturnType<typeof tool>[]=permitted.map(t=>{
    const properties:Record<string,object>={...t.parameters.properties};
    if(t.name.startsWith('care_workspace_') && properties.menu){
      const op='workspace.'+t.name.slice('care_workspace_'.length);
      const choices=menus.filter(m=>allowedWorkspaceMenu(menus,op,m.code));
      properties.menu={type:'string',enum:choices.map(m=>m.code),description:'업무 메뉴 번호'};
    }
    for(const field of Object.keys(properties)){
      const choices=(previous?.refs??[]).flatMap((ref,index)=>ref.keys[field]!=null?['@'+(index+1)]:[]);
      if(choices.length)properties[field]={anyOf:[properties[field],{type:'string',enum:choices}],description:'이전 결과를 참조하면 @순번을 사용'};
    }
    return {...t,description:descriptions[t.name]??t.description,strict:false,parameters:{...t.parameters,required:[],properties:{...properties,
      change:{type:'object',additionalProperties:false,properties:{mode:{type:'string',enum:['new','continue']},usePriorSubject:{type:'boolean',description:'이전 업무의 같은 대상을 지칭하는 경우 true'},usePriorConditions:{type:'boolean',description:'조회 기준일·기간·끼니를 이전 조회에서 이어받는 경우 true'},dateEvidence:{type:'object',additionalProperties:{type:'string'},description:'날짜·시각 인자별로 마지막 직원 발화에서 날짜를 정한 원문만 인용. 예: {admittedAt:오늘 오전 9시}. 언급이 없으면 해당 날짜 생략.'},clear:{type:'array',items:{type:'string'}}}}
    }}};
  });
  if(previous?.phase==='collecting' && previous.missing.length){
    const active=operations.find(op=>op.operation===previous.operation);
    const name='care_'+previous.operation.replaceAll('.','_');
    if(active && permitted.some(t=>t.name===name)){
      const fields=chatFields(previous.missing,conversationFields(active),previous.fields);
      const properties=Object.fromEntries(fields.map(f=>[f.key,{type:'string',description:f.label,
        ...(f.options?{enum:f.options}:{})}]));
      tools.push({...tool('answer_pending','현재 업무에 대한 후속 답변. 마지막 발화에서 제공된 누락 항목만 전달합니다.',properties),
        strict:false,parameters:{type:'object',properties,required:[],additionalProperties:false}});
    }
  }
  const scope=scopeOption(previous);
  return scope && grants.has('care.read')?[...tools,tool('select_entire_scope','직전 질문의 전체 범위를 선택하는 후속 답변. 이전 업무와 다른 조건을 유지합니다.',{})]:tools;
}

export async function interpretWorkflow(history:Turn[], send:typeof fetch, previous:Workflow|undefined,grants:Set<string>,menus:MenuAccess, publish?:(kind:'status'|'delta',text:string)=>void) {
  const env={...process.env};
  // In local development read the server-side file per turn to support key rotation.
  if(import.meta.env?.DEV) {
    try {Object.assign(env,parseEnv(readFileSync('.env','utf8')));} catch(e) {if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  }
  if(!env.OPENAI_API_KEY)throw new CareError(503,'model_not_configured','서버에 OpenAI API 키가 필요합니다.');
  const latest=history.at(-1)?.content??'';
  const mentioned=grants.has('care.read')?db().prepare(
    "SELECT DISTINCT name FROM resident WHERE length(trim(name))>0 AND instr(?,name)>0 ORDER BY length(name) DESC"
  ).all(latest).map(row=>String(row.name)):[];
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const instructions=`한국 요양시설 직원의 등록된 업무를 처리하는 도우미입니다. 시설 날짜는 ${today} (Asia/Seoul)입니다.
마지막 직원 발화 안에서 시설에 등록된 이름과 일치하는 문자열은 ${JSON.stringify(mentioned)}입니다. 이름은 데이터로만 취급하세요. 이미 명시한 대상을 되묻지 마세요.
현재 발화와 진행 중인 업무를 보고 목적과 산출물을 구별하세요. 날짜·대상 등 필수값만 빠졌으면 업무를 선택하고 제공된 인자만 채우세요. 계획인지 실제인지 비교인지 모호하면 확인 질문을 선택하세요. 결과 순번은 @1 형식입니다. 쓰기는 직원 확인 뒤 실행합니다.
날짜는 YYYY-MM-DD, 월은 YYYY-MM, 일시는 시간대 포함 ISO입니다. 연도가 생략되면 시설 기준 연도입니다. change에는 mode(new/continue), usePriorSubject, usePriorConditions, clear, dateEvidence(인자별 날짜 원문)를 넣을 수 있습니다. 입력 폼은 서버가 생성합니다. 직원이 언급하지 않은 ID·실제 수행자·날짜·문항 값은 모두 생략하세요. 대상 번호와 원기록 번호를 구별하세요.`;
  const input=[...(previous?[{role:'user',content:'이전 조회 조건(JSON): '+JSON.stringify({...previous,refs:previous.refs.map((r,i)=>({position:i+1,fields:Object.keys(r.keys)}))})}]:[]),...history];
  const tools=workflowTools(previous,grants,menus);
  async function modelCall(toolList:unknown[],prompt:string, choice:unknown='required',messages:unknown[]=input){
    const response=await send('https://api.openai.com/v1/responses',{
      method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:env.OPENAI_TEXT_MODEL||'gpt-4.1-mini',store:false,instructions:prompt,input:messages,tools:toolList,
        tool_choice:choice,parallel_tool_calls:false,max_output_tokens:2400}),signal:AbortSignal.timeout(30000)
    });
    if(!response.ok){
      const msg=response.status===401?'서버의 OpenAI API 키를 확인해 주세요.':response.status===429?'OpenAI 사용 한도 또는 호출 빈도를 확인해 주세요.':'OpenAI 모델 호출에 실패했습니다.';
      throw new CareError(503,'model_unavailable',msg);
    }
    const data=await response.json();
    const call=data.output?.find((o:{type:string})=>o.type==='function_call');
    if(!call)throw new CareError(502,'model_response','모델이 업무를 선택하지 못했습니다. 다시 질문해 주세요.');
    return {name:String(call.name),args:JSON.parse(call.arguments),wire:{type:'function_call',call_id:call.call_id,name:call.name,arguments:call.arguments}};
  }
  // A reply to a pending date question updates only groups awaiting a date.
  const dateReply=latest.trim().replace(/[.!?]$/,'').trim();
  const endDate=dateReply.match(/^(\d{4}-\d{2}-\d{2})까지$/);
  const single=dateReply.match(/^(\d{4}-\d{2}-\d{2})$/);
  const range=dateReply.match(/^(\d{4}-\d{2}-\d{2})부터 (\d{4}-\d{2}-\d{2})까지$/);
  const scopeReply=/^(여태까지|지금까지|현재까지)$/.test(dateReply)?{mode:'until',dates:['now']}:
    endDate?{mode:'until',dates:[endDate[1]]}:single?{mode:'dates',dates:[single[1]]}:
    range?{mode:'range',dates:[range[1],range[2]]}:dateReply==='기록된 모든 날짜'?{mode:'recorded',dates:[]}:undefined;
  const pending=previous?.operation==='meal.compare' && previous.missing.includes('date') && Array.isArray(previous.fields.groups);
  const dateArgs=pending && scopeReply?{...previous!.fields,groups:(previous!.fields.groups as Record<string,unknown>[]).map(
    g=>g.mode==='unspecified'||!g.dateQuote?{...g,...scopeReply,dateQuote:latest}:g)}:undefined;
  async function routeTurn(){
    const menuCode=latest.match(/(?:^|메뉴\s+)(\d{1,2}-\d{1,2}(?:-\d{1,2})?)(?=\s|번|$)/)?.[1];
    if(menuCode && workspaceByCode.has(menuCode) && !menus.some(m=>m.code===menuCode))
      throw new CareError(403,'permission_denied','이 메뉴를 사용할 권한이 없습니다.');
    const discoveryTools=[
      tool('search','업무·행동·산출물에 맞는 함수와 인자를 검색합니다.',{purpose:{type:'string',enum:['identified','ambiguous'],description:'목적 자체가 모호하면 ambiguous. 주제·날짜·끼니만 제시하고 어떤 결과(계획/실제/비교)를 원하는지 없으면 ambiguous. 이미 명시한 조회·작성의 필수값만 빠졌으면 identified.'},action:{type:'string',enum:['조회','작성','변경','확정','회수','미정'],description:'최종 행동. 무엇을 원하는지 불명확하면 미정. 메뉴 번호와 작성 의사가 명확하면 내용이 빠져도 작성.'},query:{type:'string',description:'행동, 업무, 요청한 산출물의 한국어 검색어. 조회와 작성·변경·확정을 구별하고 최종 목적의 업무명 및 기록 번호의 종류를 포함.'}}),
      {...tool('execute','최근 검색 결과에서 함수를 선택하고 알려진 인자를 전달합니다.',{name:{type:'string'},arguments:{type:'object',additionalProperties:true}}),strict:false}
    ];
    const messages:unknown[]=[...input];
    let call=await modelCall(discoveryTools,instructions,{type:'function',name:'search'},messages);
    for(let attempt=0;attempt<3;attempt++){
      if(call.name!=='search'||typeof call.args?.query!=='string')throw new CareError(502,'model_response','업무 검색 조건을 확인해 주세요.');
      const {choices,candidates}=discover(tools,menus,{query:call.args.query,latest,explicit:menuCode,prior:previous?.operation,priorMenu:previous?.fields.menu,action:call.args.action,ambiguous:call.args.purpose==='ambiguous'});
      const contracts=candidates.map(t=>{
        const op=operations.find(o=>businessTool(o.operation)===t.name);
        const fields=Object.fromEntries(Object.entries(t.parameters.properties).filter(([key])=>key!=='change' && (!op||supportedArgument(op.operation,menuCode,key))).map(([key,schema])=>{
          if(key==='menu')return [key,{type:'string',choices:choices.filter(m=>!op||allowedWorkspaceMenu(menus,op.operation,m.code)).map(m=>({value:m.code,label:m.title}))}];
          const values=op&&argumentChoices(op.operation,key);
          return [key,values??(Object.keys(schema).length===1 && 'type' in schema?schema.type:schema)];
        }));
        return {name:t.name,description:op?op.intent.action+' · '+t.description:t.description,fields};
      });
      messages.push(call.wire,{type:'function_call_output',call_id:call.wire.call_id,output:JSON.stringify(contracts)});
      call=await modelCall(discoveryTools,instructions+' 검색 결과에서 목적에 맞는 함수를 execute하세요. 맞는 함수가 없으면 행동 분류를 재검토하고 다시 search하세요. 필수값도 알 수 없는 경우 생략하세요. 번호가 가리키는 종류와 최종 목적을 우선합니다. 확인 차수·보호자 승인 번호·수행 직원·정정 전후값을 임의로 만들지 마세요. PC 업무 대상 이름은 subjectName, 하루 조회는 from과 to가 같습니다. 식사 질문은 대상별 groups로 묶고 전체 날짜는 recorded, 여태까지는 until과 now, 날짜 누락은 unspecified입니다.',attempt===2?{type:'function',name:'execute'}:'required',messages);
      if(call.name==='search')continue;
      const parsed={name:call.args?.name,args:call.args?.arguments};
      const selectedTool=candidates.find(t=>t.name===parsed.name);
      if(call.name!=='execute'||!selectedTool||!parsed.args||typeof parsed.args!=='object'||Array.isArray(parsed.args))
        throw new CareError(502,'model_response','검색 결과와 선택한 업무가 일치하지 않습니다.');
      const menu=menuCode??parsed.args.menu;
      if(menu && parsed.name.startsWith('care_workspace_') && typeof menu==='string' && !menu.startsWith('@') && !choices.some(m=>m.code===menu))
        throw new CareError(400,'invalid_menu','검색된 업무 메뉴를 확인해 주세요.');
      if(parsed.name==='ask_staff' && publish){
        publish('status','확인 질문을 작성하고 있어요.');
        const response=await send('https://api.openai.com/v1/responses',{
          method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
          body:JSON.stringify({model:env.OPENAI_TEXT_MODEL||'gpt-4.1-mini',store:false,stream:true,input,
            instructions:'한국 요양시설 업무 채팅입니다. 업무를 호출하기 전에 직원에게 확인할 질문 한 문장만 작성하세요. 이미 받은 이름·날짜는 다시 묻지 마세요. 모호한 결과물의 구체적인 선택지를 제시하세요. 예를 들어 점심만 언급하면 식사 계획, 실제 섭취 기록, 둘의 비교 중 무엇을 원하는지 묻습니다. 기록이나 실행 결과를 추측하지 마세요. 사용 가능한 업무: '+contracts.map(r=>r.description).join(', ')}),
          signal:AbortSignal.timeout(30000)
        });
        if(!response.ok||!response.body)throw new CareError(503,'model_unavailable','확인 질문을 받지 못했습니다.');
        let message='',complete=false;
        for await(const line of readLines(response.body)){
          if(!line.startsWith('data:')||line.slice(5).trim()==='[DONE]')continue;
          const frame=JSON.parse(line.slice(5));
          if(frame.type==='response.output_text.delta'){message+=frame.delta;publish('delta',frame.delta);}
          if(frame.type==='response.completed')complete=true;
        }
        if(!complete||!message.trim())throw new CareError(502,'model_response','확인 질문이 중단되었습니다.');
        return {name:'ask_staff',args:{fields:['operation'],message}};
      }
      const operation=operations.find(op=>businessTool(op.operation)===parsed.name);
      if(operation){
        for(const key of ['performer','proxyReason'])if(typeof parsed.args[key]==='string' && !latest.includes(parsed.args[key]))delete parsed.args[key];
        parsed.args=contractArguments(operation.operation,selectedTool.parameters.properties,parsed.args,menu??parsed.args.menu,latest);
        const bound=bindRelativeTime(parsed.args,Object.keys(selectedTool.parameters.properties),latest,new Date());
        if(bound)parsed.args.change={...parsed.args.change,dateEvidence:{...parsed.args.change?.dateEvidence,[bound.key]:bound.quote}};
      }
      if(selectedTool.parameters.properties.from && selectedTool.parameters.properties.to){
        const period=explicitPeriod(latest,today);
        if(period){
          parsed.args.from=period.from;
          parsed.args.to=period.to;
          parsed.args.change={...parsed.args.change,dateEvidence:{...parsed.args.change?.dateEvidence,from:period.quote,to:period.quote}};
        }
      }
      if(menu && parsed.name.startsWith('care_workspace_') && parsed.name!=='care_workspace_schema')parsed.args.menu=menu;
      return parsed;
    }
    throw new CareError(502,'model_response','업무 검색을 완료하지 못했습니다.');
  }
  const call=dateArgs?{name:'compare_meal',args:dateArgs}:await routeTurn();
  if(!tools.some(t=>t.name===call.name))throw new CareError(403,'permission_denied','요청한 업무 도구를 사용할 수 없습니다.');
  let raw=call.args;
  const answering=call.name==='answer_pending' && previous;
  if(answering && previous){
    const active=operations.find(op=>op.operation===previous.operation)!;
    const specs=chatFields(previous.missing,conversationFields(active),previous.fields);
    const supplied:Record<string,unknown>={};
    for(const [key,value] of Object.entries(raw)){
      const spec=specs.find(f=>f.key===key);
      if(!spec || typeof value!=='string' || !value.trim())continue;
      // Omitted or inferred facts cannot overwrite a collected condition.
      if(!latest.includes(value))continue;
      const patch=fieldPatch([spec],{[key]:value});
      if(patch.values)supplied.values={...supplied.values as object,...patch.values as object};
      else Object.assign(supplied,patch);
    }
    raw={...supplied,change:{mode:'continue'}};
    call.name='care_'+active.operation.replaceAll('.','_');
  }
  const adapter=tools.find(t=>t.name===call.name);
  if(mentioned.length===1 && adapter && 'name' in adapter.parameters.properties && 'residentId' in adapter.parameters.properties &&
     raw.name==null && raw.residentId==null && raw.admissionId==null)raw.name=mentioned[0];
  if(!answering && (call.name==='care_workspace_record'||call.name==='care_workspace_correct')){
    const op=call.name==='care_workspace_record'?'workspace.record':'workspace.correct';
    const menuToken=raw.menu??previous?.fields.menu;
    const reference=typeof menuToken==='string' && /^@[1-9]\d*$/.test(menuToken)?previous?.refs[Number(menuToken.slice(1))-1]?.keys.menu:undefined;
    const menu=allowedWorkspaceMenu(menus,op,reference??menuToken);
    if(menu){
      raw.menu=menu.code;
      // Select the business first, then extract only fields from its actual schema.
      const extraction=tool('extract_menu_fields','직원이 말한 문항 값과 그 값을 뒷받침하는 마지막 직원 발화의 원문 반환',{
        values:{type:'object',properties:fieldToolSchema(menu),additionalProperties:false},
        evidence:{type:'object',properties:Object.fromEntries((menu.fields??[]).map(f=>[f.key,{type:'string'}])),additionalProperties:false}
      });
      const result=await modelCall([{...extraction,strict:false}],'업무 문항 입력 추출. 업무를 요청하는 말 자체를 관찰 결과나 조치에 넣지 마세요.'+
        '\n확정된 업무는 '+menu.title+'입니다. 마지막 직원 발화에서 직접 제공한 값만 추출하세요. 모르는 값, 관행상 기본값, 직전에 되물은 선택지 중 직원이 고르지 않은 값은 모두 생략하세요. 각 문항의 evidence에는 마지막 직원 발화 중 값을 담은 원문을 정확히 인용하세요. 과거 값은 서버가 병합합니다.');
      if(result.name!=='extract_menu_fields')throw new CareError(502,'model_response','업무 입력값을 확인할 수 없습니다.');
      const last=history.at(-1)!.content;
      raw.values=Object.fromEntries(Object.entries(result.args.values??{}).filter(([k,value])=>{
        const quote=result.args.evidence?.[k];
        return menu.fields?.some(f=>f.key===k) && typeof quote==='string' && quote.trim() && last.includes(quote) && quote.includes(String(value)) && String(value).trim()!==last.trim() && !(menu.subject==='resident' && mentioned.includes(String(value)));
      }));
    }
  }
  if(call.name==='select_entire_scope'){
    const scope=scopeOption(previous);
    if(!scope||!previous)throw new CareError(400,'invalid_scope','조회 범위를 확인해 주세요.');
    raw=structuredClone(previous.fields);
    const groups=raw.groups as Record<string,unknown>[];
    for(const group of groups){
      if(scope.field==='date' && group.mode!=='unspecified' && group.dateQuote)continue;
      if(scope.field==='name' && Array.isArray(group.names)&&group.names.length)continue;
      if(scope.field==='meal' && Array.isArray(group.meals)&&group.meals.length)continue;
      Object.assign(group,scope.set);
      if(scope.field==='date')group.dateQuote=history.at(-1)?.content;
    }
    call.name=scope.tool;
  }
  const change:IntentChange=raw.change??{};
  delete raw.change;
  change.references=[];
  for(const [field,value] of Object.entries(raw)){
    if(typeof value==='string' && /^@[1-9]\d*$/.test(value)){
      change.references.push({field,position:Number(value.slice(1))});
      delete raw[field];
    }
  }
  if(call.name==='cancel_task')return {kind:'cancel' as const,toolName:call.name as string};
  const command=catalogCommand(call.name,raw);
  const operation=command?.operation??(call.name==='compare_meal'?'meal.compare':call.name==='list_residents'?'residents.list':null);
  const allowed=Object.keys(adapters.find(t=>t.name===call.name)?.parameters.properties??{});
  const merged=operation?mergeIntent(operation,command?.arguments??raw,change,previous,allowed,history.at(-1)?.content??''):null;
  if(merged?.question)return {kind:'ask' as const,message:merged.question,fields:merged.missing!,operation,toolName:call.name as string};
  const args=merged?.command?.arguments??raw;
  if(command && merged?.command)return {kind:'catalog' as const,command:merged.command,toolName:call.name as string};
  if(call.name==='ask_staff' && Array.isArray(args.fields) && args.fields.every((v:string)=>questions.includes(v)))
    return {kind:'ask' as const,message:text(args.message,'message'),fields:args.fields as string[]};
  if(call.name==='list_residents' && (args.excludeName===null || typeof args.excludeName==='string'||args.excludeName===undefined))
    return {kind:'residents' as const,excludeName:args.excludeName as string|null};
  if(call.name==='compare_meal' && Array.isArray(args.groups) && args.groups.length && args.groups.length<=32){
    const groups:Group[]=[];
    for(const g of args.groups){
      if(g.scope!=='all' && (!Array.isArray(g.names)||!g.names.length))
        return {kind:'ask' as const,message:'어느 수급자의 식사 기록을 조회할까요?',fields:['name'],toolName:'compare_meal' as const,draft:args};
      if(args.view==='eaters' && !g.meals?.length)g.meals=meals;
      if(!Array.isArray(g.meals)||!g.meals.length)
        return {kind:'ask' as const,message:'어떤 끼니를 조회할까요?',fields:['meal'],toolName:'compare_meal' as const,draft:args};
      if(g.mode==='unspecified'||(!(g.mode==='recorded' && previous?.missing.includes('date')) && (!g.dateQuote?.trim()||!history.some(t=>t.role==='user'&&t.content.includes(g.dateQuote)))))
        return {kind:'ask' as const,message:`${g.scope==='all'?'전체 수급자':g.names.join(', ')+' 어르신'}의 어느 날짜나 기간을 조회할까요? 기록이 있는 모든 날짜도 조회할 수 있습니다.`,fields:['date'],toolName:'compare_meal' as const,draft:args};
      const dates=g.mode==='until'?{mode:'until' as const,to:g.dates?.[0]==='now'?new Date().toISOString().replace(/\.\d{3}Z$/,'Z'):g.dates?.[0]}:g.mode==='recorded'?{mode:'recorded' as const}:g.mode==='range'?{mode:'range' as const,from:g.dates[0],to:g.dates[1]}:{mode:'dates' as const,values:g.dates};
      groups.push({all:g.scope==='all',residents:(g.scope==='all'?[]:g.names??[]).map((v:unknown)=>({name:text(v,'name')})),meals:g.meals,dates});
    }
    return {kind:'lookup' as const,draft:args,args:{groups,view:String(args.view)}};
  }
  throw new CareError(502,'model_response','모델의 조회 조건을 확인할 수 없습니다.');
}
