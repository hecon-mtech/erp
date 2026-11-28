import {preparePatrol} from './patrol.ts';
import {preparePublication} from './facility-publication.ts';
import type {DatabaseSync} from 'node:sqlite';
import type {WorkspaceRow,WorkspaceValues} from '../../pc/workspace-types.ts';
import {visitBookingLimit,visitPeopleLimit} from '../../pc/domains/administration-rules.ts';

type Saved={id:number;record_date:string;values_json:string};
function reference(db:DatabaseSync,code:string,id:unknown,resident:string|null):Saved & {v:WorkspaceValues}{
  if(!Number.isSafeInteger(id) || Number(id)<1) throw Error('연결할 원기록 번호가 필요합니다.');
  const row=db.prepare('SELECT id,record_date,values_json FROM pc_record WHERE id=? AND menu_code=? AND resident_id=?')
    .get(Number(id),code,resident) as Saved|undefined;
  if(!row) throw Error('이 수급자의 해당 원기록을 찾을 수 없습니다.');
  return {...row,v:JSON.parse(row.values_json)};
}
function transactions(db:DatabaseSync,subject:string|null,invoiceId:number) {
  return db.prepare(`SELECT values_json FROM pc_record WHERE menu_code='7-2' AND resident_id=?
    AND json_extract(values_json,'$.invoiceId')=?`).all(subject,invoiceId)
    .map(r=>JSON.parse(String(r.values_json)) as WorkspaceValues);
}
function balance(db:DatabaseSync,row:WorkspaceRow) {
  const invoice=reference(db,'7-1',row.values.invoiceId,row.subjectId);
  if(invoice.v.state!=='확정' || invoice.record_date>row.date) throw Error('거래일 이전에 확정된 청구 번호가 필요합니다.');
  const total=Number(invoice.v.careCharge)+Number(invoice.v.extraCharge);
  const ledger=transactions(db,row.subjectId,invoice.id);
  const paid=ledger.reduce((amount,t)=>amount+(t.kind==='환불'?-1:1)*Number(t.amount),0);
  return {remaining:total-paid,ledger};
}
function invoiceWrite(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  if(v.state==='초안'){
    if(v.draftId!=null) throw Error('초안에는 확정할 초안 번호를 지정할 수 없습니다.');
    return;
  }
  const draft=reference(db,'7-1',v.draftId,row.subjectId);
  if(draft.v.state!=='초안' || draft.record_date>row.date ||
    ['from','until','careCharge','extraCharge','basis'].some(key=>draft.v[key]!==v[key]))
    throw Error('확정하려는 초안의 기간·금액·근거와 일치해야 합니다.');
  const confirmed=db.prepare(`SELECT id FROM pc_record WHERE menu_code='7-1' AND resident_id=?
    AND values_json->>'state'='확정' AND values_json->>'draftId'=?`).get(row.subjectId,draft.id);
  if(confirmed) throw Error('이미 확정된 청구 초안입니다.');
}
function transactionWrite(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  if(db.prepare(`SELECT 1 FROM pc_record WHERE menu_code='7-2' AND values_json->>'kind'=? AND values_json->>'evidence'=?`).get(v.kind,v.evidence))
    throw Error('이미 등록한 종류와 증빙 번호의 거래입니다.');
  if(v.kind==='입금'){
    if(v.invoiceId!=null || v.sourceId!=null) throw Error('입금은 별도 수납 대사에서 청구와 연결합니다.');
    return;
  }
  const source=reference(db,'7-2',v.sourceId,row.subjectId);
  const {remaining,ledger}=balance(db,row);
  if(source.record_date>row.date) throw Error('원거래보다 앞선 거래를 입력할 수 없습니다.');
  if(v.kind==='수납 대사'){
    if(source.v.kind!=='입금') throw Error('원 입금 번호를 선택해 주세요.');
    const allocated=db.prepare(`SELECT coalesce(sum(values_json->>'amount'),0) AS used FROM pc_record
      WHERE menu_code='7-2' AND values_json->>'kind'='수납 대사' AND values_json->>'sourceId'=?`).get(source.id)!;
    if(Number(v.amount)>Number(source.v.amount)-Number(allocated.used) || Number(v.amount)>remaining)
      throw Error('미배정 입금액 또는 미수 잔액을 초과합니다.');
  }else{
    if(source.v.kind!=='수납 대사' || source.v.invoiceId!==v.invoiceId) throw Error('같은 청구의 수납 번호가 필요합니다.');
    const refunded=ledger.filter(t=>t.kind==='환불' && t.sourceId===source.id).reduce((sum,t)=>sum+Number(t.amount),0);
    if(Number(v.amount)>Number(source.v.amount)-refunded) throw Error('원 수납액의 환불 가능 잔액을 초과합니다.');
  }
}
function capacity(db:DatabaseSync,key:string,date:string) {
  const row=db.prepare(`SELECT values_json->>'value' AS limit_value FROM pc_record WHERE menu_code='9-1-1'
    AND values_json->>'key'=? AND record_date<=? ORDER BY record_date DESC,id DESC LIMIT 1`).get(key,date);
  if(!row) throw Error('9-1-1 초기 설정에서 '+key+'을 설정해 주세요.');
  return Number(row.limit_value);
}
function checkSlot(row:WorkspaceRow,db:DatabaseSync) {
  const reserved=db.prepare(`WITH candidates AS (
      SELECT DISTINCT coalesce(values_json->>'bookingId',id) AS booking FROM pc_record WHERE menu_code='10-7'
        AND record_date=? AND values_json->>'place'=? AND values_json->>'slot'=?
    ),events AS (
      SELECT p.*,c.booking,row_number() OVER(PARTITION BY c.booking ORDER BY p.id DESC) AS seq
      FROM candidates c JOIN pc_record p ON p.menu_code='10-7' AND coalesce(p.values_json->>'bookingId',p.id)=c.booking
    ) SELECT count(*) bookings,coalesce(sum(values_json->>'visitors'),0) people FROM events
      WHERE seq=1 AND record_date=? AND values_json->>'place'=? AND values_json->>'slot'=? AND booking IS NOT ?
        AND values_json->>'status' IN ('예약 확정','방문 중','당일 방문','방문 완료')`)
    .get(row.date,row.values.place,row.values.slot,row.date,row.values.place,row.values.slot,row.values.bookingId??null)!;
  if(Number(reserved.bookings)+1>capacity(db,visitBookingLimit,row.date) ||
     Number(reserved.people)+Number(row.values.visitors)>capacity(db,visitPeopleLimit,row.date))
    throw Error('이 회차의 예약 또는 방문 인원 정원을 초과합니다.');
}
function visitWrite(row:WorkspaceRow,db:DatabaseSync){
  const v=row.values;
  const eventDate=String(v.eventDate ?? row.date);
  if(['방문 중','방문 완료','당일 방문','미방문'].includes(String(v.status)) && eventDate<row.date) throw Error('예약일 전에 실제 방문·미방문을 기록할 수 없습니다.');
  if(v.status==='승인 대기' || v.status==='당일 방문'){
    if(v.bookingId!=null) throw Error('새 예약 또는 당일 방문에는 기존 예약 번호를 넣을 수 없습니다.');
  }else{
    const booking=reference(db,'10-7',v.bookingId,row.subjectId);
    if(!['승인 대기','당일 방문'].includes(String(booking.v.status))) throw Error('최초 예약 번호가 필요합니다.');
    const last=db.prepare(`SELECT record_date,values_json FROM pc_record WHERE menu_code='10-7' AND (id=? OR values_json->>'bookingId'=?)
      ORDER BY id DESC LIMIT 1`).get(booking.id,booking.id)!;
    const previous=JSON.parse(String(last.values_json)) as WorkspaceValues;
    if(v.status!=='시간 변경' && (last.record_date!==row.date || ['slot','place','visitors'].some(key=>previous[key]!==v[key])))
      throw Error('현재 예약과 날짜·회차·장소·인원이 일치해야 합니다.');
    const transitions:Record<string,string[]>={'승인 대기':['예약 확정','반려','취소'],'예약 확정':['시간 변경','방문 중','취소','미방문'],'방문 중':['방문 완료'],'당일 방문':['방문 완료']};
    if(!transitions[String(previous.status)]?.includes(String(v.status))) throw Error('현재 예약·방문 상태에서 처리할 수 없습니다.');
    if(eventDate+'T'+v.eventTime<String(previous.eventDate??last.record_date)+'T'+previous.eventTime) throw Error('이전 상태의 확인 시각 이후로 입력해 주세요.');
  }
  if(v.status==='시간 변경'){
    if(!v.note) throw Error('변경 사유를 입력해 주세요.');
    v.status='예약 확정';
    v['처리']='시간 변경';
  }
  if(v.status==='예약 확정') checkSlot(row,db);
  if(['예약 확정','방문 중','당일 방문'].includes(String(v.status))){
    const instant=Math.floor(Date.parse((v.status==='예약 확정'?row.date:eventDate)+'T'+(v.status==='예약 확정'?v.slot:v.eventTime)+':00+09:00')/1000);
    const active=db.prepare(`SELECT a.id,EXISTS(SELECT 1 FROM outing o WHERE o.admission_id=a.id
      AND o.departed_at<=? AND (o.returned_at IS NULL OR o.returned_at>?)) AS away FROM admission a
      WHERE a.resident_id=? AND a.admitted_at<=? AND (a.discharged_at IS NULL OR a.discharged_at>?)`)
      .get(instant,instant,row.subjectId,instant,instant);
    if((!active || active.away) && !v.note) throw Error('예약 시점의 재원·외출 상태 충돌을 검토하고 사유를 남겨 주세요.');
  }
}
// Effective-dated records remain immutable. A later open-ended revision supersedes its
// predecessor, and explicitly closed periods must finish before their successor starts.
function validateEffectivePeriod(row:WorkspaceRow, db:DatabaseSync) {
  const fields:Record<string,string[]>={'9-3':['item','category','unit'],'11-3':[],'11-4':['item','category']};
  const match=fields[row.code];
  if(!match) return;
  const previous=db.prepare(`SELECT values_json FROM pc_record WHERE menu_code=?
    AND staff_id IS ? ORDER BY id DESC`).all(row.code,row.code==='11-3'?row.subjectId:null);
  for(const r of previous){
    const values=JSON.parse(String(r.values_json)) as WorkspaceValues;
    if(match.some(key=>values[key]!==row.values[key])) continue;
    if(values.from===row.values.from) throw Error('같은 적용 시작일의 기준 또는 계약이 존재합니다.');
    const earlier=values.from<row.values.from?values:row.values;
    const later=earlier===values?row.values:values;
    if(earlier.until && earlier.until>=later.from) throw Error('명시한 적용 기간이 기존 기준 또는 계약과 겹칩니다.');
  }
}
function snapshotTariffs(row:WorkspaceRow,db:DatabaseSync) {
  const v=row.values;
  if(v.mode!=='등록 수가 기간별 적용') return;
  const start=Date.parse(v.from+'T00:00:00+09:00')/1000;
  const finish=Date.parse(v.until+'T00:00:00+09:00')/1000+86400;
  if(finish-start>366*86400) throw Error('기간별 간이 산정은 한 번에 366일 이내로 선택해 주세요.');
  const tariffs=db.prepare(`SELECT id,values_json FROM pc_record WHERE menu_code='9-3'
    AND values_json->>'category'='급여' AND values_json->>'item'=? AND values_json->>'unit' IN ('일','1일')
    AND values_json->>'from'<=? ORDER BY values_json->>'from' DESC,id DESC`).all(v.item,v.until)
    .map(r=>({id:Number(r.id),v:JSON.parse(String(r.values_json)) as WorkspaceValues}));
  const stays=db.prepare(`SELECT admitted_at,discharged_at FROM admission WHERE resident_id=? AND admitted_at<?
    AND (discharged_at IS NULL OR discharged_at>?)`).all(row.subjectId,finish,start);
  const absences=db.prepare(`SELECT departed_at,returned_at FROM outing o JOIN admission a ON o.admission_id=a.id
    WHERE a.resident_id=? AND o.kind='overnight' AND o.departed_at<? AND (o.returned_at IS NULL OR o.returned_at>?)`).all(row.subjectId,finish,start);
  let total=0,days=0,away=0;
  const segments:{id:number;from:string;until:string;days:number;amount:number}[]=[];
  for(let time=start;time<finish;time+=86400){
    if(!stays.some(s=>Number(s.admitted_at)<time+86400 && (s.discharged_at===null || Number(s.discharged_at)>time))) continue;
    const date=new Date((time+9*3600)*1000).toISOString().slice(0,10);
    const tariff=tariffs.find(r=>r.v.from<=date);
    if(!tariff || (tariff.v.until && tariff.v.until<date)) throw Error(date+'에 유효한 일 단위 급여 항목이 없습니다.');
    if(absences.some(a=>Number(a.departed_at)<time+86400 && (a.returned_at===null || Number(a.returned_at)>time))) away++;
    const amount=Number(tariff.v.amount);
    total+=amount;days++;
    const last=segments.at(-1);
    if(last && last.id===tariff.id && Date.parse(date)-Date.parse(last.until)===86400000){last.days++;last.until=date;}
    else segments.push({id:tariff.id,from:date,until:date,days:1,amount});
  }
  if(!days) throw Error('해당 기간에 실제 입소 기록이 없습니다.');
  if(!Number.isSafeInteger(total)) throw Error('산정 금액이 허용 범위를 초과합니다.');
  v['기간별 수가 합계 (원)']=total;
  v['재원 기간과 겹친 일수']=days;
  v['외박과 겹친 일수 (감면 전)']=away;
  v['적용 수가 원기록']=segments.map(s=>s.from+' ~ '+s.until+' · '+s.days+'일 × '+s.amount+'원 (#'+s.id+')').join(' / ');
}
export function beforeAdministrationWrite(row:WorkspaceRow, db:DatabaseSync){
  validateEffectivePeriod(row,db);
  const v=row.values;
  switch(row.code){
    case '7-1': invoiceWrite(row,db); break;
    case '7-2': transactionWrite(row,db); break;
    case '7-10': snapshotTariffs(row,db); break;
    case '7-2-1': {
      const receipt=reference(db,'7-2',v.receiptId,row.subjectId);
      if(receipt.v.kind!=='수납 대사' || receipt.record_date>row.date) throw Error('이미 대사된 수납 기록이 필요합니다.');
      const remaining=Number(receipt.v.amount)-transactions(db,row.subjectId,Number(receipt.v.invoiceId))
        .filter(t=>t.kind==='환불' && t.sourceId===receipt.id).reduce((sum,t)=>sum+Number(t.amount),0);
      const issued=db.prepare(`SELECT coalesce(sum(values_json->>'eligible'),0) AS total FROM pc_record
        WHERE menu_code='7-2-1' AND values_json->>'receiptId'=?`).get(receipt.id)!;
      if(Number(v.eligible)>remaining-Number(issued.total)) throw Error('환불과 기존 발급액을 제외한 수납액을 초과합니다.');
      break;
    }
    case '7-3':
      if(balance(db,row).remaining<=0) throw Error('해당 청구의 미수 잔액이 없습니다.');
      if(v.nextReview<row.date) throw Error('조치일 이후의 후속 확인일을 입력해 주세요.');
      break;
    case '9-4': {
      if(db.prepare(`SELECT 1 FROM pc_record WHERE menu_code='9-4' AND values_json->>'evidence'=? AND values_json->>'product'=?`)
        .get(v.evidence,v.product)) throw Error('이미 처리한 제품의 납부 증빙입니다.');
      if(db.prepare(`SELECT 1 FROM pc_record WHERE menu_code='9-4' AND values_json->>'product'=?
        AND values_json->>'from'<=? AND values_json->>'until'>=?`).get(v.product,v.until,v.from))
        throw Error('해당 제품의 등록된 이용 기간과 겹칩니다.');
      break;
    }
    case '10-2-1': {
      if(v.stage==='안내문 작성'){
        if(v.noticeId!=null) throw Error('최초 안내문에는 기존 안내문 번호를 입력할 수 없습니다.');
        break;
      }
      const notice=reference(db,row.code,v.noticeId,row.subjectId);
      if(notice.v.stage!=='안내문 작성' || notice.record_date>row.date ||
          ['item','category','before','after','unit','effective','reason'].some(k=>notice.v[k]!==v[k]))
        throw Error('해당 수급자의 최초 안내문과 동일한 변경 내용이 필요합니다.');
      if(db.prepare(`SELECT 1 FROM pc_record WHERE menu_code='10-2-1' AND values_json->>'noticeId'=?
        AND values_json->>'stage'=? AND values_json->>'evidence'=?`).get(notice.id,v.stage,v.evidence))
        throw Error('이미 기록된 안내 단계 증빙입니다.');
      break;
    }
    case '10-3': {
      const delivery=reference(db,'10-2',v.deliveryId,row.subjectId);
      if(delivery.record_date>row.date || v.reader!==delivery.v.recipient) throw Error('제공일과 수령인이 일치하는 열람 근거가 필요합니다.');
      break;
    }
    case '10-6': {
      if(row.date>new Date(Date.now()+9*3600000).toISOString().slice(0,10)) throw Error('보호자 승인·회수는 실제 확인일로 기록해 주세요.');
      const last=db.prepare(`SELECT values_json->>'status' AS status,record_date FROM pc_record WHERE menu_code='10-6'
        AND resident_id=? AND values_json->>'account'=? ORDER BY record_date DESC,id DESC LIMIT 1`).get(row.subjectId,v.account);
      if((!last && v.status==='해제') || last?.status===v.status || (last && String(last.record_date)>row.date))
        throw Error('현재 보호자 연결 상태와 적용일을 확인해 주세요.');
      break;
    }
    case '10-5': preparePublication(row,db); break;
    case '10-8': preparePatrol(row,db); break;
    case '10-7': visitWrite(row,db); break;
  }
}

export function annotateAdministrationRead(code:string,rows:WorkspaceRow[],db:DatabaseSync,from:string,to:string):WorkspaceRow[] {
  if(code==='9-4'){
    const active=db.prepare(`SELECT p.id,p.record_date,p.values_json,p.recorder FROM pc_record p
      WHERE menu_code='9-4' AND record_date<=? AND values_json->>'from'<=? AND values_json->>'until'>=?
      ORDER BY values_json->>'product',record_date,id`).all(to,to,to);
    const original=new Map(rows.map(row=>[row.id,row]));
    for(const item of active){
      const id=Number(item.id);
      const row:WorkspaceRow=original.get(id)??{id,code,date:String(item.record_date),subjectId:null,subjectName:'시설',recorder:String(item.recorder),values:JSON.parse(String(item.values_json))};
      original.set(id,{...row,values:{...row.values,'조회 종료일의 이용 상태':'이용기간 중 ('+to+')'}});
    }
    return [...original.values()];
  }
  if(['10-2','10-3','10-9'].includes(code)){
    if(code==='10-9') return rows;
    const views=code==='10-3';
    const sql=views?
      `SELECT v.id AS event_id,v.viewed_at AS stamp,s.id AS share_id,s.resident_id,r.name,s.account,s.report_id,m.version,s.scope
       FROM family_document_view v JOIN family_document_share s ON s.id=v.share_id JOIN resident r ON r.id=s.resident_id JOIN care_month_report m ON m.id=s.report_id
       WHERE date(v.viewed_at,'unixepoch','+9 hours') BETWEEN ? AND ? ORDER BY v.viewed_at,v.id`:
      `SELECT s.id AS event_id,s.created_at AS stamp,s.id AS share_id,s.resident_id,r.name,s.account,s.report_id,m.version,s.scope,s.created_by
       FROM family_document_share s JOIN resident r ON r.id=s.resident_id JOIN care_month_report m ON m.id=s.report_id
       WHERE date(s.created_at,'unixepoch','+9 hours') BETWEEN ? AND ? ORDER BY s.created_at,s.id`;
    // External delivery requires its own evidence. A link issue or a successful view is a separate fact.
    const local=db.prepare(sql).all(from,to).map(r=>({
      id:-Number(r.event_id),code,date:new Date((Number(r.stamp)+32400)*1000).toISOString().slice(0,10),subjectId:String(r.resident_id),
      subjectName:String(r.name),recorder:String(views?r.account:r.created_by),values:{
        '구분':views?'시설 문서 열람':'시설 문서 링크 발급','발급 번호':Number(r.share_id),'확정 문서':String(r.report_id)+' · '+r.version+'차',
        '보호자 계정':String(r.account),'공개 범위':r.scope==='days'?'월간 제공일':'월간 제공일 및 식사 제공 내역'
      }}));
    return [...rows,...local];
  }
  if(code==='10-7'){
    const events=db.prepare(`WITH candidates AS (
        SELECT DISTINCT coalesce(values_json->>'bookingId',id) AS booking FROM pc_record
        WHERE menu_code='10-7' AND record_date BETWEEN ? AND ?
      ) SELECT c.booking,p.id,p.record_date,p.recorder,p.values_json,p.resident_id,r.name FROM candidates c
        JOIN pc_record p ON p.menu_code='10-7' AND coalesce(p.values_json->>'bookingId',p.id)=c.booking
        JOIN resident r ON r.id=p.resident_id ORDER BY p.id`).all(from,to);
    const latest=new Map<number,WorkspaceRow>();
    for(const event of events){
      const id=Number(event.booking);
      const v=JSON.parse(String(event.values_json)) as WorkspaceValues;
      const history=String(latest.get(id)?.values['예약 이력']??'');
      const description=(v.eventDate??event.record_date)+' '+v.eventTime+' · '+(v['처리']??v.status)+' · '+event.recorder;
      latest.set(id,{id,code,date:String(event.record_date),subjectId:String(event.resident_id),subjectName:String(event.name),
        recorder:String(event.recorder),values:{...v,'예약 이력':history?history+' / '+description:description}});
    }
    return [...latest.values()].filter(r=>r.date>=from && r.date<=to);
  }
  if(code!=='7-3') return rows;
  const balances=db.prepare(`
    WITH settlements AS (
      SELECT resident_id,values_json->>'invoiceId' AS invoice,
        sum(CASE values_json->>'kind' WHEN '환불' THEN -(values_json->>'amount') ELSE values_json->>'amount' END) AS paid
      FROM pc_record WHERE menu_code='7-2' AND record_date<=? AND values_json->>'invoiceId' IS NOT NULL
      GROUP BY resident_id,invoice
    )
    SELECT i.id,i.resident_id,r.name,i.record_date,i.recorder,
      (i.values_json->>'careCharge')+(i.values_json->>'extraCharge')-coalesce(s.paid,0) AS balance
    FROM pc_record i JOIN resident r ON r.id=i.resident_id LEFT JOIN settlements s ON s.invoice=i.id AND s.resident_id=i.resident_id
    WHERE i.menu_code='7-1' AND i.values_json->>'state'='확정' AND i.record_date<=?
      AND (i.values_json->>'careCharge')+(i.values_json->>'extraCharge')>coalesce(s.paid,0)
    ORDER BY i.record_date,i.id
  `).all(to,to);
  const actions=new Map<number,WorkspaceRow[]>();
  for(const action of rows){const id=Number(action.values.invoiceId); actions.set(id,[...(actions.get(id)??[]),action]);}
  return balances.flatMap(r=>{
    const linked=actions.get(Number(r.id));
    const values={'확정 청구 번호':Number(r.id),'미수 잔액 (원)':Number(r.balance),'잔액 기준일':to};
    if(linked) return linked.map(row=>({...row,values:{...row.values,...values}}));
    return [{id:Number(r.id),code:'7-1',date:String(r.record_date),subjectId:String(r.resident_id),subjectName:String(r.name),
      recorder:String(r.recorder),values:{...values,'조회 기간 후속 조치':from+' ~ '+to+' · 없음'}}];
  });
}
