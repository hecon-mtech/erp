import { db } from '../db.ts';

function normalize(name:string){
  return name.normalize('NFC').replace(/\s/g,'');
}

// A single syllable may be missing, extra, or mistyped. Also accept adjacent swaps.
function closeName(a:string,b:string){
  if(a===b)return true;
  if(a.length>b.length)return closeName(b,a);
  if(b.length-a.length>1)return false;
  let i=0;
  while(i<a.length && a[i]===b[i])i++;
  if(a.length!==b.length)return a.slice(i)===b.slice(i+1);
  if(a.slice(i+1)===b.slice(i+1))return true;
  return a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2);
}

function sharedLetters(a:string,b:string){
  const letters=[...a.normalize('NFD')];
  let total=0;
  for(const ch of b.normalize('NFD')){
    const i=letters.indexOf(ch);
    if(i>=0){total++;letters.splice(i,1);}
  }
  return total;
}

export function similarResidents(name:string){
  const wanted=normalize(name);
  if(wanted.length<2||wanted.length>80)return [];
  const rows=db().prepare(`SELECT id,name,birth_date AS birthDate FROM resident
    WHERE length(replace(name,' ','')) BETWEEN ? AND ? ORDER BY id`).all(wanted.length-1,wanted.length+1);
  return rows.map(row=>({row,key:normalize(String(row.name))}))
    .filter(({key})=>closeName(wanted,key))
    .map(({row,key})=>({row,score:sharedLetters(wanted,key)}))
    .sort((a,b)=>b.score-a.score||Number(a.row.id)-Number(b.row.id))
    .slice(0,3).map(hit=>hit.row);
}
