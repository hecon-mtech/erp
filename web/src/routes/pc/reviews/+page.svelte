<script lang="ts">
  import ReviewSources from '#lib/pc/ReviewSources.svelte';
  import {resolve} from '$app/paths';
  import {Input} from '#lib/components/ui/input/index.js';
  import {Button} from '#lib/components/ui/button/index.js';
  import '#lib/styles/shadcn.css';
  let {data,form}=$props();
  let pending=$state(false);
  let proposal=$state<{date:string;resident:string;fingerprint:string;style:string;method:string;draft:string}|null>(null);
  const current=$derived(proposal?.resident===data.resident&&proposal.date===data.date&&proposal.fingerprint===data.daily?.fingerprint?proposal:null);
  async function arrange(){
    pending=true;
    const resident=data.resident,date=data.date;
    try{
      const response=await fetch(resolve('/api/care-review/note')+'?'+new URLSearchParams({residentId:resident,date,layout:'ai'}));
      if(response.ok)proposal={...await response.json(),resident,date};
    }finally{pending=false;}
  }
</script>
<svelte:head><title>하루·월간 기록 검토</title></svelte:head>
<main>
  <nav><a href={resolve('/pc/[[menu]]',{menu:'2-9'})}>급여 제공내역</a></nav>
  <h1>하루·월간 기록 검토</h1>
  <form method="GET"><label>수급자<select name="residentId" value={data.resident} required><option value="">선택</option>
    {#each data.people as p (p.residentId)}<option value={p.residentId}>{p.name} · {p.birthDate} · {p.residentId}</option>{/each}</select></label>
    <label>기준일<Input type="date" name="date" value={data.date} required/></label><Button type="submit">조회</Button>
  </form>
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  {#if data.daily && data.monthly}
    <section><h2>하루 기록 확인</h2>
      <p>요양 원기록 {data.daily.source.events.length}건 · 식사 {data.daily.source.meals.length}건 · {data.daily.changed?'원기록 변경':data.daily.previous?'확인됨':'미확인'}</p>
      {#if data.daily.issues.length}<ul>{#each data.daily.issues as issue (issue)}<li>{issue}</li>{/each}</ul>{/if}
      <ReviewSources source={data.daily.source}/>
      <Button type="button" variant="outline" onclick={arrange} disabled={pending}>{pending?'초안 준비 중':'AI로 초안 배치 제안'}</Button>
      {#if current}<p>{current.method} · <button type="button" onclick={()=>proposal=null}>원래 배치</button></p>{/if}
      <form method="POST" action="?/save">
        <input type="hidden" name="layout" value={current?.style??'lines'}/>
        <input type="hidden" name="kind" value="day"/><input type="hidden" name="requestId" value={'day-'+data.requestId}/>
        <input type="hidden" name="residentId" value={data.resident}/><input type="hidden" name="date" value={data.date}/>
        <input type="hidden" name="version" value={String(data.daily.previous?.version??0)}/><input type="hidden" name="fingerprint" value={data.daily.fingerprint}/>
        <label>특이사항 초안 · 확인 후 수정<textarea name="note" value={current?.draft??data.daily.suggestedNote}></textarea></label>
        {#if data.daily.previous}<label>새 차수 사유<Input name="reason" required/></label>{/if}
        {#if !data.daily.source.meals.length&&!data.daily.source.events.some(e=>e.values.status!=='예정')}<label>검토자 예외 승인 사유<Input name="exceptionReason" required/></label>{/if}
        <label><input name="confirmed"  type="checkbox" required/> 원기록과 특이사항을 확인했습니다.</label><Button type="submit">하루 확인 저장</Button>
      </form>
    </section>
    <section><h2>{data.monthly.month} 월간 검토</h2>
      <ul>{#each data.monthly.days as day (day.date)}<li><a href={'?'+new URLSearchParams({residentId:data.resident,date:day.date})}>{day.date}</a> · {day.recordCount}건 · {day.status}{day.issues.length?' · 확인 사항 '+day.issues.length+'건':''}</li>{/each}</ul>
      {#each data.monthly.versions as r (String(r.id))}<a href={'?'+new URLSearchParams({residentId:data.resident,date:data.date,reportId:String(r.id)})}>{r.version}차 보관본 열기</a>{/each}
      <form method="POST" action="?/save">
        <input type="hidden" name="kind" value="month"/><input type="hidden" name="requestId" value={'month-'+data.requestId}/>
        <input type="hidden" name="residentId" value={data.resident}/><input type="hidden" name="date" value={data.date}/>
        <input type="hidden" name="version" value={String(data.monthly.versions[0]?.version??0)}/><input type="hidden" name="fingerprint" value={data.monthly.fingerprint}/>
        {#if data.monthly.versions.length}<label>새 차수 사유<Input name="reason" required/></label>{/if}
        <Button type="submit">시설용 월간 기록 확정</Button>
      </form>
    </section>
  {/if}
  {#if data.archive}
    <article><h2>시설용 월간 기록 · {data.archive.snapshot.resident.name} · {data.archive.snapshot.month} · {data.archive.version}차</h2>
      {#each data.archive.snapshot.days as day (day.date)}
        <h3>{day.date} · 확인 {day.version}차</h3><p>작성 확인 {day.signer}</p>{#if day.exception}<p>원기록 예외 승인 · {day.exception.reason}</p>{/if}<p>{day.note}</p>
        {#each day.source.events as e (e.id)}<p>{e.menu_code} #{e.id} · {Object.values(e.values).join(' · ')}</p>{/each}
        {#each day.source.meals as m (m.id)}<p>식사 #{m.id} · {m.status} · {m.actualDiet??m.reason} · {m.actualHelp??''}</p>{/each}
      {/each}
      <a href={resolve('/pc/reviews/form16')+'?reportId='+data.archiveId}>시설급여 제공기록지 별지 제16호</a>
      <Button type="button" onclick={()=>window.print()}>보관본 출력</Button>
    </article>
    <section><h2>직접 수령 증빙</h2>
      {#each data.archive.deliveries as d (String(d.id))}<p>{d.day} · {d.recipient} · {d.evidence}</p>{/each}
      <form method="POST" action="?/save">
        <input type="hidden" name="kind" value="archive"/><input type="hidden" name="requestId" value={'delivery-'+data.requestId}/>
        <input type="hidden" name="residentId" value={data.resident}/><input type="hidden" name="date" value={data.date}/><input type="hidden" name="reportId" value={data.archiveId}/>
        <label>수령일<Input type="date" name="receivedOn" required/></label><label>수령인<Input name="recipient" required/></label><label>수령 증빙<Input name="evidence" required/></label>
        <label>재교부 사유<Input name="reason"/></label><Button type="submit">수령 확인 저장</Button>
      </form>
    </section>
  {/if}
</main>
<style>
 main{max-width:70rem;margin:2rem auto;padding:1rem}h1,h2,h3{font-weight:650;margin:.8rem 0}h1{font-size:2rem}h2{font-size:1.35rem}
 form{display:flex;flex-wrap:wrap;align-items:end;gap:1rem;margin:1rem 0}label{display:grid;gap:.4rem}a{text-decoration:underline}
 textarea,select{border:1px solid #888;border-radius:.4rem;padding:.4rem}section,article{border-top:1px solid #888;margin-top:1rem;padding:1rem 0}
 @media print{main>*:not(article),article :global(button){display:none}article{border:0}}
</style>
