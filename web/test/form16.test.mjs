import test from 'node:test';
import assert from 'node:assert/strict';
import {mapForm16,form16Marks,form16Version} from '../src/lib/pc/form16.ts';

/** @param {string} date @param {string} t */
const epoch=(date,t)=>Date.parse(date+'T'+t+':00+09:00')/1000;
/** @returns {import('../src/lib/pc/form16.ts').Form16Snapshot} */
function snapshot(){
  const days=['2026-11-01','2026-11-02','2026-11-03','2026-11-04'].map(date=>{
    const at=epoch(date,'12:00');
    const event={id:40,menu_code:'2-1',values:{service:'구강 관리',outcome:'제공',time:'09:00'}};
    const meal={id:100,occurredAt:at,status:'provided',actualDiet:'일반식',intake:'half',reason:null,actualHelp:'부분 도움'};
    return {date,note:'직원 검토',source:{events:[event],meals:[meal],stays:[{admitted_at:0,discharged_at:null}],
      form16:{segments:[{from:epoch(date,'00:00'),to:epoch(date,'00:00')+86400,admissionId:1,grade:'2',room:'101호',recognitionNumber:'예시번호',institutionName:'검수 기관',institutionCode:'검수'}],outings:[]}}};
  });
  return {form16Version,resident:{name:'예시 수급자',birth_date:'1940-01-01'},month:'2026-11',days};
}
test('별지16호 3일 열, 보호자 본인부담과 무관한 급여·섭취 원기록 체크',()=>{
  const snap=snapshot(),pages=mapForm16(snap);
  assert.deepEqual(pages.map(p=>p.length),[3,1]);
  const marks=form16Marks(snap,pages[0]);
  assert.ok(marks.some(m=>m.value==='예시번호'));
  assert.ok(marks.some(m=>m.value==='✓'&&m.y===303));
  assert.ok(marks.some(m=>m.value==='✓'&&m.x===172&&m.y===341));
  assert.ok(marks.some(m=>m.value==='✓'&&m.x===200&&m.y===369));
  const first=snap.days[0];
  first.source.events[0].values.outcome='미제공';first.source.meals[0].status='not_provided';
  const withheld=form16Marks(snap,[mapForm16(snap)[0][0]]);
  assert.equal(withheld.filter(m=>m.value==='✓').length,0);
});
test('생활실 이동 시각으로 같은 날을 나눠 식사·요양 원기록을 한 번씩 반영',()=>{
  const snap=snapshot();snap.days=snap.days.slice(0,1);
  const day=snap.days[0],mid=epoch(day.date,'11:00');
  assert.ok(day.source.form16);
  const segment=day.source.form16.segments[0];
  day.source.form16.segments=[{...segment,to:mid},{...segment,from:mid,room:'202호'}];
  const pages=mapForm16(snap);
  assert.deepEqual(pages.map(p=>p[0].segment.room),['101호','202호']);
  assert.deepEqual(pages.map(p=>[p[0].events.length,p[0].meals.length]),[[1,0],[0,1]]);
});
test('구형 보관본과 신규 매핑 버전을 구분하고 미확인 진단·서명을 채우지 않음',()=>{
  const snap=snapshot();delete snap.days[0].source.form16;
  const day=mapForm16(snap)[0][0];
  assert.equal(day.segment.grade,'');assert.equal(day.segment.room,'');
  const marks=form16Marks(snap,[day]);
  assert.ok(!marks.some(m=>m.y===484||m.y===208));
  assert.throws(()=>mapForm16({...snap,form16Version:'unregistered'}));
});
