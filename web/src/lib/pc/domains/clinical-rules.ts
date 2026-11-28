import type {WorkspaceRow, WorkspaceValues} from '../workspace-types.ts';

export function clinicalValidate(code:string, values:WorkspaceValues) {
  const v=values;
  if(code==='1-1-1' && v.stage==='철회' && !v.reason) throw Error('철회 사유를 입력해 주세요.');
  if(code==='1-6' && v.delivery==='제공 완료' && !v.evidence) throw Error('제공을 확인한 증빙 또는 참조번호를 입력해 주세요.');
  if((code==='2-1'||code==='3-1') && v.outcome!=='제공' && !v.reason) throw Error('미제공 또는 제외 사유를 입력해 주세요.');
  if(code==='2-1' && (!Number.isSafeInteger(v.count) || Number(v.count)<0 || (v.outcome==='제공')!==(Number(v.count)>0)))
    throw Error('제공 횟수는 제공했으면 양의 정수, 미제공이면 0이어야 합니다.');
  if(code==='2-2' && v.volume!==undefined && (Number(v.volume)<0 || v.kind!=='배뇨' || v.status!=='배설 확인'))
    throw Error('소변량은 배뇨가 확인된 경우에만 0 이상으로 기록해 주세요.');
  if(code==='2-3'){
    if((v.status==='실시')!==Boolean(v.actualTime)) throw Error('실제로 목욕을 제공했을 때 실제 제공 시각을 입력해 주세요.');
    if(['취소','거부'].includes(String(v.status)) && !v.reason) throw Error('목욕 취소·거부 사유를 입력해 주세요.');
  }
  if(code==='2-4' && Boolean(v.endDate)!==Boolean(v.end)) throw Error('해제일과 해제 시각을 함께 입력해 주세요.');
  if(code==='3-1' && v.outcome==='제공'){
    if(['건강 측정','투약'].includes(String(v.kind)) && (!v.value || !v.unit)) throw Error('측정값 또는 투약량과 단위를 입력해 주세요.');
    if(['외부 진료','계약의사 진료'].includes(String(v.kind)) && !v.provider) throw Error('진료기관이나 담당 의사를 입력해 주세요.');
  }
  if(code==='3-1-2' && Number(v.weight)<=0) throw Error('체중은 0보다 큰 값으로 입력해 주세요.');
}

function counts(code:string, rows:WorkspaceRow[], category:(row:WorkspaceRow)=>string,
                quantity:(row:WorkspaceRow)=>number) {
  const totals=new Map<string,WorkspaceRow>();
  for(const row of rows){
    const label=category(row);
    const key=JSON.stringify([row.subjectId,row.date,label]);
    const current=totals.get(key);
    if(current){
      current.values['횟수']=Number(current.values['횟수'])+quantity(row);
      current.values['원기록 건수']=Number(current.values['원기록 건수'])+1;
    }else totals.set(key,{...row,code,recorder:'',values:{'구분':label,'횟수':quantity(row),'원기록 건수':1}});
  }
  return [...totals.values()];
}

export function clinicalReport(code:string,rows:WorkspaceRow[]):WorkspaceRow[]{
  switch(code){
    case '1-11': return rows.filter(r=>r.code==='3-2'||['관절 관찰','욕창 간호'].includes(String(r.values.kind)));
    case '1-12': return rows.filter(r=>r.values.kind==='연계 문서' && r.values.delivery==='제공 완료');
    case '2-1-2': return rows.filter(r=>['건강 측정','투약'].includes(String(r.values.kind)));
    case '2-1-3': return rows.filter(r=>Boolean(r.values.observation));
    case '2-6': return rows.filter(r=>r.values.status==='실시');
    case '2-7': return rows.filter(r=>r.values.service==='체위변경'||r.values.activity==='체위변경');
    case '2-8': return counts(code,rows,r=>r.values.kind+' · '+r.values.status,()=>1);
    case '2-10': {
      const delivered=rows.filter(r=>{
        if(r.code==='2-1'||r.code==='2-1-1') return r.values.outcome==='제공';
        if(r.code==='2-3') return r.values.status==='실시';
        return true;
      });
      return counts(code,delivered,r=>String(r.values.service??r.values.kind??({'2-3':'목욕','2-4':'신체 제한'} as Record<string,string>)[r.code]),r=>Number(r.values.count??1));
    }
    case '3-3': return rows.filter(r=>r.code==='3-2'||r.values.kind==='욕창 간호');
    case '3-5': return rows.filter(r=>r.code==='2-2'||r.values.kind==='배설·관 관리');
    case '3-6': return rows.filter(r=>r.code!=='3-1'||r.values.outcome==='제공');
    case '3-7': return rows.filter(r=>r.values.kind==='욕창 간호'&&r.values.outcome==='제공');
    case '3-8': return rows.filter(r=>['외부 진료','계약의사 진료'].includes(String(r.values.kind))&&r.values.outcome==='제공');
    case '3-9': return rows.filter(r=>r.values.kind==='투약'&&r.values.outcome==='제공');
    default: return rows;
  }
}
