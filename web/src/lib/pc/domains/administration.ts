import type { WorkspaceDefinition } from '../workspace-types.ts';

type Field = NonNullable<WorkspaceDefinition['fields']>[number];
type Subject = WorkspaceDefinition['subject'];
const text = (key:string,label:string,required=true):Field => ({key,label,type:'text',required});
const number = (key:string,label:string,required=true):Field => ({key,label,type:'number',required});
const date = (key:string,label:string,required=true):Field => ({key,label,type:'date',required});
const time = (key:string,label:string,required=true):Field => ({key,label,type:'time',required});
const choice = (key:string,label:string,...options:string[]):Field => ({key,label,type:'choice',options,required:true});
const form = (code:string,subject:Subject,permissionGroup:string,fields:Field[]):WorkspaceDefinition =>
  ({code,subject,permissionGroup,fields});
const report = (code:string,subject:Subject,permissionGroup:string,...sources:string[]):WorkspaceDefinition =>
  ({code,subject,permissionGroup,sources});
const billing = 'billing', family = 'family', facility = 'facility', payroll = 'payroll';

export default [
  form('7-1','resident',billing,[
    choice('state','청구 단계','초안','확정'),number('draftId','확정할 초안 번호',false),
    date('from','청구 시작일'),date('until','청구 종료일'),number('careCharge','본인부담금 (원)'),
    number('extraCharge','비급여 (원)'),text('basis','산정 근거 또는 계약 문서 번호')]),
  form('7-2','resident',billing,[
    choice('kind','거래 구분','입금','수납 대사','환불'),number('amount','금액 (원)'),text('evidence','거래 증빙 번호'),
    number('invoiceId','확정 청구 번호 (수납·환불)',false),number('sourceId','원 입금 또는 수납 번호 (수납·환불)',false)]),
  form('7-2-1','resident',billing,[
    number('receiptId','수납 대사 번호'),number('eligible','공제 자료 대상액 (원)'),text('basis','대상액 확인 근거')]),
  form('7-3','resident',billing,[
    number('invoiceId','확정 청구 번호'),text('action','미수 후속 조치'),date('nextReview','후속 확인일')]),
  report('7-6','resident',billing,'7-1'),report('7-7','resident',billing,'7-2'),
  report('7-8','resident',billing,'7-2'),report('7-9','resident',billing,'7-2'),
  form('7-10','resident',billing,[
    choice('mode','산정 방식','직접 입력','등록 수가 기간별 적용'),number('rate','직접 입력 단가 (원)',false),
    number('days','직접 입력 일수',false),text('item','등록 급여 항목명',false),date('from','조회 시작일',false),date('until','조회 종료일',false),
    number('percent','확인된 본인부담률 (%)'),
    number('extraCharge','비급여 합계 (원)'),text('basis','적용 조건·출처')]),
  form('9-1','facility',facility,[
    text('institutionId','장기요양기관 기호'),text('name','기관명'),text('address','주소'),text('phone','대표 전화')]),
  form('9-1-1','facility',facility,[text('key','설정 항목'),text('value','설정값'),text('basis','변경 근거')]),
  form('9-2','facility',facility,[text('building','건물'),text('floor','층'),text('room','생활실'),
    number('capacity','정원'),choice('status','사용 상태','사용','사용 중지')]),
  form('9-3','facility',billing,[text('item','요금 항목'),choice('category','종류','급여','비급여'),
    number('amount','단가 (원)'),text('unit','산정 단위'),date('from','적용 시작일'),date('until','적용 종료일',false),text('basis','고시 또는 시설 결정 근거')]),
  form('9-4','facility',facility,[text('product','제품명'),number('amount','외부 납부 확인액 (원)'),
    text('evidence','외부 납부 확인 증빙 번호'),date('from','이용 시작일'),date('until','이용 종료일')]),
  form('9-5','facility',facility,[choice('category','운영 구분','영상장비','차량','비품','고충','특별침실'),
    text('name','대상'),text('activity','처리 내용'),text('followUp','후속 조치',false)]),
  report('9-6','resident',billing,'7-1'),
  form('10-2','resident',family,[text('document','제공내역 문서 번호·버전'),text('recipient','수령인'),
    choice('method','제공 방식','현장 교부','우편','직원 확인 전자 전달'),text('evidence','제공 확인 근거')]),
  form('10-2-1','resident',family,[text('item','변경 항목'),choice('category','변경 구분','급여','비급여','급여 및 비급여'),
    text('unit','단위'),number('noticeId','최초 안내문 번호 (후속 단계)',false),number('before','변경 전 단가 (원)'),number('after','변경 후 단가 (원)'),
    date('effective','시행일'),text('reason','변경 사유'),choice('stage','기록 단계','안내문 작성','전달 확인','설명','서명 확인','계약 변경 확정'),
    text('evidence','대상 문서 버전 및 단계별 증빙')]),
  form('10-3','resident',family,[number('deliveryId','제공내역 안내 번호'),text('reader','열람한 보호자'),
    time('readTime','열람 확인 시각'),text('evidence','열람 확인 근거')]),
  form('10-4','facility',family,[text('title','제목'),text('content','게시 내용'),choice('audience','공개 대상','직원','연결된 보호자'),
    date('from','게시 시작일'),date('until','게시 종료일',false)]),
  form('10-5','facility',family,[text('url','기관 홈페이지 HTTPS 주소'),text('title','연계 페이지명'),
    choice('status','연계 상태','사용','공개 승인','해제'),number('institutionRecordId','공개할 기관 기본사항 기록 번호',false),
    choice('contact','공개할 연락 정보','기관명만','기관명·대표 전화','기관명·주소','기관명·대표 전화·주소'),
    number('publicationId','해제할 공개 승인 번호',false)]),
  form('10-6','resident',family,[text('account','보호자 계정 식별자'),text('relationship','수급자와의 관계'),
    choice('status','연결 상태','승인','해제'),choice('scope','보호자 공개 범위','연결만','월간 제공일','월간 제공일 및 식사 제공 내역'),text('basis','동의 또는 해제 근거')]),
  form('10-7','resident',family,[choice('status','예약·방문 상태','승인 대기','예약 확정','시간 변경','반려','취소','방문 중','방문 완료','미방문','당일 방문'),
    number('bookingId','최초 예약 또는 당일 방문 번호',false),time('slot','예정 시각'),text('place','면회 장소'),
    number('visitors','면회객 인원'),date('eventDate','상태 확인일 (생략 시 예약일)',false),time('eventTime','상태 확인 시각'),text('note','확인 내용',false)]),
  form('10-8','facility',family,[choice('action','처리','태그 등록','순회 스캔','태그 해제'),text('tag','스캔 값·태그 식별자'),
    text('place','등록할 장소',false),text('result','관찰 사항 또는 해제 사유',false)]),
  report('10-9','resident',family,'10-2','10-2-1'),
  form('10-10','facility',family,[text('title','출력 제목'),text('criterion','평가 항목'),
    text('source','근거 문서 번호·버전'),text('summary','근거 요약')]),
  form('11-2','staff',payroll,[date('from','적립 대상 시작일'),date('until','적립 대상 종료일'),number('amount','적립액 (원)'),text('basis','적립 확인 자료 번호')]),
  form('11-3','staff',payroll,[choice('basisType','계약 단위','월급','시급','일급'),number('amount','계약 단가 (원)'),
    date('from','계약 시작일'),date('until','계약 종료일',false),text('document','계약 문서 번호·버전')]),
  form('11-4','facility',payroll,[text('item','수당·공제 항목'),choice('category','구분','수당','공제'),
    text('calculation','계산 방법·단위'),date('from','적용 시작일'),date('until','적용 종료일',false),text('basis','결정 근거')]),
  form('11-5','facility',payroll,[date('from','집계 시작일'),date('until','집계 종료일'),
    number('personnel','인건비 합계 (원)'),number('revenue','비중 산정 분모 금액 (원)'),text('basis','분자·분모 집계 근거')]),
] satisfies WorkspaceDefinition[];
