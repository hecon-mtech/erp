import {createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {day, id, invalid} from '../care/input.ts';
import type {WorkspaceRow} from '../../pc/workspace-types.ts';

type Evidence={recordId:number,planItemId:number,planVersionId:number,date:string,planned:string,actual:string};
type Candidate={key:string,admissionId:number,residentId:number,name:string,rule:string,evidence:Evidence[],stage:string|null};
export function caseCandidates(db:DatabaseSync, params:URLSearchParams) {
  const from=day(params.get('from'),'관찰 시작일'),to=day(params.get('to'),'관찰 종료일');
  const minimum=id(params.get('minimum')??undefined);
  if(from>to || minimum<1)invalid('관찰 기간·최소 발생 횟수');
  const target=params.get('residentId');
  const residentId=target?id(target):null;
  const data=db.prepare(`SELECT r.name,a.resident_id,a.id AS admission_id,m.id AS record_id,
    i.id AS item_id,p.id AS plan_id, date(m.occurred_at,'unixepoch','+9 hours') AS date,
    cm.planned_diet,i.assistance_level,m.status,m.actual_diet,m.actual_help,m.intake
    FROM effective_meal_record m JOIN care_plan_item i ON m.item_id=i.id JOIN care_plan_version p ON i.plan_id=p.id
    JOIN admission a ON p.admission_id=a.id JOIN resident r ON a.resident_id=r.id
    LEFT JOIN care_plan_meal cm ON cm.item_id=i.id
    WHERE ($resident IS NULL OR a.resident_id=$resident)
      AND m.occurred_at>=unixepoch($from||'T00:00:00+09:00')
      AND m.occurred_at<unixepoch($to||'T00:00:00+09:00')+86400
    ORDER BY m.occurred_at,m.id`).all({$resident:residentId,$from:from,$to:to});
  const groups=new Map<string,Candidate>();
  for(const r of data){
    const add=(rule:string,planned:string,actual:string)=>{
      const groupKey=r.admission_id+':'+rule;
      const entry:Candidate=groups.get(groupKey)??{key:'',admissionId:Number(r.admission_id),residentId:Number(r.resident_id),name:String(r.name),rule,evidence:[],stage:null};
      entry.evidence.push({recordId:Number(r.record_id),planItemId:Number(r.item_id),planVersionId:Number(r.plan_id),date:String(r.date),planned,actual});
      groups.set(groupKey,entry);
    };
    if(r.status==='provided'){
      if(r.planned_diet && r.actual_diet!==r.planned_diet)add('식사 형태 차이',String(r.planned_diet),String(r.actual_diet));
      if(r.actual_help!==r.assistance_level)add('도움 정도 차이',String(r.assistance_level),String(r.actual_help));
      if(r.intake==='refused')add('섭취 거부','계획 식사','섭취 거부');
    }else if(r.status==='not_provided')add('식사 미제공','계획 식사','미제공');
  }
  const match=db.prepare(`SELECT values_json->>'stage' AS stage FROM pc_record WHERE menu_code='8-5' AND resident_id=?
    AND values_json->>'caseKey' IN (
      SELECT values_json->>'caseKey' FROM pc_record WHERE menu_code='8-5' AND resident_id=? AND values_json->>'candidateKey'=?)
    ORDER BY record_date DESC,id DESC LIMIT 1`);
  const candidates=[...groups.values()].filter(g=>g.evidence.length>=minimum);
  for(const c of candidates){
    c.key=createHash('sha256').update(JSON.stringify([c.admissionId,c.rule,c.evidence])).digest('hex');
    const row=match.get(c.residentId,c.residentId,c.key);
    c.stage=row?String(row.stage):null;
  }
  return {from,to,minimum,candidates};
}

export function validateCandidate(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  if(!v.candidateKey) return;
  if(!['후보 검토','선정'].includes(String(v.stage)))invalid('추천 근거를 연결할 단계');
  const result=caseCandidates(db,new URLSearchParams({
    from:String(v.observedFrom??''),to:String(v.observedTo??''),minimum:String(v.minimum??''),residentId:String(row.subjectId)
  }));
  const candidate=result.candidates.find(c=>c.key===v.candidateKey);
  if(!candidate || candidate.stage)invalid('이미 검토된 후보 또는 변경된 근거');
  v.evidence=candidate.rule+' · '+candidate.evidence.map(e=>e.date+' 식사 기록 '+e.recordId+' (계획 '+e.planVersionId+')').join(', ');
}
