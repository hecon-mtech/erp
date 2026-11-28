import type {WorkspaceRow, WorkspaceValues} from '../workspace-types.ts';

export const visitBookingLimit = '면회 회차 예약 정원';
export const visitPeopleLimit = '면회 회차 인원 정원';

const moneyFields: Record<string,string[]> = {
  '7-1':['careCharge','extraCharge'], '7-2':['amount'], '7-2-1':['eligible'],
  '7-10':['rate','extraCharge'], '9-3':['amount'], '9-4':['amount'], '10-2-1':['before','after'],
  '11-2':['amount'],'11-3':['amount'],'11-5':['personnel','revenue']
};
const positiveFields: Record<string,string[]> = {
  '7-1':['draftId'],'7-2':['amount','invoiceId','sourceId'],'7-2-1':['receiptId','eligible'],
  '7-3':['invoiceId'],'7-10':['days'],'9-2':['capacity'],'10-3':['deliveryId'],
  '10-7':['bookingId','visitors'],'11-5':['revenue']
};

export function administrationValidate(code:string, v:WorkspaceValues) {
  for(const key of moneyFields[code] ?? []){
    if(v[key]!=null && (!Number.isSafeInteger(v[key]) || Number(v[key])<0))
      throw Error('금액은 0 이상의 원 단위 정수로 입력해 주세요.');
  }
  for(const key of positiveFields[code] ?? []){
    if(v[key]!=null && (!Number.isSafeInteger(v[key]) || Number(v[key])<1))
      throw Error('번호, 인원, 건수와 거래 금액은 양의 정수로 입력해 주세요.');
  }
  if(v.from && v.until && v.from>v.until) throw Error('종료일이 시작일보다 빠릅니다.');
  if(code==='7-10' && v.mode==='직접 입력' && (v.rate==null || v.days==null)) throw Error('직접 산정할 단가와 일수가 필요합니다.');
  if(code==='7-10' && v.mode==='등록 수가 기간별 적용' && (!v.from || !v.until || !v.item)) throw Error('등록 급여 항목과 적용 기간이 필요합니다.');
  if(code==='7-10' && (Number(v.percent)<0 || Number(v.percent)>100)) throw Error('부담률은 0~100% 범위로 입력해 주세요.');
  if(code==='9-1-1' && [visitBookingLimit,visitPeopleLimit].includes(String(v.key)) &&
      (!/^[1-9]\d*$/.test(String(v.value)) || !Number.isSafeInteger(Number(v.value))))
    throw Error('면회 회차의 예약·인원 정원은 양의 정수로 입력해 주세요.');
  if(code==='10-5'){
    let target:URL;
    try { target=new URL(String(v.url)); } catch { throw Error('홈페이지 주소를 확인해 주세요.'); }
    if(target.protocol!=='https:' || target.username || target.password)
      throw Error('사용자 인증정보가 포함되지 않은 HTTPS 주소를 입력해 주세요.');
  }
}

// Derived values always use the persisted source values. No facility-specific rounding is assumed.
export function administrationReport(code:string, rows:WorkspaceRow[]):WorkspaceRow[] {
  if(code==='7-6' || code==='9-6'){
    const confirmed=rows.filter(r=>r.values.state==='확정');
    if(code==='7-6') return confirmed;
    const totals=new Map<string,WorkspaceRow>();
    for(const row of confirmed){
      const year=row.date.slice(0,4);
      const key=year+'|'+row.subjectId;
      const total=totals.get(key) ?? {...row,values:{'청구 확정 연도':year,'확정 건수':0,'본인부담금 (원)':0,'비급여 (원)':0,'총액 (원)':0}};
      for(const [column,amount] of Object.entries({
        '확정 건수':1,'본인부담금 (원)':Number(row.values.careCharge),'비급여 (원)':Number(row.values.extraCharge),
        '총액 (원)':Number(row.values.careCharge)+Number(row.values.extraCharge)
      })) total.values[column]=Number(total.values[column])+amount;
      totals.set(key,total);
    }
    return [...totals.values()];
  }
  if(code==='7-7') return rows.filter(r=>r.values.kind==='입금');
  if(code==='7-8') return rows.filter(r=>r.values.kind==='수납 대사');
  if(code==='7-9') return rows.filter(r=>r.values.kind==='수납 대사' || r.values.kind==='환불');
  if(code==='10-9') return rows.filter(r=>r.code==='10-2' || (r.code==='10-2-1' && r.values.stage==='전달 확인'));
  if(code==='7-10') return rows.map(r=>({...r,values:{...r.values,'예상 부담금 (원·반올림 전)':Number(r.values['기간별 수가 합계 (원)'] ?? Number(r.values.rate)*Number(r.values.days))*Number(r.values.percent)/100+Number(r.values.extraCharge)}}));
  if(code==='11-5') return rows.map(r=>({...r,values:{...r.values,'인건비 비중 (%)':Number((Number(r.values.personnel)/Number(r.values.revenue)*100).toFixed(2))}}));
  return rows;
}
