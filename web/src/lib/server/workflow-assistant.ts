import {readLines} from '../chat/read-lines.ts';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import {db} from './db.ts';
import { CareError, text } from './care/input.ts';

import {businessTool,candidateNames,explicitPeriod,matchNumberedTarget,permittedRoutes,type Interpretation} from './intent-routing.ts';
import {argumentChoices,bindRelativeTime,contractArguments,supportedArgument} from './chat-argument-contract.ts';
import {fileNames} from '../pc/admission-files.ts';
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
업무가 식별되면 미완성 인자로 그 업무 함수를 선택하세요. ask_staff는 업무 자체를 식별할 수 없을 때만 선택합니다. name 인자가 있는 대상 업무는 직원이 말한 이름을 그대로 전달하고 필수 인자가 빠져도 업무 도구를 선택하세요. 짧은 후속 답변은 answer_pending으로 직전 missing 항목에 채우고, 업무 전환과 조건 상속은 독립입니다. 같은 대상을 지칭하면 usePriorSubject, 같은 날짜나 조건이면 usePriorConditions를 true로 표시하세요.
최근 대화, 서버의 진행 단계와 missing(직전에 물은 항목), 이전 조건과 결과 목록을 이용해 마지막 발화의 의도를 해석하세요.
현재 업무를 수정하면 change.mode=continue, 독립 업무라면 new. 같은 업무를 이어갈 때 바뀐 필드만 제출하고 지울 필드는 change.clear에 넣으세요. 배열 조건을 수정하면 수정 후 배열을 제출하세요.
"이분", "방금 등록한 분", "두 번째 양식"처럼 이전 결과를 지칭하면 숫자 ID를 생성하지 말고 해당 인자에 "@1", "@2"처럼 결과 순번을 전달하세요. 결과가 없으면 확인하세요.
쓰기 취소는 cancel_task, 다른 조회로 정정하면 해당 조회 도구를 바로 선택하세요. "전부"는 직전에 물은 항목에만 적용하고 함수에서 표현할 수 없는 범위라면 ask_staff로 한계를 설명하세요.
직전에 범위를 물었고 사용자가 전체 범위를 선택하면 select_entire_scope 도구를 사용하세요. 직원이 지정하지 않은 평가일·업무 날짜를 오늘로 채우지 마세요. 이름의 띄어쓰기는 허용합니다. 생략된 조건은 이전 대화에서 명확히 이어질 때만 사용하세요.
매 턴 마지막 직원 메시지의 목적에 따라 도구 하나를 선택합니다. 환자·어르신은 수급자를 뜻합니다.
- 수급자 신규 등록은 care_register를 선택하고 이름이나 생년월일이 없어도 제공된 필드만 전달하세요. 서버가 입력폼을 표시합니다.
- 최종 목적이 작성·시작·생성이라면 create 같은 작성 함수를 선택하세요. 목록의 항목을 지칭했어도 상세 조회로 바꾸지 않습니다. 검토·보여줘·내용만은 조회입니다.
- 다른 업무도 대응하는 care_ 도구가 있으면 선택하세요. 필수값이 부족해도 주어진 값만 전달하고 ID·버전·날짜를 추측하지 마세요. 쓰기는 직원이 내용을 확인한 후 서버에서 실행합니다.
- 식사자를 찾는 질문은 view=eaters, scope=all, 특정 끼니를 지정하지 않으면 모든 끼니입니다. 찾아야 할 결과인 사람 이름을 되묻지 않습니다. 다른 조회도 전원을 명시하면 scope=all입니다.
- 식사 조회는 compare_meal. 무엇을 먹었는지 물으면 actual, 계획대로였는지 물으면 compare. 날짜 생략은 unspecified, 오늘을 가정하지 않습니다.
- 여태까지·지금까지는 until과 [now], 특정 날짜까지는 until과 [종료일]입니다. 시작일은 필요하지 않습니다.
- 날짜별/각 날짜별로/전체 이력은 이전에 명시된 기간을 유지하고, 기간이 없었다면 recorded입니다. 한 날짜를 강요하지 않습니다.
- 대상별로 다른 날짜나 끼니는 각각 독립 group, 공통 조건은 한 group. 변경 요청은 이전 조건에 반영해 전체 조건을 반환하세요.
- 명단 요청만 list_residents. 식사 요청은 제공된 이름을 그대로 compare_meal에 전달하고 누락된 이름/끼니는 빈 배열, 날짜는 unspecified로 전달합니다. 이름 존재 여부와 동명이인은 시설 DB가 확인합니다.
- 날짜 인자는 YYYY-MM-DD, 월 인자는 YYYY-MM, 일시는 시간대가 있는 ISO 형식입니다. 연도 없이 월이나 월·일을 지정하면 시설 날짜의 연도를 사용하세요. 상대 날짜도 시설 날짜 기준입니다.
PC 업무의 기록 작성은 care_workspace_record, 조회·집계·출력은 care_workspace_list, 가능한 메뉴나 문항 목록 요청은 care_workspace_schema입니다. 요청과 일치하는 메뉴를 선택하고 필수 항목이 부족해도 작성 도구를 선택하세요. 메뉴 목록이 이미 제공되어 있고 서버가 해당 메뉴 스키마를 자동 조회하므로 개별 업무 수행 전 목록 조회 단계를 선택할 필요가 없습니다. 수급자·직원 이름은 subjectName으로 전달하세요. 날짜 하루 조회는 from과 to가 같습니다.
이전 PC 메뉴를 이어서 조회하거나 작성하면 change.mode=continue. 새 작업은 mode=new입니다. 아래는 로그인 직원이 접근할 수 있는 PC 메뉴입니다.
${menus.map(m=>m.code+' '+m.title+(m.writable?' (작성·조회)':' (조회)')).join(' / ')}
ask_staff는 자연스러운 한국어 질문 한 문장과 빠진 필드를 반환합니다. 조회 전 기록이나 수치를 지어내지 마세요.`;
  const input=[...(previous?[{role:'user',content:'이전 조회 조건(JSON): '+JSON.stringify({...previous,refs:previous.refs.map((r,i)=>({position:i+1,fields:Object.keys(r.keys)}))})}]:[]),...history];
  const tools=workflowTools(previous,grants,menus);
  async function modelCall(toolList:unknown[],prompt:string){
    const response=await send('https://api.openai.com/v1/responses',{
      method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:env.OPENAI_TEXT_MODEL||'gpt-4.1-mini',store:false,instructions:prompt,input,tools:toolList,
        tool_choice:'required',parallel_tool_calls:false,max_output_tokens:2400}),signal:AbortSignal.timeout(30000)
    });
    if(!response.ok){
      const msg=response.status===401?'서버의 OpenAI API 키를 확인해 주세요.':response.status===429?'OpenAI 사용 한도 또는 호출 빈도를 확인해 주세요.':'OpenAI 모델 호출에 실패했습니다.';
      throw new CareError(503,'model_unavailable',msg);
    }
    const data=await response.json();
    const call=data.output?.find((o:{type:string})=>o.type==='function_call');
    if(!call)throw new CareError(502,'model_response','모델이 업무를 선택하지 못했습니다. 다시 질문해 주세요.');
    return {name:String(call.name),args:JSON.parse(call.arguments)};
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
    const names=tools.map(t=>t.name);
    const routes=permittedRoutes(names);
    const menuCode=latest.match(/(?:^|메뉴\s+)(\d{1,2}-\d{1,2}(?:-\d{1,2})?)(?=\s|번|$)/)?.[1];
    const explicit=menus.find(m=>m.code===menuCode);
    if(menuCode && workspaceByCode.has(menuCode) && !explicit)
      throw new CareError(403,'permission_denied','이 메뉴를 사용할 권한이 없습니다.');
    const options=explicit?routes.filter(r=>r.domain==='PC메뉴' &&
      allowedWorkspaceMenu(menus,r.name.slice(5).replace('_','.'),explicit.code)):routes;
    const dimensions={
      flow:{type:'string',enum:['new','continue','cancel']},
      purpose:{type:'string',enum:['identified','ambiguous'],description:'대상·날짜·주제만 있고 가능한 결과물이 여러 가지면 ambiguous. 직전 질문에 대한 답으로 결과물이 정해졌으면 identified.'},
      objective:{type:['string','null'],enum:[...options.map(r=>r.objective),null],
        description:'직원이 요청한 결과와 일치하는 행동 · 업무 종류 · 산출물. 취소 또는 업무 자체가 모호하면 null.'},
      menu:{type:['string','null'],enum:[...(explicit?[explicit.code]:menus.map(m=>m.code)),null],
        description:'PC 업무의 세부 메뉴 번호. 체중 기록 등 메뉴가 특정된 경우만 선택. 메뉴 검색 또는 다른 업무는 null.'},
      conditions:{type:'array',items:{type:'object',additionalProperties:false,required:['kind','quote'],
        properties:{kind:{type:'string',enum:['대상','날짜','기간','끼니','값','참조']},quote:{type:'string'}}}}
    };
    const classification=await modelCall([tool('structure_intent','직원의 대화 흐름, 최종 행동, 업무 종류와 명시한 조건을 구조화합니다.',dimensions)],
      '마지막 발화에서 요청한 결과물을 식별하세요. 각 선택지는 행동 · 업무 종류 · 산출물이 한 세트입니다. '+
      '무엇을 얻거나 남기려는지, 식별번호가 가리키는 기록 종류와 단위(개별 건·목록·집계·변경 이력), 기존 작업 조회인지 새 작업 시작인지 구분하세요. 명시한 문서·입소 건·이전 작업 번호의 종류를 우선하세요. '+
      '대상이나 날짜 등 필수값 부족은 업무 모호성이 아닙니다. 계획, 실제 기록, 둘의 비교처럼 서로 다른 결과가 가능한데 직원이 주제만 말했으면 purpose=ambiguous, objective=null로 두세요. 확인 질문에 한 답은 앞선 대상과 날짜를 유지하세요. '+
      '취소는 cancel, 업무 자체를 판단할 근거가 없으면 new와 null입니다. 업무가 명확하면 필수값이 없어도 산출물을 고르세요. 같은 업무에 조건을 답하면 continue와 이전 산출물을 고르고, 이전 결과를 참조해 다른 산출물을 요청하면 new입니다. '+
      '직원의 마지막 발화에 있는 조건만 인용하세요. PC메뉴 업무인 경우에만 해당 메뉴를 고르세요. 번호를 명시한 PC 메뉴를 우선하세요. '+
      '업무를 고를 때 기준일 당시의 상태와 여러 시점의 이력, 수급자·업무일의 확정과 번호가 붙은 배치 작업의 확정을 구분하세요. '+
      '접근 가능한 PC 메뉴: '+(explicit?[explicit]:menus).map(m=>m.code+' '+m.title).join(', ')+' 현재 시설 날짜: '+today);
    const structured=classification.args;
    const route=matchNumberedTarget(options.find(r=>r.objective===structured?.objective),options,latest);
    if(classification.name!=='structure_intent'||!structured||!['new','continue','cancel'].includes(structured.flow)||
      !dimensions.objective.enum.includes(structured.objective)||!dimensions.menu.enum.includes(structured.menu)||!Array.isArray(structured.conditions))
      throw new CareError(502,'model_response','업무 해석 결과를 확인할 수 없습니다.');
    const intent:Interpretation={...structured,objective:route?.objective,action:route?.action??'미정',domain:route?.domain??'미정'};
    if((!route || structured.purpose==='ambiguous') && intent.flow!=='cancel')intent.flow='clarify';
    const menu=route?.domain==='PC메뉴'?(explicit?.code??intent.menu??(intent.flow==='continue'?previous?.fields.menu:undefined)):undefined;
    const selected=candidateNames(intent,options,names,previous).filter(name=>
      !menu || !name.startsWith('care_workspace_') || name==='care_workspace_schema' ||
      allowedWorkspaceMenu(menus,name.slice(5).replace('_','.'),menu));

    if(!selected.length)return {name:'ask_staff',args:{fields:['operation'],message:'어떤 업무를 어떻게 처리할지 알려주세요.'}};
    if(intent.flow==='cancel')return {name:'cancel_task',args:{}};
    if(intent.flow==='clarify' && publish){
      publish('status','확인 질문을 작성하고 있어요.');
      const response=await send('https://api.openai.com/v1/responses',{
        method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
        body:JSON.stringify({model:env.OPENAI_TEXT_MODEL||'gpt-4.1-mini',store:false,stream:true,input,
          instructions:'한국 요양시설 업무 채팅입니다. 업무를 호출하기 전에 직원에게 확인할 질문 한 문장만 작성하세요. 이미 받은 이름·날짜는 다시 묻지 마세요. 모호한 결과물의 구체적인 선택지를 제시하세요. 예를 들어 점심만 언급하면 식사 계획, 실제 섭취 기록, 둘의 비교 중 무엇을 원하는지 묻습니다. 기록이나 실행 결과를 추측하지 마세요. 사용 가능한 업무: '+options.map(r=>r.objective).join(', ')}),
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
    publish?.('status','업무에 필요한 입력을 확인하고 있어요.');
    const candidates=tools.filter(t=>selected.includes(t.name)).map(t=>{
      const op=operations.find(o=>businessTool(o.operation)===t.name);
      if(!op)return t;
      const properties=Object.fromEntries(Object.entries(t.parameters.properties)
        .filter(([key])=>supportedArgument(op.operation,menu,key))
        .map(([key,schema])=>{
          const choices=argumentChoices(op.operation,key);
          return [key,choices?{type:'string',enum:choices,description:op.operation==='admissionFiles.create'?JSON.stringify(fileNames):undefined}:schema];
        }));
      return {...t,parameters:{...t.parameters,properties}};
    });
    const conditions=intent.conditions.filter(c=>c && typeof c.quote==='string' && c.quote.trim() && latest.includes(c.quote));
    const parsed=await modelCall(candidates,instructions+'\n해석된 최종 목적과 원문 조건: '+JSON.stringify({...intent,conditions}));
    if(!selected.includes(parsed.name))throw new CareError(502,'model_response','선택한 업무가 해석된 요청과 일치하지 않습니다.');
    const selectedTool=candidates.find(t=>t.name===parsed.name)!;
    const operation=operations.find(op=>businessTool(op.operation)===parsed.name);
    if(operation){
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
    if(previous && (parsed.name.startsWith('care_') || parsed.name==='compare_meal') &&
       parsed.name===businessTool(previous.operation))
      parsed.args.change={...parsed.args.change,mode:intent.flow==='continue'?'continue':'new'};
    if(menu && parsed.name.startsWith('care_workspace_') && parsed.name!=='care_workspace_schema')parsed.args.menu=menu;
    return parsed;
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
      const result=await modelCall([{...extraction,strict:false}],instructions+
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
