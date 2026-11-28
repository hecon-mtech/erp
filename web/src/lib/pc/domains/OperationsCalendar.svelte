<script lang="ts">
  import {SvelteMap,SvelteSet} from 'svelte/reactivity';
  import {resolve} from '$app/paths';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import type {WorkspaceRow} from '../workspace-types.ts';

  let {date,rows,unit}:{date:string;rows:WorkspaceRow[];unit:string}=$props();
  const month=$derived(date.slice(0,7));
  const first=$derived(new Date(month+'-01T00:00:00Z'));
  const count=$derived(new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate());
  const today=new Date(Date.now()+9*3600_000).toISOString().slice(0,10);
  const days=['일','월','화','수','목','금','토'];
  const states=$derived.by(()=>{
    const latest=new SvelteMap<string,WorkspaceRow>();
    for(const row of rows){
      const key=row.date+'|'+row.values.unit;
      const previous=latest.get(key);
      if(!previous || Number(row.values.revision)>Number(previous.values.revision))latest.set(key,row);
    }
    const labels=new SvelteMap<string,SvelteSet<string>>();
    for(const row of latest.values()){
      const value=labels.get(row.date)??new SvelteSet<string>();
      value.add(String(row.values.reviewState));
      labels.set(row.date,value);
    }
    return labels;
  });
  function link(day:string){
    const query=new URLSearchParams({date:day});
    if(unit)query.set('unit',unit);
    return resolve('/pc/[[menu]]',{menu:'6-4'})+'?'+query;
  }
  function adjacent(offset:number){
    return new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+offset,1)).toISOString().slice(0,10);
  }
</script>
<section aria-label="시설 운영일지 달력">
  <header><Button variant="outline" href={link(adjacent(-1))}>이전 달</Button><h2>{month.slice(0,4)}년 {Number(month.slice(5))}월</h2><Button variant="outline" href={link(adjacent(1))}>다음 달</Button></header>
  <form method="GET">
    <input type="hidden" name="date" value={date}/>
    <label>적용 단위<Input name="unit" value={unit} placeholder="전체"/></label><Button type="submit">조회</Button>
  </form>
  <div class="calendar">
    {#each days as day (day)}<strong>{day}</strong>{/each}
    {#each Array(first.getUTCDay()) as _,i (i)}<span></span>{/each}
    {#each Array(count) as _,i (i)}
      {@const day=month+'-'+String(i+1).padStart(2,'0')}
      <a href={link(day)} aria-current={day===date?'date':undefined}>
        <b>{i+1}</b><small>{[...(states.get(day)??[])].join(' · ')||(day>today?'예정':'미작성')}</small>
      </a>
    {/each}
  </div>
</section>
<style>
  header,form{display:flex;gap:1rem;align-items:center;margin:1rem 0}h2{font-weight:650}label{display:grid;gap:.3rem}
  .calendar{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}.calendar strong{text-align:center}
  a{display:grid;align-content:start;min-height:3.6rem;padding:.4rem;background:#262231;border:1px solid #52465e;border-radius:.3rem}
  a[aria-current]{outline:2px solid #d9adff}small{font-size:.75rem} @media print{section{display:none}}
</style>
