import type { WorkspaceDefinition } from '../workspace-types.ts';

type Field = NonNullable<WorkspaceDefinition['fields']>[number];
type Subject = WorkspaceDefinition['subject'];

function field(key: string, label: string, type: Field['type'] = 'text', required = true): Field {
  return {key, label, type, required};
}
function choice(key: string, label: string, options: string[]): Field {
  return {key, label, type:'choice', options, required:true};
}
function entry(code:string, subject:Subject, permissionGroup:string, fields:Field[]):WorkspaceDefinition {
  return {code, subject, permissionGroup, fields};
}
function report(code:string, subject:Subject, permissionGroup:string, sources:string[]):WorkspaceDefinition {
  return {code, subject, permissionGroup, sources};
}
const activity = () => field('activity','활동명');
const program = () => field('program','프로그램명');
const start = () => field('startTime','시작 시각','time');
const end = () => field('endTime','종료 시각','time');
const facilitator = () => field('facilitator','진행 담당자');
const site = () => field('site','장소');
const result = () => field('result','결과');
const followUp = () => field('followUp','후속 조치','text',false);
const definitions: WorkspaceDefinition[] = [
  entry('4-1','resident','rehab',[
    field('therapy','치료 항목'), start(), end(), field('therapist','실제 치료 담당자 계정 또는 이메일'),
    choice('status','실시 여부',['실시','미실시']),field('observations','실시 내용 또는 미실시 사유'),
    field('scheduleId','연결 일정 번호','number',false)
  ]),
  entry('4-2','resident','rehab',[
    field('therapy','계획 치료 항목'), start(), end(), field('therapist','예정 담당자'),site(),
    choice('status','일정 상태',['예정','취소']), field('reason','취소 사유','text',false), field('scheduleId','취소할 일정 번호','number',false)
  ]),
  report('4-3','resident','rehab',['4-1']),
  report('4-4','resident','rehab',['4-2']),
  entry('5-1','resident','program',[
    program(), start(), end(), field('facilitator','실제 진행 담당자 계정 또는 이메일'),choice('attendance','참여 상태',['참여','불참','참여 취소']),
    field('response','활동 내용·참여 반응 또는 불참 사유'),field('scheduleId','연결 일정 번호','number',false)
  ]),
  entry('5-1-1','facility','program',[
    field('name','이름'),choice('role','구분',['외부 진행자','봉사자']),field('organization','소속','text',false),
    field('specialty','담당 활동'),choice('status','활동 상태',['활동 중','종료'])
  ]),
  entry('5-1-2','facility','program',[activity(),choice('category','교류 대상',['가족','지역사회','가족 및 지역사회']),
    field('partner','참여 대상·단체'),field('participants','참여 인원','number'),field('description','활동 내용'),result()]),
  entry('5-2','resident','program',[
    program(),start(),end(),site(),facilitator(),choice('status','일정 상태',['예정','취소']),field('reason','취소 사유','text',false), field('scheduleId','취소할 일정 번호','number',false)
  ]),
  entry('5-3','resident','program',[
    field('groupName','그룹명'),choice('assignment','변경 구분',['배정','해제']),field('reason','배정·해제 사유')
  ]),
  entry('5-4','facility','program',[
    program(),field('goal','목표'),field('audience','대상'),field('method','진행 방법'),field('duration','기준 시간(분)','number')
  ]),
  entry('5-5','facility','program',[
    program(),field('feedback','접수 의견'),field('review','검토 결과'),field('improvement','개선 조치','text',false)
  ]),
  entry('5-5-1','staff','program',[
    program(),field('duty','담당 업무'),start(),end(),field('description','수행 내용'),result()
  ]),
  entry('5-6','facility','program',[
    program(),field('until','계획 종료일','date'),field('goal','운영 목표'),field('audience','참여 대상'),
    field('frequency','운영 주기'),facilitator(),field('evaluation','평가 방법')
  ]),
  report('5-7','resident','program',['5-1']),
  report('5-8','resident','program',['5-1']),
  report('5-9','resident','program',['5-3']),
  report('5-10','resident','program',['5-2']),
  entry('6-1','facility','operations',[
    choice('meal','끼니',['아침','점심','저녁','간식']),field('menu','식단'),field('diet','식사 형태'),
    field('allergens','알레르기 표시','text',false)
  ]),
  entry('6-2','facility','operations',[
    site(),field('checkItem','점검 항목'),choice('status','결과',['정상','이상','재확인 완료']),
    field('findings','점검 내용'),followUp()
  ]),
  entry('6-3','facility','operations',[
    site(),field('checkItem','점검 항목'),field('cycle','점검 주기'),choice('status','상태',['예정','정상','이상','재확인 완료']),
    field('findings','점검 내용','text',false),followUp()
  ]),
  entry('6-3-1','resident','infection',[
    field('infection','감염명 또는 의심 증상'),choice('stage','관리 상태',['의심','발생','경과 관찰','종료']),
    field('measures','조치 내용'),followUp()
  ]),
  entry('6-4','facility','operations',[
    field('unit','적용 단위'),choice('status','일지 상태',['초안','검토 대기','확정','보완 필요','대상 제외']),
    field('summary','시설 업무·검토 내용'),field('reason','보완·제외 사유','text',false),field('previousId','변경 전 일지 번호','number',false)
  ]),
  entry('8-1','staff','personnel',[
    field('department','소속'),field('position','직종'),choice('employment','재직 변동',['입사','직무 변경','휴직','복직','퇴사']),
    field('reason','변동 사유','text',false)
  ]),
  entry('8-1-1','staff','personnel',[field('assignment','선임 담당 업무'),start(),end(),field('description','수행 내용'),followUp()]),
  entry('8-2','staff','personnel',[
    choice('shift','근무 구분',['주간','야간','당직','휴무']),field('startTime','시작 시각','time',false),
    field('endDate','종료일','date',false),field('endTime','종료 시각','time',false),field('unit','담당 구역','text',false)
  ]),
  entry('8-3','staff','personnel',[
    activity(),field('until','종료일','date'),choice('category','일정 구분',['교육','회의','행사','기타']),site()
  ]),
  entry('8-5','resident','casework',[
    field('caseKey','사례 식별명'),choice('stage','사례 단계',['후보 검토','선정','보류','제외','회의','조치 반영','후속 평가','종결','재검토']),
    field('evidence','근거 또는 선정 사유'),field('candidateKey','추천 근거 키','text',false),
    field('observedFrom','추천 관찰 시작일','date',false),field('observedTo','추천 관찰 종료일','date',false),
    field('minimum','추천 최소 발생 횟수','number',false),field('summary','단계별 결정·관찰 내용'),field('participants','참석자·직종별 의견','text',false),
    field('action','조치·목표','text',false),field('owner','조치 담당자','text',false),field('deadline','조치 기한','date',false),
    field('actionKey','조치 식별명','text',false),field('source','반영 근거 번호','text',false),field('reviewDate','후속 평가일','date',false)
  ]),
  entry('8-6','facility','personnel',[
    choice('category','회의 구분',['기관 회의','보호자 회의']),field('agenda','안건'),field('participants','참석자'),
    field('minutes','회의 내용'),field('decision','결정 사항'),followUp()
  ]),
  entry('8-7','staff','personnel',[
    choice('category','교육 구분',['인권','재난','구강','직무','임종']),activity(),field('instructor','강사'),
    field('duration','교육 시간(분)','number'),choice('status','이수 상태',['이수','미이수'])
  ]),
  entry('8-7-1','staff','personnel',[
    activity(),field('institution','교육 기관'),field('duration','이수 시간(분)','number'),choice('status','이수 상태',['이수','미이수']),
    field('certificate','이수 증빙 번호','text',false)
  ]),
  entry('8-8','facility','personnel',[field('volunteer','봉사자 또는 단체'),activity(),start(),end(),site(),field('description','활동 내용')]),
  entry('8-9','staff','personnel',[
    choice('category','확인 항목',['건강검진','근골격계 확인']),choice('status','진행 상태',['예정','완료','재확인 필요']),
    field('organization','확인 기관'),followUp()
  ]),
  entry('8-10','facility','personnel',[
    activity(),field('issue','개선 과제'),field('goal','목표'),field('measure','실행 내용'),field('evaluation','평가 결과','text',false)
  ]),
  report('8-11','staff','personnel',['8-1']),
  report('8-12','staff','personnel',['8-1-1','5-5-1','4-1','5-1','2-1','2-1-1','2-2','2-5','3-1','3-1-2','3-1-3','3-1-4','3-2']),
  entry('8-13','staff','personnel',[
    choice('category','휴가 구분',['연차','반차','유급휴일']),field('until','종료일','date'),
    field('days','사용 일수','number'),choice('status','상태',['신청','승인','반려','취소']),field('reason','사유','text',false),field('requestEntry','원래 신청 번호','number',false)
  ])
];
export default definitions;
