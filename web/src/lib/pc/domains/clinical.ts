import type {WorkspaceDefinition} from '../workspace-types.ts';

type Field = NonNullable<WorkspaceDefinition['fields']>[number];

const text = (key:string,label:string,required=true):Field => ({key,label,type:'text',required});
const number = (key:string,label:string,required=true):Field => ({key,label,type:'number',required});
const time = (key:string,label:string,required=true):Field => ({key,label,type:'time',required});
const date = (key:string,label:string,required=true):Field => ({key,label,type:'date',required});
const choice = (key:string,label:string,options:string[],required=true):Field => ({key,label,type:'choice',options,required});
const outcome = () => choice('outcome','제공 상태',['제공','미제공','대상 아님']);
const reason = () => text('reason','미제공·대상 제외 사유',false);
const careKind = ['개인위생','옷 갈아입기','이동','배변 도움','구강 관리','체위변경','기능 유지','정서 지원','기타'];
const nursingKind = ['건강 측정','투약','배설·관 관리','욕창 간호','외부 진료','계약의사 진료','관절 관찰','기타 간호'];
const nursingSources = ['3-1','3-1-2','3-1-3','3-1-4','3-2'];
const dailySources = ['2-1','2-1-1','2-2','2-3','2-4','2-5'];
const record=(code:string,permissionGroup:string,fields:Field[]):WorkspaceDefinition=>({code,subject:'resident',permissionGroup,fields});
const report=(code:string,permissionGroup:string,sources:string[]):WorkspaceDefinition=>({code,subject:'resident',permissionGroup,sources});

export default [
  record('1-1-1','admissions',[
    number('applicationId','최초 대기 접수 번호',false),choice('stage','진행 상태',['접수','상담','입소 예정','입소 완료','철회']),
    text('contact','신청인·연락 방법'),date('desiredDate','희망 입소일',false),
    text('note','진행 내용'),text('reason','철회 사유',false)
  ]),
  record('1-6','admissions',[
    choice('kind','문서 종류',['가족 소식','안내문','연계 문서']),
    text('title','문서명'),text('recipient','수령인'),choice('channel','제공 경로',['대면','우편','기타']),
    choice('delivery','제공 상태',['준비','제공 완료','반송']),text('evidence','제공 증빙·참조번호',false)
  ]),
  record('1-7','admissions',[
    choice('kind','확인 항목',['건강검진','인권 확인']),choice('status','상태',['예정','완료','미실시']),
    text('finding','확인 결과·미실시 사유'),text('followUp','후속 조치',false)
  ]),
  report('1-11','nursing',['3-1','3-2']),
  report('1-12','admissions',['1-6']),
  record('2-1','care',[
    time('time','제공 시각'),choice('service','서비스',careKind), outcome(),
    number('count','제공 횟수'),text('observation','관찰 내용',false),text('action','조치',false),reason()
  ]),
  report('2-1-2','nursing',['3-1']),
  report('2-1-3','care',['2-1','2-1-1','2-2','2-4','2-5']),
  record('2-1-4','care',[
    text('food','음식'),choice('preference','선호',['선호','비선호','섭취 어려움']),
    text('source','확인 경위'),text('action','식사 제공 시 반영 내용'),date('reviewDate','재확인 예정일',false)
  ]),
  record('2-2','care',[
    time('time','관찰 시각'),choice('kind','배설 구분',['배뇨','배변']),choice('status','관찰 결과',['배설 확인','배설 없음','관찰 불가']),
    number('volume','소변량(mL)',false),text('observation','관찰 내용'),text('action','조치',false)
  ]),
  record('2-3','care',[
    number('scheduleId','목욕 예정 기록 번호',false),date('scheduledDate','예정일'),time('time','예정 시각'),choice('status','실시 상태',['예정','실시','취소','거부']),
    time('actualTime','실제 제공 시각',false),choice('method','목욕 방법',['전신','부분','침상','샤워']),
    text('reason','취소·거부 사유',false),text('observation','관찰 내용',false)
  ]),
  record('2-4','care',[
    time('start','시작 시각'),date('endDate','해제일',false),time('end','해제 시각',false),
    text('reason','제한 사유'),text('alternative','선행 대체 조치'),text('action','제한 중 조치'),
    text('observation','상태 관찰'),text('notification','보호자 설명 내용')
  ]),
  record('2-5','care',[
    time('time','조치 시각'),choice('kind','조치 구분',['요양 조치','식사 조치','화장실 도움']),
    text('action','조치 내용'),text('observation','관찰 결과',false)
  ]),
  report('2-6','care',['2-3']),
  report('2-7','care',['2-1','3-2']),
  report('2-8','care',['2-2']),
  report('2-9','care',dailySources),
  report('2-10','care',dailySources),
  record('3-1','nursing',[
    time('time','실시 시각'),choice('kind','기록 구분',nursingKind),outcome(),
    text('detail','측정 항목·약품명·관리 부위 또는 진료 내용'),text('value','측정값·투약량',false),
    text('unit','측정·투약 단위',false),text('provider','진료기관·의사',false),
    text('observation','관찰 결과',false),text('action','조치·처방 확인',false),reason()
  ]),
  report('3-1-1','nursing',nursingSources),
  record('3-1-2','nursing',[
    time('time','측정 시각'),number('weight','체중(kg)'),text('observation','측정 조건·특이사항',false)
  ]),
  record('3-1-3','nursing',[
    time('time','확인 시각'),text('finding','구강 상태'),text('action','시행 조치'),text('followUp','추후 확인 사항',false)
  ]),
  record('3-1-4','nursing',[
    time('start','발생 시각'),text('finding','발견 당시 상태'),text('action','대응 내용'),
    text('outcome','대응 결과'),text('notification','보호자·의료기관 연락 내역',false)
  ]),
  record('3-2','nursing',[
    time('time','시행 시각'),choice('activity','예방 활동',['피부 관찰','체위변경','압력 경감','피부 보호']),
    text('site','부위'),text('finding','피부 상태'),text('action','시행 내용'),text('followUp','재확인 사항',false)
  ]),
  report('3-3','nursing',['3-1','3-2']),
  report('3-5','nursing',['2-2','3-1']),
  report('3-6','nursing',nursingSources),
  report('3-7','nursing',['3-1']),
  report('3-8','nursing',['3-1']),
  report('3-9','nursing',['3-1'])
] satisfies WorkspaceDefinition[];
