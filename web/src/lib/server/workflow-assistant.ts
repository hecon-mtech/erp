import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { CareError, text } from './care/input.ts';

import operations from '../../../codemode/operations.json';
import {permittedOperation,allowedWorkspaceMenu,fieldToolSchema,type MenuAccess} from './workspace-chat.ts';
import {catalogCommand,modelCatalog} from './chat-catalog.ts';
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
    view:{type:'string',enum:['actual','plan','compare','eaters']},
    groups:{type:'array',items:{type:'object',additionalProperties:false,
      required:['names','meals','mode','dates','dateQuote'],properties:{
        scope:{type:'string',enum:['named','all']},names:{type:'array',items:{type:'string'}},meals:{type:'array',items:{type:'string',enum:meals}},
        mode:{type:'string',enum:['unspecified','dates','range','recorded']},
        dates:{type:'array',description:'dates는 ISO 날짜 목록, range는 시작·끝, 나머지는 빈 배열',items:{type:'string'}},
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
    care_workspace_correct:'기존 원기록 내용을 사유와 함께 정정.',
    care_workspace_corrections:'기존 원기록의 정정 이력 조회.'
  };
  const tools=permitted.map(t=>{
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
      change:{type:'object',additionalProperties:false,properties:{mode:{type:'string',enum:['new','continue']},dateEvidence:{type:'object',additionalProperties:{type:'string'},description:'날짜·시각 인자별로 마지막 직원 발화에서 날짜를 정한 원문만 인용. 예: {admittedAt:오늘 오전 9시}. 언급이 없으면 해당 날짜 생략.'},clear:{type:'array',items:{type:'string'}}}}
    }}};
  });
  const scope=scopeOption(previous);
  return scope && grants.has('care.read')?[...tools,tool('select_entire_scope','직전 질문의 전체 범위를 선택하는 후속 답변. 이전 업무와 다른 조건을 유지합니다.',{})]:tools;
}

export async function interpretWorkflow(history:Turn[], send:typeof fetch, previous:Workflow|undefined,grants:Set<string>,menus:MenuAccess) {
  const env={...process.env};
  // In local development read the server-side file per turn to support key rotation.
  if(import.meta.env?.DEV) {
    try {Object.assign(env,parseEnv(readFileSync('.env','utf8')));} catch(e) {if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  }
  if(!env.OPENAI_API_KEY)throw new CareError(503,'model_not_configured','서버에 OpenAI API 키가 필요합니다.');
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const instructions=`한국 요양시설 직원의 등록된 업무를 처리하는 도우미입니다. 시설 날짜는 ${today} (Asia/Seoul)입니다.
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
- 날짜별/각 날짜별로/전체 이력은 이전에 명시된 기간을 유지하고, 기간이 없었다면 recorded입니다. 한 날짜를 강요하지 않습니다.
- 대상별로 다른 날짜나 끼니는 각각 독립 group, 공통 조건은 한 group. 변경 요청은 이전 조건에 반영해 전체 조건을 반환하세요.
- 명단 요청만 list_residents. 식사 요청은 제공된 이름을 그대로 compare_meal에 전달하고 누락된 이름/끼니는 빈 배열, 날짜는 unspecified로 전달합니다. 이름 존재 여부와 동명이인은 시설 DB가 확인합니다.
- 월·일만 지정하면 올해, 상대 날짜는 시설 날짜 기준입니다.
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
  const call=await modelCall(tools,instructions);
  if(!tools.some(t=>t.name===call.name))throw new CareError(403,'permission_denied','요청한 업무 도구를 사용할 수 없습니다.');
  let raw=call.args;
  if(call.name==='care_workspace_record'||call.name==='care_workspace_correct'){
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
      raw.values=Object.fromEntries(Object.entries(result.args.values??{}).filter(([k])=>{
        const quote=result.args.evidence?.[k];
        return menu.fields?.some(f=>f.key===k) && typeof quote==='string' && quote.trim() && last.includes(quote);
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
  const merged=operation?mergeIntent(operation,raw,change,previous,allowed,history.at(-1)?.content??''):null;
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
      const dates=g.mode==='recorded'?{mode:'recorded' as const}:g.mode==='range'?{mode:'range' as const,from:g.dates[0],to:g.dates[1]}:{mode:'dates' as const,values:g.dates};
      groups.push({all:g.scope==='all',residents:(g.scope==='all'?[]:g.names??[]).map((v:unknown)=>({name:text(v,'name')})),meals:g.meals,dates});
    }
    return {kind:'lookup' as const,draft:args,args:{groups,view:String(args.view)}};
  }
  throw new CareError(502,'model_response','모델의 조회 조건을 확인할 수 없습니다.');
}
