// 국가법령정보센터, 노인장기요양보험법 시행규칙 별지 제16호서식 (2019-09-27).
// Coordinate space of the two original government A4 pages, scaled to 637 × 900.
export const form16Version='2019-09-27-map-v1';
export const form16Source='https://www.law.go.kr/flDownload.do?bylClsCd=110202&flSeq=153264455&gubun=';
export type Segment={from:number;to:number;admissionId:number;grade:string;room:string;recognitionNumber:string;institutionName:string;institutionCode:string};
type Values=Record<string,string|number|null>;
type SourceEvent={id:number;menu_code:string;values:Values};
type Meal={id:number;occurredAt:number;status:string;actualDiet:string|null;intake:string|null;reason:string|null;actualHelp:string|null};
type NoteDay={date:string;note:string;source:{events:SourceEvent[];meals:Meal[];stays:{admitted_at:number;discharged_at:number|null}[];
  form16?:{segments:Segment[];outings:{kind:string;departed_at:number;returned_at:number|null}[]}}};
export type Form16Snapshot={resident:{name:string;birth_date:string};month:string;form16Version?:string;days:NoteDay[]};
export type SheetDay={date:string;segment:Segment;events:SourceEvent[];meals:Meal[];note:string;transitions:string[]};
type Mark={x:number;y:number;value:string;width:number};
function localTime(sec:number){return new Date((sec+9*3600)*1000).toISOString().slice(11,16);}
const mark=(x:number,y:number,value:string,width=0):Mark=>({x,y,value,width});
const blank=(date:string):Segment=>({from:Date.parse(date+'T00:00:00+09:00')/1000,to:Date.parse(date+'T00:00:00+09:00')/1000+86400,
  admissionId:0,grade:'',room:'',institutionName:'',institutionCode:'',recognitionNumber:''});
function daySegments(day:NoteDay){
  return day.source.form16?.segments?.length?day.source.form16.segments:[blank(day.date)];
}
export function mapForm16(snapshot:Form16Snapshot){
  if(snapshot.form16Version && snapshot.form16Version!==form16Version)throw Error('지원하지 않는 보관 서식 버전입니다.');
  const pages:SheetDay[][]=[];
  let previous='';
  for(const day of snapshot.days){
    const segments=daySegments(day);
    for(const [index,s] of segments.entries()){
      const inside=(t:number)=>t>=s.from && t<s.to;
      const events=day.source.events.filter(e=>{
        const t=e.values.actualTime??e.values.time??e.values.start??e.values.startTime;
        if(!t)return segments.length===1;
        return inside(Date.parse(day.date+'T'+t+':00+09:00')/1000);
      });
      const transitions:string[]=[];
      for(const stay of day.source.stays){
        if(inside(stay.admitted_at))transitions.push('입소 '+localTime(stay.admitted_at));
        if(stay.discharged_at!==null && stay.discharged_at>s.from && stay.discharged_at<=s.to
            &&new Date((stay.discharged_at+9*3600)*1000).toISOString().slice(0,10)===day.date)transitions.push('퇴소 '+localTime(stay.discharged_at));
      }
      for(const o of day.source.form16?.outings??[]){
        if(inside(o.departed_at))transitions.push((o.kind==='overnight'?'외박 ':'외출 ')+localTime(o.departed_at));
        if(o.returned_at!==null&&inside(o.returned_at))transitions.push('복귀 '+localTime(o.returned_at));
      }
      const row:SheetDay={date:day.date,segment:s,events,meals:day.source.meals.filter(m=>inside(m.occurredAt)),
        note:index===0?day.note:'',transitions};
      const key=JSON.stringify([s.admissionId,s.grade,s.room,s.recognitionNumber,s.institutionCode,s.institutionName]);
      const last=pages.at(-1);
      if(!last||last.length===3||previous!==key||last.at(-1)?.date===day.date)pages.push([row]);
      else last.push(row);
      previous=key;
    }
  }
  return pages;
}
export function form16Marks(snapshot:Form16Snapshot,days:SheetDay[]):Mark[]{
  const s=days[0].segment;
  const marks=[
    mark(58,151,snapshot.resident.name,101),mark(165,151,snapshot.resident.birth_date,96),
    mark(270,151,s.grade,90),mark(366,151,s.recognitionNumber,95),mark(466,151,s.room,58),
    mark(60,180,s.institutionName,250),mark(318,180,s.institutionCode,245),mark(77,274,days[0].date.slice(0,4),23)
  ];
  for(const [i,day] of days.entries()){
    const center=[231,362,498][i],left=[165,299,427][i];
    const date=day.date.slice(5).split('-');
    marks.push(mark(center-27,274,date[0],21),mark(center+6,274,date[1],21));
    const check=(x:number,y:number)=>marks.push(mark(x,y,'✓'));
    if(day.events.some(e=>e.menu_code==='2-1'&&e.values.outcome==='제공'&&['개인위생','옷 갈아입기','구강 관리'].includes(String(e.values.service))))check(center,303);
    if(day.events.some(e=>e.menu_code==='2-1'&&e.values.outcome==='제공'&&['이동','기능 유지'].includes(String(e.values.service))))check(center,440);
    const bath=day.events.filter(e=>e.menu_code==='2-3'&&e.values.status==='실시');
    if(bath.length){check(left+25,328);if(bath.some(b=>b.values.observation))marks.push(mark(left+36,329,'별지',45));}
    const provided=day.meals.filter(m=>m.status==='provided');
    const diets=new Set(provided.map(m=>m.actualDiet??''));
    if(diets.has('일반식'))check(left+7,341);
    if(diets.has('죽'))check(left+47,341);
    if(diets.has('유동식(튜브영양공급식)'))check(left+7,356);
    const intakes=new Set(provided.map(m=>m.intake));
    if(intakes.has('full'))check(left+12,369);
    if(intakes.has('half')||intakes.has('half_or_more'))check(left+35,369);
    if(intakes.has('less_than_half'))check(left+86,369);
    if(day.note||day.meals.length||day.events.length)marks.push(mark(left+2,473,'별지 참조',110));
    if(day.transitions.length)marks.push(mark(left+3,813,day.transitions.length>2?'별지 참조':day.transitions.join(' · '),118));
  }
  return marks.filter(m=>m.value!=='');
}
