import catalog from '../../../codemode/operations.json' with {type:'json'};
import {fileNames} from '../pc/admission-files.ts';
import {correctableMenus} from '../pc/workspaces.ts';
import {reviewLayouts} from './reviews/notes.ts';

type Fields=Record<string,unknown>;

type Choices=Record<string,Record<string,string>>;
function statedChoices(operation:string,key:string){
  const labels=catalog.find(op=>op.operation===operation)?.chat?.choiceLabels as Choices|undefined;
  return labels?.[key];
}

export function argumentChoices(operation:string,key:string):readonly string[]|undefined {
  const labels=statedChoices(operation,key);
  if(labels)return Object.keys(labels);
  if(operation==='admissionFiles.create' && key==='kind')return Object.keys(fileNames);
  if(operation==='review.confirmDay' && key==='layout')return reviewLayouts;
}

export function supportedArgument(operation:string,menu:unknown,key:string){
  return operation!=='workspace.record'||typeof menu!=='string'||correctableMenus.has(menu)||
    (key!=='performer' && key!=='proxyReason');
}

// Read the clock once. A relative time can fill a slot only when its
// destination is unambiguous and no other time is being requested.
export function bindRelativeTime(fields:Fields,keys:string[],utterance:string,now:Date){
  const timeText=utterance.replace(/(?:^|메뉴\s+)\d{1,2}-\d{1,2}(?:-\d{1,2})?(?=\s|번|$)/,'');
  if(/어제|내일|모레|그제|지난|다음\s*(?:주|달)|\d+\s*(?:년|월|일|시|분|초)|\d[:./-]\d|아침|오전|오후|자정|정오|말고|제외|아닌|아니라|부터|까지|전날/.test(timeText))return;
  const local=new Date(now.getTime()+9*3600_000).toISOString();
  if(keys.includes('date') && /오늘/.test(utterance)){
    fields.date=local.slice(0,10);
    // Date-scoped queries choose their default cutoff on the server.
    if(keys.includes('at')&&!/지금|현재|시각|시간/.test(utterance))delete fields.at;
  }
  const instants=keys.filter(k=>k==='at'||k.endsWith('At'));
  const relative=utterance.match(/지금|현재 시각/);
  if(instants.length===1 && relative){
    const key=instants[0];
    fields[key]=local.slice(0,19)+'+09:00';
    return {key,quote:relative[0]};
  }
}

function hasPendingReference(value:unknown):boolean{
  if(typeof value==='string')return /^@[1-9]\d*$/.test(value);
  return value!==null && typeof value==='object' && Object.values(value).some(hasPendingReference);
}

function completeItems(value:unknown,schema:{items?:{required?:string[]}}){
  const keys=schema.items?.required;
  if(!keys?.length)return true;
  return Array.isArray(value) && value.length>0 && value.every(row=>
    row && typeof row==='object' && keys.every(k=>row[k]!=null &&
      (!k.endsWith('Id') || (Number.isSafeInteger(row[k]) && row[k]>0))));
}

export function contractArguments(operation:string,properties:Record<string,object>,raw:Fields,menu:unknown,utterance=''){
  return Object.fromEntries(Object.entries(raw).filter(([key,value])=>{
    if(!Object.hasOwn(properties,key)||!supportedArgument(operation,menu,key))return false;
    if(key!=='change' && value!==null && typeof value==='object' && hasPendingReference(value))return false;
    if(!completeItems(value,properties[key]))return false;
    const labels=statedChoices(operation,key);
    if(labels){
      const quote=utterance.replace(/\s+/g,'').toLowerCase();
      const label=labels[String(value)];
      if(!label || (!quote.includes(label) && !utterance.toLowerCase().split(/[^a-z_]+/).includes(String(value))))return false;
    }
    const choices=argumentChoices(operation,key);
    return !choices||choices.includes(String(value));
  }));
}
