import catalog from '../../../codemode/operations.json';
import {businessTool,numberedTarget} from './intent-routing.ts';
import {allowedWorkspaceMenu,type MenuAccess} from './workspace-chat.ts';

type Entry = {name:string; description:string};
const byName = new Map(catalog.map(op=>[businessTool(op.operation),op]));

function terms(text:string){
  const words=text.toLowerCase().match(/[가-힣a-z0-9]+/g)??[];
  return new Set(words.flatMap(word=>[
    word,...Array.from({length:word.length-1},(_,i)=>word.slice(i,i+2))
  ]));
}

// Rare terms distinguish e.g. an admission document from an admission event.
function rank<T>(items:T[],describe:(item:T)=>string,query:string){
  const queryTerms=terms(query);
  const documents=items.map(item=>({item,terms:terms(describe(item))}));
  const weights=new Map([...queryTerms].map(term=>{
    const count=documents.filter(doc=>doc.terms.has(term)).length;
    return [term,Math.log(1+documents.length/(1+count))];
  }));
  return documents.map(doc=>({
    item:doc.item,score:[...queryTerms].reduce((sum,term)=>sum+(doc.terms.has(term)?weights.get(term)!:0),0)
  })).sort((a,b)=>b.score-a.score);
}

type SearchContext = {
  query:string; latest:string; action:string; ambiguous:boolean;
  explicit?:string; prior?:string; priorMenu?:unknown;
};
export function discover<T extends Entry>(available:T[],menus:MenuAccess,context:SearchContext){
  const {query,latest,action,explicit,prior,priorMenu,ambiguous}=context;
  const combined=query+' '+latest;
  const choices=explicit?menus.filter(m=>m.code===explicit):
    rank(menus,m=>m.title,combined).filter(hit=>hit.score>0).slice(0,3).map(hit=>hit.item);
  const earlier=menus.find(m=>m.code===priorMenu);
  if(!explicit && earlier && !choices.includes(earlier))choices.push(earlier);
  const names=new Set<string>();
  if(ambiguous){
    names.add('ask_staff');
  }else{
    const pool=available.filter(t=>byName.has(t.name));
    const target=numberedTarget(latest);
    const ranked=rank(pool,t=>{
      const op=byName.get(t.name)!;
      return [op.operation,op.intent.domain,op.description,...op.aliases??[],t.description].join(' ');
    },combined);
    const matching=ranked.filter(hit=>byName.get(hit.item.name)?.intent.action===action);
    const eligible=matching.length?matching:ranked;
    const direct=target?eligible.filter(hit=>(byName.get(hit.item.name)!.required as readonly string[]).includes(target)): [];
    if(!explicit){
      for(const hit of (direct.length?direct:eligible).slice(0,6))names.add(hit.item.name);
    }
    if(explicit||choices.some(m=>m.title.split(' ').some(w=>w.length>=2 && combined.includes(w)))){
      for(const hit of eligible){
        const op=byName.get(hit.item.name)!;
        if(op.operation.startsWith('workspace.') && choices.some(m=>allowedWorkspaceMenu(menus,op.operation,m.code)))names.add(hit.item.name);
      }
    }
    if(prior){
      const active=businessTool(prior);
      names.add(active);
      for(const name of ['cancel_task','answer_pending','select_entire_scope'])names.add(name);
    }
    if(!names.size)names.add('ask_staff');
  }
  return {choices,candidates:available.filter(t=>names.has(t.name))};
}
