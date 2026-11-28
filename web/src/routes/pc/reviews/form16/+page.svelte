<script lang="ts">
  import {asset} from '$app/paths';
  import {Button} from '#lib/components/ui/button/index.js';
  import {form16Marks,form16Source} from '#lib/pc/form16.ts';
  import {intakeLabels} from '#lib/pc/reports.ts';
  let {data}=$props();
</script>
<svelte:head><title>시설급여 제공기록지 · 별지 제16호</title></svelte:head>
<header>
  <h1>시설급여 제공기록지 · {data.snapshot.month} · {data.version}차</h1>
  <p>확인된 원기록을 반영했습니다. 빈 상태 항목과 작성자 서명은 제공 담당자가 확인해 주세요. 날짜별 상세 내역은 별지에 있습니다.</p>
  {#if !data.snapshot.form16Version}<p>이전 보관본의 서식 미리보기입니다. 보관 당시 고정한 기관·침실 정보가 없는 날에는 해당 칸이 비어 있습니다.</p>{/if}
  <a href={form16Source}>국가법령정보센터 별지 제16호 원문</a>
  <Button type="button" onclick={()=>window.print()}>A4 출력</Button>
</header>
<div class="preview">
{#each data.pages as days,index (index)}
  <section class="sheet" aria-label={'제공기록지 앞쪽 '+(index+1)}>
    <img src={asset('forms/care16/2019-09-27-1.png')} alt="별지 제16호 앞쪽. 신체활동·인지·건강간호·기능회복 기록과 작성자 서명란."/>
    {#each form16Marks(data.snapshot,days) as m,j (j)}
      <span class:tick={!m.width} style:left={m.x/637*100+'%'} style:top={m.y/900*100+'%'} style:width={m.width?m.width/637*100+'%':undefined}>{m.value}</span>
    {/each}
  </section>
  <section class="sheet" aria-label={'제공기록지 뒤쪽 '+(index+1)}>
    <img src={asset('forms/care16/2019-09-27-2.png')} alt="별지 제16호 뒤쪽. 항목별 제공 내용과 작성 유의사항."/>
  </section>
{/each}
</div>
<section class="annex">
  <h2>별지 · 급여제공 원기록</h2><p>{data.snapshot.resident.name} · {data.snapshot.month} · 보관본 {data.reportId} · {data.version}차</p>
  {#each data.snapshot.days as day (day.date)}
    <h3>{day.date}</h3>
    {#if day.note}<p>{day.note}</p>{/if}
    {#each day.source.events as e (e.id)}
      <p>업무 {e.menu_code} · 원기록 {e.id} · {Object.values(e.values).filter(v=>v!==null).join(' · ')}</p>
    {/each}
    {#each day.source.meals as m (m.id)}
      <p>식사 {m.id} · {new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',timeStyle:'short'}).format(m.occurredAt*1000)} · {m.status==='provided'?'제공':m.status==='not_provided'?'미제공':'대상 아님'} · {[m.actualDiet,m.actualHelp,intakeLabels[m.intake??''],m.reason].filter(Boolean).join(' · ')}</p>
    {/each}
    {#each data.pages.flat().filter(d=>d.date===day.date && d.transitions.length) as d,i (i)}<p>{d.transitions.join(' · ')}</p>{/each}
  {/each}
</section>
<style>
  :global(body:has(.sheet)){margin:0;background:#eaeaea;color:#121212;color-scheme:light}header,.annex{max-width:210mm;margin:auto;padding:1rem;box-sizing:border-box;background:white}
  header p,.annex p{margin:.5rem 0}header a{text-decoration:underline;margin-right:1rem}h1,h2,h3{font-weight:700}
  .sheet{width:210mm;height:297mm;position:relative;background:white;margin:1rem auto;box-sizing:border-box;color:black}
  .sheet img{width:100%;height:100%;display:block}.sheet span{position:absolute;transform:translateY(-50%);font:8pt/1.1 sans-serif;word-break:break-all}
  .sheet .tick{transform:translate(-50%,-57%);font-size:11pt;color:#151515;font-weight:bold}
  .annex p{white-space:pre-wrap;overflow-wrap:anywhere}.annex h3{margin-top:1em}.annex h2{font-size:1.25rem}
  @media screen {
    .preview{container-type:inline-size}
    .sheet{width:min(100%,210mm);height:auto;aspect-ratio:210/297}
    .sheet span{font-size:min(8pt,1.34cqw)}
    .sheet .tick{font-size:min(11pt,1.85cqw)}
  }
  @page{size:A4 portrait;margin:0}
  @media print{:global(body:has(.sheet)){background:white}header{display:none}.sheet{margin:0;break-after:page;break-inside:avoid}.annex{margin:0;padding:16mm 18mm}.annex h3{break-after:avoid}}
</style>
