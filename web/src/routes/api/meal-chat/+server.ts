import {fileStages} from '#lib/pc/admission-files.ts';
import {json,type RequestHandler} from '@sveltejs/kit';
import {interpretWorkflow,type Turn} from '#lib/server/workflow-assistant.ts';
import {CareError} from '#lib/server/care/input.ts';

import {conversation,type RequestArgs} from '#lib/server/workflow-session.ts';
import {sessionStaff} from '#lib/server/db.ts';
import {randomUUID} from 'node:crypto';
import {catalogTools,conversationFields,type Command} from '#lib/server/chat-catalog.ts';
import {permittedOperation,permittedMenus,allowedWorkspaceMenu,workspaceReview} from '#lib/server/workspace-chat.ts';
import {permissionSet} from '#lib/server/pc/access.ts';
import {requirePermission} from '#lib/server/care/permissions.ts';
import {authenticatedStaff,testCookie} from '#lib/server/staff-session.ts';

import {reportSections} from '#lib/server/chat-report.ts';
import {presentCommand} from '#lib/server/chat-presentation.ts';
import {resultReferences,type Workflow} from '#lib/server/workflow-intent.ts';

import {chatFields,inputFormFields,fieldPatch,isInstant,temporalReply} from '#lib/server/chat-fields.ts';
import {instant} from '#lib/server/care/input.ts';
import {resolveSubject} from '#lib/server/workflow-subject.ts';
import {reviewRoom} from '#lib/server/care/room-review.ts';
import {reviewDischarge} from '#lib/server/care/discharge-review.ts';

const labels:Record<string,string>={breakfast:'아침',lunch:'점심',dinner:'저녁',snack:'간식'};
type Publish=(kind:'status'|'delta',text:string)=>void;
async function handleChat(event:Parameters<RequestHandler>[0],publish?:Publish){
  const usedTools:string[]=[];
  let activeOperation:string|null=null;
  let reviewClosed=false;
  const reply=(body:unknown,status=200)=>json(body,{status,headers:{'cache-control':'no-store','x-mtech-tools':usedTools.join(', '),'x-mtech-review-closed':String(reviewClosed)}});
  try {
    const origin=event.request.headers.get('origin');
    if(origin && origin!==event.url.origin)throw new CareError(403,'origin_denied','다른 출처의 요청입니다.');
    if(event.request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new CareError(415,'json_required','JSON 본문이 필요합니다.');
    const input=await event.request.json().catch(()=>null);
    const normalSession=event.cookies.get('session');
    const session=sessionStaff(normalSession)?normalSession:event.cookies.get(testCookie);
    if(!session)throw new CareError(401,'login_required','직원 로그인이 필요합니다.');
    const chat=conversation(session,input?.continuation);
    const staff=authenticatedStaff(event.cookies)!;
    const grants=permissionSet(staff.id);
    const menus=permittedMenus(grants);
    const prior=chat.state?.workflow;
    const previousOp=catalogTools.find(c=>c.operation===prior?.operation);
    if(prior && ((previousOp && !permittedOperation(previousOp,grants)) ||
      (['residents.list','meal.compare'].includes(prior.operation) && !grants.has('care.read')) ||
      (prior.operation.startsWith('workspace.') && prior.fields.menu && !allowedWorkspaceMenu(menus,prior.operation,prior.fields.menu)))){
      chat.discard();
      throw new CareError(403,'permission_denied','이전 업무의 권한이 변경되었습니다.');
    }
    activeOperation=prior?.operation??null;
    let interpretedFields:Record<string,unknown>=prior?.fields??{};
    function state(operation:string,fields:Record<string,unknown>,phase:Workflow['phase'],missing:string[]=[],refs=prior?.refs??[]):Workflow{
      const visible={...fields};
      delete visible.requestId;
      return {operation,fields:visible,phase,missing,refs};
    }
    let args:RequestArgs|undefined;
    let listResidents=false;
    let excludedName:string|null=null;
    const candidates=chat.state?.choice?.people??[];
    const last=input?.history?.at?.(-1);
    let confirmedId=input?.selection?.residentId;
    if(confirmedId==null && last?.role==='user' && typeof last.content==='string'){
      const response=last.content.trim().replace(/[.!。]+$/,'').trim();
      const named=candidates.filter(p=>p.name===response);
      if(named.length===1)confirmedId=named[0].id;
      else if(candidates.length===1 && ['네','예','응','맞아','맞아요'].includes(response))confirmedId=candidates[0].id;
    }
    let command:Command|undefined;
    if(input?.action && input.action!=='fields'){
      const pending=chat.state?.command;
      if(input.action==='cancel'){
        reviewClosed=true;
        chat.discard();
        return reply({operation:pending?.operation??null,status:'success',message:'진행 중인 입력을 취소했습니다.',requiredFields:[],result:null,error:null});
      }
      if(!pending||prior?.phase!=='review')throw new CareError(400,'expired_command','입력이 만료되었습니다. 업무를 다시 선택해 주세요.');
      if(input.action==='register' && pending.operation==='register'){
        command={operation:'register',arguments:{...pending.arguments,name:input.name,birthDate:input.birthDate}};
      }else if(input.action==='confirm' && pending.operation!=='register')command=pending;
      else throw new CareError(400,'invalid_action','입력한 업무를 확인해 주세요.');
    }else if(input?.selection || confirmedId!=null || input?.nextPage){
      const state=chat.state;
      if(!state?.query)throw new CareError(400,'expired_query','조회 조건이 만료되었습니다. 다시 질문해 주세요.');
      args=structuredClone(state.query);
      if(input.nextPage && state.nextPage)args.page=state.nextPage;
      else if(state.choice && Number.isSafeInteger(confirmedId)){
        const {groupIndex,personIndex}=state.choice;
        const selected=candidates.find(person=>person.id===confirmedId);
        if(!selected)throw new CareError(400,'invalid_selection','제시된 후보 중에서 선택해 주세요.');
        args.groups[groupIndex].residents[personIndex]={name:selected.name,residentId:selected.id};
      }else throw new CareError(400,'invalid_selection','조회 조건을 다시 확인해 주세요.');
    } else {
      const h=input?.history;
      const isForm=input?.action==='fields';
      if(!isForm && (!Array.isArray(h)||!h.length||h.length>16||h.at(-1)?.role!=='user'||!h.every(t=>t&&['user','assistant'].includes(t.role)&&typeof t.content==='string'&&t.content.trim()&&t.content.length<=2000)))
        throw new CareError(400,'invalid_history','메시지를 확인해 주세요.');
      const utterance=isForm?'':String(h.at(-1).content);
      const collecting=prior?.phase==='collecting' && previousOp && chat.state?.command ? prior : undefined;
      let patch:Record<string,unknown>|undefined;
      if(isForm){
        if(!collecting||!previousOp)throw new CareError(400,'expired_command','입력할 업무를 다시 선택해 주세요.');
        patch=fieldPatch(inputFormFields(previousOp.operation,collecting.missing,conversationFields(previousOp),collecting.fields),input.fields);
      }else if(collecting && collecting.missing.length===1){
        const key=collecting.missing[0],value=temporalReply(key,utterance,collecting.fields[key]);
        if(value)patch={[key]:value};
        else {
          const [field]=chatFields([key],conversationFields(previousOp!),collecting.fields);
          if((field.type==='integer' && /^\d+$/.test(utterance.trim()))||field.options?.includes(utterance.trim()))
            patch=fieldPatch([field],{[key]:utterance.trim()});
        }
      }
      const turn=patch && previousOp && prior?{kind:'catalog' as const,toolName:'care_'+previousOp.operation.replaceAll('.','_'),command:{
        operation:previousOp.operation,arguments:{...prior.fields,...patch,...(patch.values?{values:{...prior.fields.values as object,...patch.values as object}}:{})}
      }}:await interpretWorkflow(h.map((t:Turn)=>({role:t.role,content:t.content})),fetch,prior,grants,menus,publish);
      usedTools.push(turn.toolName??({cancel:'cancel_task',catalog:'catalog',ask:'ask_staff',residents:'list_residents',lookup:'compare_meal'})[turn.kind]);
      const readOnly=turn.kind==='lookup'||turn.kind==='residents'||
        (turn.kind==='catalog'&&catalogTools.some(op=>op.operation===turn.command.operation&&op.method==='GET'));
      if((prior?.phase==='review'&&!readOnly)||turn.kind==='cancel'){
        reviewClosed=true;
        chat.discard();
      }
      if(turn.kind==='cancel')return reply({operation:prior?.operation??null,status:'success',message:'진행 중인 업무를 취소했습니다.',requiredFields:[],result:null,error:null});
      if(turn.kind==='ask'){
        if(collecting && previousOp && !turn.draft && !turn.fields.includes('operation') &&
            (!turn.operation || turn.operation===collecting.operation)){
          const controls=inputFormFields(previousOp.operation,collecting.missing,conversationFields(previousOp),collecting.fields);
          return reply({operation:collecting.operation,status:'needs_input',message:'추가로 필요한 항목은 '+controls.map(f=>f.label).join(', ')+'입니다.',
            requiredFields:collecting.missing,result:{form:'fields',fields:controls,continuation:input.continuation},error:null});
        }
        const op=turn.fields.includes('operation')?'':turn.operation??(turn.draft?'meal.compare':prior?.operation??'');
        const workflow=state(op,op?(turn.draft??prior?.fields??{}):{},'collecting',turn.fields,op?prior?.refs??[]:[]);
        return reply({operation:op||null,status:'needs_input',message:turn.message,requiredFields:turn.fields,result:{form:op==='meal.compare'&&turn.draft&&turn.fields.includes('date')?'mealDates':'clarify',fields:chatFields(turn.fields.length?turn.fields:['operation'],{},{}),continuation:chat.save({workflow})},error:null});
      }
      if(turn.kind==='catalog'){
        const op=catalogTools.find(o=>o.operation===turn.command.operation)!;
        activeOperation=op.operation;
        requirePermission(staff.id,op.permission);
        command=turn.command;
        if(Object.hasOwn(op.fields,'requestId'))command.arguments.requestId=randomUUID();
        if(!grants.has('care.read') && command.arguments.name && !Object.hasOwn(op.fields,'name'))
          requirePermission(staff.id,'care.read');
        if(op.method==='GET' && Object.hasOwn(op.fields,'at') && typeof command.arguments.at==='string' && /^\d{4}-\d{2}-\d{2}$/.test(command.arguments.at))
          command.arguments.at+='T23:59:59+09:00';
        if(op.operation==='changeGrade' && typeof command.arguments.grade==='string')
          command.arguments.grade=command.arguments.grade.replace(/^([1-5])\s*등급$/,'$1');
        if(op.operation==='admissionFiles.advance' && !Object.hasOwn(fileStages,String(command.arguments.stage)))delete command.arguments.stage;
        for(const key of op.required){
          const value=command.arguments[key];
          if(Array.isArray(value) && !value.length)delete command.arguments[key];
        }
        const target=op.operation!=='discharge'&&grants.has('care.read')?resolveSubject(op.required,Object.keys(op.fields),command.arguments):undefined;
        const review=target??(op.operation==='moveRoom'?reviewRoom(command.arguments):op.operation==='discharge'?reviewDischarge(command.arguments,isForm?Object.values(input.fields).join(' '):utterance,prior?.operation==='discharge'?prior.fields:{}):workspaceReview(command,menus));
        const conditional=(op.chat?.requiredWhen??[]).filter(rule=>command!.arguments[rule.when]===rule.equals).map(rule=>rule.field);
        const missing=review?.missing??[...op.required,...conditional].filter(key=>command!.arguments[key]==null);
        if(op.operation==='plan.edit' && !command.arguments.items && !command.arguments.assessmentIds)missing.push('items');
        for(const key of op.required.filter(isInstant)){
          const value=command.arguments[key];
          if(typeof value!=='string'||missing.includes(key))continue;
          if(isForm || patch?.[key] || /(?:\d{1,2}[:시]|자정|정오|지금|현재)/.test(utterance) || prior?.fields[key]===value){
            try{instant(value,key);continue;}catch{/* Collect the missing clock below. */}
          }
          const date=value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
          if(date)command.arguments[key]=date;else delete command.arguments[key];
          missing.push(key);
        }
        const controls=inputFormFields(op.operation,missing,conversationFields(op),command.arguments);
        const phase=op.operation==='register'||!missing.length?'review':'collecting';
        const continuation=chat.save({command,workflow:state(op.operation,command.arguments,phase,missing)});
        if(op.operation==='register')return reply({operation:op.operation,status:'needs_input',message:'등록할 수급자의 이름과 생년월일을 확인해 주세요.',requiredFields:missing,result:{form:'register',name:command.arguments.name??'',birthDate:command.arguments.birthDate??'',continuation},error:null});
        if(missing.length)return reply({operation:op.operation,status:'needs_input',message:review?.message??'다음 항목을 알려주세요. '+controls.map(f=>f.label+(f.type==='datetime'&&f.initial?' ('+f.initial+'의 시각)':'')).join(', '),requiredFields:missing,result:{form:'fields',fields:controls,continuation},error:null});
        if(op.method!=='GET'){
          const fields=Object.entries(command.arguments).filter(([k])=>k!=='requestId');
          const title=op.operation==='admit'?'수급자 입소':op.operation==='moveRoom'?'생활실 배정':op.description;
          const detail=review?.message??fields.map(([k,v])=>chatFields([k],op.fields,command!.arguments)[0].label+' · '+(typeof v==='object'?JSON.stringify(v):v)).join('\n');
          return reply({operation:op.operation,status:'needs_input',message:'저장 대기 · '+title+'\n'+detail+'\n확인하고 저장을 누르면 현황에 반영됩니다.',requiredFields:['confirmation'],result:{form:'confirm',continuation},error:null});
        }
      }else if(turn.kind==='residents'){
        listResidents=true;
        excludedName=turn.excludeName;
      }else {
        interpretedFields=turn.draft;
        args=turn.args;
        // A name that was resolved explicitly in this chat keeps its selection.
        for(const group of args.groups)for(const resident of group.residents){
          const prior=chat.state?.query?.groups.flatMap(g=>g.residents).filter(p=>p.name===resident.name && p.residentId);
          const ids=new Set(prior?.map(p=>p.residentId));
          if(ids.size===1)resident.residentId=prior![0].residentId;
        }
      }
    }
    const operation=command?.operation??(listResidents?'residents.list':'meal.compare');
    const contextFields=command?.arguments;
    if(command){
      const schema=catalogTools.find(o=>o.operation===operation)!.fields;
      command={operation,arguments:Object.fromEntries(Object.entries(command.arguments).filter(([key])=>Object.hasOwn(schema,key)))};
    }
    activeOperation=operation;
    const response=await event.fetch('/api/code-mode/execute',{method:'POST',headers:{'content-type':'application/json',origin:event.url.origin},
      body:JSON.stringify({code:'return call('+JSON.stringify({operation,arguments:command?.arguments??args??{}})+')'})});
    const answer=await response.json();
    if(answer.status==='success'||answer.result?.unresolved)usedTools.push(operation);
    if(command){
      if(answer.status==='needs_input'){
        // Nested validation errors belong to the editable catalog argument.
        answer.requiredFields=[...new Set(answer.requiredFields.map((key:string)=>key.split('[')[0]))];
      }
      if(answer.status==='needs_input')return reply({...answer,result:{form:'fields',fields:chatFields(answer.requiredFields,catalogTools.find(o=>o.operation===operation)!.fields,command.arguments),continuation:chat.save({command,workflow:state(operation,command.arguments,'collecting',answer.requiredFields)})}});
      if(answer.status!=='success')return reply(answer,response.status);
      const menu=menus.find(m=>m.code===command.arguments.menu);
      const op=catalogTools.find(o=>o.operation===operation)!;
      const {message,table,sections}=presentCommand(operation,op.description,op.method,answer.result,command.arguments,menu?.title);
      if(input.action==='confirm')reviewClosed=true;
      const refs=resultReferences(operation,answer.result,contextFields??command.arguments);
      const continuation=chat.save({workflow:state(operation,contextFields??command.arguments,'complete',[],refs)});
      return reply({...answer,message,result:{data:answer.result,table,sections,continuation}});
    }
    if(answer.status!=='success'&&!answer.result?.unresolved)return reply(answer,response.status);
    if(listResidents){
      type Resident={residentId:number;name:string;status:string;roomName:string|null};
      const residents=(answer.result.residents as Resident[])
        .filter(r=>!excludedName || r.name.replace(/\s/g,'')!==excludedName.replace(/\s/g,''));
      return reply({...answer,message:`수급자 목록 · ${residents.length}명`,result:{residents,sections:reportSections(residents,'수급자별 상세'),continuation:chat.save({workflow:state(operation,{excludeName:excludedName},'complete',[],resultReferences(operation,residents,{}))})}});
    }
    const query=args!;
    const {items,unresolved,nextPage}=answer.result;
    const bounds=query.groups.map(g=>g.dates.mode==='until'?g.dates.to:null);
    const end=bounds[0];
    const period=end && bounds.every(b=>b===end)?(end.length===10?end:
      new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'medium'}).format(new Date(end)))+'까지 · ':'';

    if(answer.result.eaters){
      const people=answer.result.eaters as {name:string;residentId:number}[];
      const workflow=state(operation,interpretedFields,'complete',[],resultReferences(operation,people,{}));
      const message=people.length?'섭취가 확인된 수급자 · '+people.map(p=>p.name).join(', '):'조회 기간에 섭취가 확인된 수급자가 없습니다.';
      return reply({...answer,message:period+message,result:{sections:reportSections(people,'섭취 확인 대상'),nextPage,continuation:chat.save({query,workflow,nextPage})}});
    }
    if(unresolved){
      const continuation=chat.save({query,workflow:state(operation,interpretedFields,'collecting',answer.requiredFields),choice:unresolved});
      return reply({...answer,result:{people:unresolved.people,continuation}});
    }
    const continuation=chat.save({query,workflow:state(operation,interpretedFields,'complete',[],resultReferences(operation,items,{})),nextPage});
    const only=items.length===1?items[0]:null;
    const message=only?(only.date?`${only.date} · ${only.name} · ${labels[only.meal]}`:`${only.name}의 ${labels[only.meal]} 제공 기록이 없습니다.`):'수급자별 식사 조회 결과';
    return reply({...answer,message:period+message,result:{items,view:query.view,sections:reportSections(items,'식사 원기록 상세'),nextPage,continuation}});

  } catch(e){
    const err=e instanceof CareError?e:new CareError(502,'assistant_unavailable','모델 응답을 받지 못했습니다. 다시 시도해 주세요.');
    return reply({operation:activeOperation,status:'error',message:err.message,requiredFields:[],result:null,error:{code:err.code,message:err.message}},err.status);
  }
}

export const POST:RequestHandler=event=>{
  if(!event.request.headers.get('accept')?.includes('application/x-ndjson'))return handleChat(event);
  const encoder=new TextEncoder();
  let closed=false;
  return new Response(new ReadableStream({
    async start(controller){
      const write=(frame:unknown)=>{if(!closed)controller.enqueue(encoder.encode(JSON.stringify(frame)+'\n'));};
      try{
        write({kind:'status',text:'질문을 확인하고 있어요.'});
        const response=await handleChat(event,(kind,text)=>write({kind,text}));
        write({kind:'result',reply:await response.json(),tools:response.headers.get('x-mtech-tools'),
          closed:response.headers.get('x-mtech-review-closed')==='true'});
      }catch{
        write({kind:'result',reply:{status:'error',message:'응답이 중단되었습니다. 처리 결과를 확인해 주세요.'}});
      }finally{if(!closed)controller.close();}
    },
    cancel(){closed=true;}
  }),{headers:{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store','x-accel-buffering':'no'}});
};
