// Opaque, tab-local continuation tokens. Every request also passes the normal session and API permission checks.
import { createHash, randomUUID } from 'node:crypto';
import type {Group} from './care/meal-comparison.ts';
export type RequestArgs={groups:Group[];view:string;page?:number};
type State={workflow?:import('./workflow-intent.ts').Workflow;command?:import('./chat-catalog.ts').Command;query?:RequestArgs;choice?:{groupIndex:number;personIndex:number;people:{id:number;name:string}[]};nextPage?:number|null};
const states=new Map<string,{owner:string;expires:number;state:State}>();
export function conversation(session:string,token:unknown){
  const owner=createHash('sha256').update(session).digest('hex');
  const existing=typeof token==='string'?states.get(token):undefined;
  return {
    state:existing?.owner===owner && existing.expires>Date.now()?existing.state:undefined,
    discard(){if(existing?.owner===owner && typeof token==='string')states.delete(token);},
    save(state:State){
      for(const [key,entry] of states)if(entry.expires<=Date.now())states.delete(key);
      if(states.size>=2048)states.delete(states.keys().next().value!);
      const key=randomUUID();
      states.set(key,{owner,state,expires:Date.now()+30*60_000});
      return key;
    }
  };
}
