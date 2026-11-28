import catalog from '../../../codemode/operations.json' with {type:'json'};
import type {Command} from './chat-catalog.ts';

export type ResultRef={label:string;keys:Record<string,string|number>};
export type Workflow={
  operation:string;fields:Record<string,unknown>;phase:'collecting'|'review'|'complete';
  missing:string[];refs:ResultRef[];
};
type Row=Record<string,unknown>;
const isRow=(v:unknown):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v);

export function resultReferences(operation:string, result:unknown, input:Row):ResultRef[]{
  const idField=catalog.find(op=>op.operation===operation)?.chat?.rowId;
  const value=isRow(result)?result:{};
  if(operation==='workspace.schema' && Array.isArray(value.menus))return value.menus.map(m=>({keys:{menu:m.code},label:m.title}));
  const rows=Array.isArray(result)?result:(idField && value.id!=null?[result]:value.residents??value.rows??value.items??[result]);
  if(!Array.isArray(rows))return [];
  return rows.map(row=>{
    const keys:Record<string,string|number>={};
    if(isRow(row)){
      for(const [field,v] of Object.entries({...input,...row})){
        if(/Id$/.test(field)&&typeof v==='number'&&Number.isSafeInteger(v))keys[field]=v;
      }
      if(operation.startsWith('workspace.') && typeof row.id==='number'){
        keys.recordId=row.id;
        if(typeof row.code==='string')keys.menu=row.code;
        if(typeof row.subjectId==='string')keys.subjectId=row.subjectId;
      }
      if(idField && typeof row.id==='number')keys[idField]=row.id;
      if(typeof row.revision==='number')keys.expectedRevision=row.revision;
    }
    return {keys,label:String(row?.title??row?.name??input.name??'')};
  });
}

export type IntentChange={
  mode?:'new'|'continue';dateEvidence?:Record<string,string>;clear?:string[];references?:{field:string;position:number}[];
};
export function mergeIntent(operation:string,patch:Row,change:IntentChange,prior:Workflow|undefined,allowed:string[],utterance:string){
  const inherit=prior?.operation===operation && (change.mode==='continue'||(change.mode!=='new'&&prior.phase!=='complete'));
  const sameMenu=!operation.startsWith('workspace.')||!patch.menu||prior?.fields.menu===patch.menu;
  const fields:Row=inherit && sameMenu?{...prior.fields}:{};
  if(operation.startsWith('workspace.') && !fields.menu && !patch.menu && change.mode==='continue' && prior?.operation.startsWith('workspace.'))
    fields.menu=prior.fields.menu;
  if(operation==='workspace.list' && change.mode==='continue' && prior?.operation==='workspace.record' && prior.fields.menu===(patch.menu??fields.menu)){
    fields.from=prior.fields.date;fields.to=prior.fields.date;
  }
  delete fields.requestId;
  for(const field of change.clear??[]){
    if(field.startsWith('values.') && isRow(fields.values)){
      fields.values={...fields.values};
      delete (fields.values as Row)[field.slice(7)];
    }else delete fields[field];
  }
  for(const [field,value] of Object.entries(patch)){
    // A date on an unrelated previous task must not become the default for a new write.
    if(typeof value==='string' && /^\d{4}-\d{2}-\d{2}/.test(value) && fields[field]!==value){
      const evidence=change.dateEvidence?.[field];
      const writtenDays=Array.from(utterance.matchAll(/(\d{4})\s*(?:년\s*|[./-])(\d{1,2})\s*(?:월\s*|[./-])(\d{1,2})(?!\d)/g),
        m=>m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'));
      if(!writtenDays.includes(value.slice(0,10)) && fields[field]!==value.slice(0,10) && !utterance.includes(value.slice(0,10)) && !(evidence?.trim() && utterance.includes(evidence)))continue;
    }
    if(/Id$/.test(field)||field==='expectedRevision'){
      const numbers:string[]=utterance.match(/(?<![0-9.-])[0-9]+(?![0-9.-])/g)??[];
      const single=prior?.refs.length===1?prior.refs[0].keys[field]:undefined;
      if(!numbers.includes(String(value))&&fields[field]!==value&&single!==value)continue;
    }
    if(field==='values' && operation.startsWith('workspace.') && isRow(fields.values) && isRow(value))
      fields.values={...fields.values,...value};
    else fields[field]=value;
  }
  for(const ref of change.references??[]){
    const value=prior?.refs[ref.position-1]?.keys[ref.field];
    if(!allowed.includes(ref.field)||!Number.isSafeInteger(ref.position)||value==null)
      return {question:'참조할 결과를 확인할 수 없습니다. 목록을 다시 조회하거나 대상 번호를 알려주세요.',missing:[ref.field]};
    fields[ref.field]=value;
  }
  return {command:{operation,arguments:fields} satisfies Command};
}
