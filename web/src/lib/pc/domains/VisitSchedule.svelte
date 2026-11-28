<script lang="ts">
  import {resolve} from '$app/paths';
  import {Button} from '#lib/components/ui/button/index.js';
  import type {WorkspaceRow} from '../workspace-types.ts';
  let {from,rows}:{from:string;rows:WorkspaceRow[]}=$props();
  const weekdays=['월','화','수','목','금','토','일'];
  function weekOf(value:string){
    const day=new Date(value+'T00:00:00Z');
    const monday=day.getTime()-((day.getUTCDay()+6)%7)*86400000;
    return weekdays.map((name,index)=>({name,date:new Date(monday+index*86400000).toISOString().slice(0,10)}));
  }
  const days=$derived(weekOf(from));
  let view=$state<'calendar'|'resident'>('calendar');
  let person=$state('');
</script>
<section aria-label="면회 예약 현황">
  <nav>
    <Button variant="outline" href={resolve('/pc/[[menu]]',{menu:'10-7'})+'?from='+days[0].date+'&to='+days[6].date}>해당 주 전체 조회</Button>
    <Button variant="outline" onclick={()=>view='calendar'} aria-pressed={view==='calendar'}>주간 시간표</Button>
    <Button variant="outline" onclick={()=>view='resident'} aria-pressed={view==='resident'}>수급자별 예약</Button>
    <Button variant="outline" onclick={()=>window.print()}>일정 출력</Button>
  </nav>
  {#if view==='calendar'}
    <div class="week">
      {#each days as d (d.date)}
        <article><h3>{d.date.slice(5)} ({d.name})</h3>
          {#each rows.filter(r=>r.date===d.date).sort((a,b)=>String(a.values.slot).localeCompare(String(b.values.slot))) as r (r.id)}
            <p>{r.values.slot} · {r.subjectName}<br/>{r.values.place} · {r.values.status} · {r.values.visitors}명</p>
          {:else}<p>선택 범위 내 예약 없음</p>{/each}
        </article>
      {/each}
    </div>
  {:else}
    <label>수급자<select bind:value={person}><option value="">전체</option>{#each [...new Map(rows.map(r=>[r.subjectId,r.subjectName]))] as [id,name] (id)}<option value={id}>{name} · {id}</option>{/each}</select></label>
    {#each rows.filter(r=>!person || r.subjectId===person) as r (r.id)}
      <p>{r.date} {r.values.slot} · {r.subjectName} · {r.values.status} · {r.values.visitors}명 · 예약 #{r.id}</p>
    {:else}<p>대상자의 예약 내역이 없습니다.</p>{/each}
  {/if}
</section>
<style>
  section{margin:1rem 0}nav{display:flex;gap:.45rem;flex-wrap:wrap}.week{display:grid;grid-template-columns:repeat(7,minmax(7rem,1fr));overflow:auto;margin:1rem 0}
  article{border:1px solid #6a6577;padding:.6rem}h3{font-weight:650}p{margin:.5rem 0}label{display:flex;gap:.6rem;align-items:center;margin-top:1rem}
  select{color:inherit;background:#241f2f;border-radius:.3rem;padding:.4rem}
  @media print{nav,select{display:none}.week{overflow:visible;grid-template-columns:repeat(7,1fr)}article{font-size:.75rem}}
</style>
