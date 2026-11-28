export const fileNames={
  eligibility:'인정서·이용계획 확인',guardian:'보호자 연락·공개 권한',contract:'계약',
  plan_explanation:'계획 설명·동의',external:'외부 제출'
};
export type FileKind=keyof typeof fileNames;
export type FileField={key:string;label:string;type:'text'|'date'|'choice';options?:string[];required?:boolean};
const text=(key:string,label:string,required=true):FileField=>({key,label,type:'text',required});
const date=(key:string,label:string):FileField=>({key,label,type:'date',required:true});
const choice=(key:string,label:string,options:string[]):FileField=>({key,label,type:'choice',options,required:true});
export const fileFields:Record<FileKind,FileField[]>={
  eligibility:[choice('document','문서 종류',['장기요양인정서','개인별장기요양이용계획서']),date('issuedOn','발급일'),text('recognitionNumber','장기요양인정번호',false),
    date('from','유효 시작일'),date('until','유효 종료일'),text('service','급여 종류'),text('finding','확인 결과')],
  guardian:[text('name','보호자 성명'),text('relation','관계'),text('contact','연락 방법'),
    choice('disclosure','확인된 정보 제공 권한',['미동의','승인','철회']),text('scope','승인 범위·확인 내용')],
  contract:[date('from','계약 시작일'),date('until','계약 종료일'),text('fee','적용 요금과 수가 기준 버전'),
    text('consents','동의 항목'),text('template','계약 템플릿 버전'),text('exception','기간 불일치 또는 인정 미확인 사유',false)],
  plan_explanation:[text('recipient','설명 대상자'),text('scope','설명 내용')],
  external:[choice('task','제출 업무',['입소 보고','퇴소 보고','계약 통보','계획 통보']),text('agency','제출 기관'),
    date('due','제출 기한'),text('method','제출 방법')]
};
export const fileStages={
  registered:'등록',draft:'초안',explained:'설명',signed:'서명',confirmed:'확정',consented:'동의',
  declined:'동의 거부',prepared:'준비',submitted:'제출',received:'접수',returned:'보완 요청',failed:'실패'
};
export type FileStage=keyof typeof fileStages;
export const initialStage:Record<FileKind,FileStage>={eligibility:'registered',guardian:'registered',contract:'draft',plan_explanation:'draft',external:'prepared'};
export function nextStages(kind:FileKind,current:FileStage):FileStage[]{
  if(kind==='contract')return current==='draft'?['explained']:current==='explained'?['signed']:current==='signed'?['confirmed']:[];
  if(kind==='plan_explanation')return current==='draft'?['explained']:current==='explained'?['consented','declined']:[];
  if(kind==='external')return ['prepared','failed','returned'].includes(current)?['submitted','failed']:current==='submitted'?['received','returned','failed']:[];
  return [];
}
