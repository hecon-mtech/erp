import type {WorkspaceRow, WorkspaceValues} from '../workspace-types.ts';

const timeBound = new Set(['4-1','4-2','5-1','5-2','5-5-1','8-1-1','8-8']);
const requires = (value:unknown,message:string) => { if(!value) throw new Error(message); };

export function operationsValidate(code:string,v:WorkspaceValues):void {
  if (timeBound.has(code) && v.endTime <= v.startTime)
    throw new Error('종료 시각은 시작 시각보다 늦어야 합니다.');
  if (['5-4','8-7','8-7-1'].includes(code))
    requires(Number.isInteger(v.duration) && Number(v.duration)>0, '시간은 양의 정수(분)로 입력해 주세요.');
  if(code==='5-1-2')
    requires(Number.isInteger(v.participants) && Number(v.participants)>0, '참여 인원을 확인해 주세요.');
  if(['4-2','5-2'].includes(code)){
    if(v.status==='취소'){
      requires(v.reason,'취소 사유가 필요합니다.');
      requires(v.scheduleId,'취소할 일정 번호가 필요합니다.');
    }else if(v.scheduleId) throw new Error('취소할 일정 번호는 취소 시에만 입력합니다.');
  }
  if(['6-2','6-3'].includes(code) && v.status==='이상')
    requires(v.findings && v.followUp,'이상 내용과 후속 조치를 기록해 주세요.');
  if(code==='6-4' && ['보완 필요','대상 제외'].includes(String(v.status)))
    requires(v.reason,'보완 또는 대상 제외 사유가 필요합니다.');
  if(code==='8-2'){
    if(v.shift==='휴무'){
      if(v.startTime || v.endTime || v.endDate) throw new Error('휴무일의 근무 시각을 비워 주세요.');
    }else requires(v.startTime && v.endTime && v.endDate,'근무 시작 시각과 종료 날짜·시각이 필요합니다.');
  }
  if(code==='8-5'){
    switch(v.stage){
      case '회의': requires(v.participants && v.action && v.owner,'참석자·의견과 조치 계획·담당자가 필요합니다.'); break;
      case '조치 반영': requires(v.actionKey && v.source && v.action && v.owner,'조치 식별명, 내용, 담당자와 반영 근거가 필요합니다.'); break;
      case '후속 평가': requires(v.actionKey && v.reviewDate,'평가할 조치와 평가일을 입력해 주세요.'); break;
    }
  }
  if(code==='8-13'){
    requires(Number(v.days)>0 && Number.isInteger(Number(v.days)*2),'사용 일수는 반일 단위로 입력해 주세요.');
    if(v.category==='반차' && Number(v.days)!==0.5) throw new Error('반차 사용 일수는 0.5일입니다.');
    if(v.status!=='신청') requires(v.requestEntry,'원래 신청 번호를 입력해 주세요.');
    else if(v.requestEntry) throw new Error('새 신청은 원래 신청 번호를 비워 주세요.');
  }
}

export function operationsReport(code:string,rows:WorkspaceRow[]):WorkspaceRow[]{
  if(code==='4-3') return rows.filter(row=>row.values.status==='실시');
  if(code==='5-7') return rows.filter(row=>row.values.attendance==='참여');
  if(code==='8-11'){
    const latest = new Map<string,WorkspaceRow>();
    for(const row of rows){
      const key = String(row.subjectId);
      const previous = latest.get(key);
      if(!previous || previous.date<row.date || (previous.date===row.date && previous.id<row.id)) latest.set(key,row);
    }
    return [...latest.values()];
  }
  if(code==='8-12'){
    return rows.filter(row=>{
      const v=row.values;
      if(v.status==='미실시'||v.attendance==='불참'||v.attendance==='참여 취소'||(v.outcome && v.outcome!=='제공'))return false;
      return Boolean(v.performerId||v.performer||['8-1-1','5-5-1'].includes(row.code));
    }).map(row=>{
      const v=row.values;
      const performer=String(v.performerId??v.performer??row.subjectId);
      const subjectName=String(v.performerName??(v.performer?performer:row.subjectName));
      const shortType:Record<string,string>={'2-2':'배설 관찰','2-5':'요양 조치','3-1-2':'체중 측정','3-1-3':'구강 확인','3-1-4':'응급 대응','3-2':'욕창 예방'};
      const values:WorkspaceValues={'업무':String(v.therapy??v.program??v.assignment??v.service??v.activity??v.kind??shortType[row.code]??row.code)};
      if(v.count)values['횟수']=v.count;
      if(v.startTime??v.time)values['시각']=(v.startTime??v.time);
      if(v.endTime)values['종료 시각']=v.endTime;
      return {...row,subjectId:performer,subjectName,values};
    });
  }
  if(code==='4-4' || code==='5-10'){
    const cancelled = new Map<number,WorkspaceRow>();
    for(const row of rows) if(row.values.status==='취소') cancelled.set(Number(row.values.scheduleId),row);
    // Cancellation is an event referring to the original slot. Each slot should appear once.
    return rows.filter(row=>row.values.status!=='취소').map(row=>{
      const cancel=cancelled.get(row.id);
      return cancel?{...row,values:{...row.values,status:'취소',reason:cancel.values.reason}}:row;
    });
  }
  return rows;
}
