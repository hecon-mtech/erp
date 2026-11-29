import catalog from '../../../codemode/operations.json';
import {subjectKey} from './workflow-subject.ts';
import {CareError} from './care/input.ts';

export type Command={operation:string;arguments:Record<string,unknown>};
export const catalogTools=catalog.filter(op=>!['meal.compare','residents.list'].includes(op.operation));
export function conversationFields(op:typeof catalogTools[number]){
  if(op.operation==='workspace.record')return {...op.fields,subjectName:'string'};
  return subjectKey(Object.keys(op.fields))?{...op.fields,residentId:'integer',name:'string'}:op.fields;
}
const toolName=(operation:string)=>'care_'+operation.replaceAll('.','_');
export const modelCatalog=catalogTools.map(op=>({
  type:'function',name:toolName(op.operation),description:op.description+' '+op.details+(op.operation==='moveRoom'?' 병실·생활실 배정. 직원이 말한 수급자 이름을 name으로 전달하면 서버가 입소 건을 찾습니다. 호실과 적용 시각이 없어도 이 도구를 선택합니다.':'')+(op.operation==='discharge'?' 수급자 번호나 이름으로 현재 입소 건을 찾을 수 있습니다. 수급자 번호를 admissionId에 넣지 마세요. 퇴소 시각 미제공이면 날짜만 전달하세요.':''),
  strict:false,parameters:{type:'object',additionalProperties:false,properties:Object.fromEntries(
    Object.entries(conversationFields(op)).filter(([key])=>key!=='requestId').map(([key,type])=>[
      key,type==='array'?{type,items:key==='assessmentIds'?{type:'integer'}:{type:'object',required:(op.chat?.requiredItemFields as Record<string,string[]>|undefined)?.[key]}}:{type}
    ])
  )}
}));
export function catalogCommand(name:string,args:Record<string,unknown>):Command|null{
  const op=catalogTools.find(o=>toolName(o.operation)===name);
  if(!op)return null;
  if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>k==='requestId'||!Object.hasOwn(conversationFields(op),k)))
    throw new CareError(400,'invalid_fields','업무 입력 항목을 확인해 주세요.');
  return {operation:op.operation,arguments:Object.fromEntries(Object.entries(args).filter(([,v])=>v!=null&&v!==''))};
}
