export type Person={id:number;name:string;birthDate:string};
export type Stay={admissionId:number;plans:{id:number;planned_diet:string|null;assistance_level:string;scheduled_time:string}[];
  records:{planItemId:number;plannedDiet:string|null;plannedHelp:string|null;observation?:string|null;actionTaken?:string|null;status:string;actualDiet:string|null;actualHelp:string|null;intake:string|null;reason:string|null;occurredAt:number}[]};
const amounts:Record<string,string>={none:'섭취 없음',refused:'섭취 거부',less_than_half:'절반 미만',half:'절반',half_or_more:'절반 이상',full:'전량',unknown:'섭취량 미확인'};
export const headings=['구분','시각','식사 형태','도움','섭취·사유'];
export function comparisonRows(s:Stay,view='compare') {
  const clock=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false});
  const rows=s.plans.map(p=>['유효 계획',p.scheduled_time,p.planned_diet??'미기재',p.assistance_level,'—']);
  for(const r of s.records){
    const time=clock.format(r.occurredAt*1000);
    if(view==='compare'&&!s.plans.some(p=>p.id===r.planItemId))
      rows.push(['당시 계획',time,r.plannedDiet??'미기재',r.plannedHelp??'미기재','—']);
    const status=r.status==='provided'?'제공':r.status==='not_provided'?'미제공':'대상 아님';
    const note=[r.status==='provided'?amounts[r.intake??'']??'미확인':null,r.reason,r.observation,r.actionTaken].filter(Boolean).join(' · ');
    rows.push([status,time,r.actualDiet??'—',r.actualHelp??'—',note||'—']);
  }
  return rows;
}
