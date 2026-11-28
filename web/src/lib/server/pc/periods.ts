import type {DatabaseSync} from 'node:sqlite';
import type {WorkspaceRow} from '../../pc/workspace-types.ts';

export function defaultPeriod(code:string,date:string){
  if(['1-7','8-3','8-9'].includes(code)){
    return {from:date.slice(0,4)+'-01-01',to:date.slice(0,4)+'-12-31'};
  }
  const start=new Date(date+'T00:00:00Z');
  const end=new Date(start);
  if(code==='6-4'){
    start.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth()+1,0);
  }
  if(code==='6-1'){
    start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
    end.setTime(start.getTime()+6*86400_000);
  }
  return {from:start.toISOString().slice(0,10),to:end.toISOString().slice(0,10)};
}

export type AnnualCheck={
  subjectId:string; subjectName:string; category:string; status:string;
  recordId:number|null; date:string|null; recorder:string|null;
};
export function annualChecks(code:string,records:WorkspaceRow[],db:DatabaseSync,subject:string|null,name:string|undefined):AnnualCheck[]|undefined{
  if(code!=='1-7' && code!=='8-9')return;
  const residents=code==='1-7';
  const categories=residents?['건강검진','인권 확인']:['건강검진','근골격계 확인'];
  const categoryField=residents?'kind':'category';
  const subjects=db.prepare(residents?'SELECT CAST(id AS TEXT) id,name FROM resident ORDER BY name,id':
    'SELECT google_sub id,email AS name FROM staff ORDER BY email,google_sub').all();
  const latest=new Map<string,WorkspaceRow>();
  for(const row of records){
    const key=JSON.stringify([row.subjectId,row.values[categoryField]]);
    const previous=latest.get(key);
    if(!previous || row.date>previous.date || (row.date===previous.date && row.id>previous.id))
      latest.set(key,row);
  }
  return subjects.filter(s=>(!subject||s.id===subject)&&(!name||String(s.name).includes(name))).flatMap(s=>categories.map(category=>{
    const row=latest.get(JSON.stringify([String(s.id),category]));
    return {subjectId:String(s.id),subjectName:String(s.name),category,status:row?String(row.values.status??'확인 불가'):'미작성',
      recordId:row?.id??null,date:row?.date??null,recorder:row?.recorder??null};
  }));
}
