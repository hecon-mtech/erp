<script lang="ts">
  import '#lib/styles/shadcn.css';
  import {resolve} from '$app/paths';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import {statusLabels} from '#lib/pc/reports.ts';
  let {data,form}=$props();
  const format=(time:number)=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short'}).format(time*1000);
</script>
<svelte:head><title>입소·등급·생활실 이력 · MTech</title></svelte:head>
<main>
  <a href={resolve('/pc/[[menu]]',{menu:'1-1'})}>수급자 목록</a><h1>입소·등급·생활실 이력</h1>
  <form method="GET">
    <label>수급자<select name="residentId" required><option value="">선택</option>{#each data.roster as r (r.residentId)}<option value={r.residentId} selected={r.residentId===data.history?.resident.id}>{r.name} · {r.birthDate} · {r.residentId}</option>{/each}</select></label>
    <label>기준 시각<Input type="datetime-local" name="at" value={data.at} required/></label><Button type="submit">조회</Button>
  </form>
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  {#if data.history}
    {@const h=data.history}
    {@const state=data.roster.find(r=>r.residentId===h.resident.id)}
    <h2>{h.resident.name} · {h.resident.birthDate}</h2>
    {#if state}<p>조회 시각 기준 · {statusLabels[state.status]} · 인정등급 {state.grade??'미등록'} · 생활실 {state.roomName??'미배정'}</p>{/if}
    {#snippet hiddenFields(action:string)}
      <input type="hidden" name="action" value={action}/><input type="hidden" name="residentId" value={h.resident.id}/>
      <input type="hidden" name="at" value={data.at}/><input type="hidden" name="requestId" value={action+'-'+data.requestId}/>
    {/snippet}
    <h2>입퇴소 전체 이력</h2><ul>{#each h.stays as s (s.admissionId)}<li>입소 {s.admissionId} · {format(s.admittedAt)} ~ {s.dischargedAt===null?'입소 중':format(s.dischargedAt)}</li>{:else}<li>입소 이력이 없습니다.</li>{/each}</ul>
    {#if !h.stays.some(s=>s.dischargedAt===null)}
      <form method="POST">{@render hiddenFields('admit')}<label>실제 입소 시각<Input type="datetime-local" name="time" required/></label><Button type="submit">입소 저장</Button></form>
    {:else}
      {@const open=h.stays.find(s=>s.dischargedAt===null)}
      <form method="POST">{@render hiddenFields('discharge')}<input type="hidden" name="admissionId" value={open?.admissionId}/>
        <label>실제 퇴소 시각<Input type="datetime-local" name="time" required/></label><Button type="submit">퇴소 저장</Button></form>
    {/if}
    <h2>생활실 이동 이력</h2><ul>{#each h.rooms as r (r.admissionId+'-'+r.effectiveAt)}<li>{format(r.effectiveAt)} · {r.roomName} · 입소 {r.admissionId}</li>{:else}<li>이동 기록이 없습니다.</li>{/each}</ul>
    {#if h.stays.length}
      <form method="POST">{@render hiddenFields('room')}
        <label>입소 건<select name="admissionId" required>{#each h.stays as s (s.admissionId)}<option value={s.admissionId}>{format(s.admittedAt)} · 입소 {s.admissionId}</option>{/each}</select></label>
        <label>이동 시각<Input type="datetime-local" name="time" required/></label><label>생활실<Input name="roomName" required/></label><Button type="submit">이동 저장</Button>
      </form>
    {/if}
    <h2>인정등급 이력</h2><ul>{#each h.grades as g (g.effectiveOn)}<li>{g.effectiveOn} ~ {g.validUntil} · {g.grade}</li>{:else}<li>등급 이력이 없습니다.</li>{/each}</ul>
    <form method="POST">{@render hiddenFields('grade')}
      <label>인정등급<select name="grade" required><option value="">선택</option>{#each ['1','2','3','4','5','인지지원'] as g (g)}<option value={g}>{g}</option>{/each}</select></label>
      <label>적용 시작일<Input type="date" name="effectiveOn" required/></label><label>유효 종료일<Input type="date" name="validUntil" required/></label><Button type="submit">등급 저장</Button>
    </form>
  {/if}
</main>
<style>
  main{max-width:64rem;margin:2rem auto;padding:1.5rem}h1,h2{font-size:1.65rem;font-weight:bold;margin:1rem 0}h2{font-size:1.25rem}form{display:flex;align-items:end;gap:1rem;flex-wrap:wrap;margin:1rem 0}label{display:grid;gap:.3rem}select{border:1px solid currentColor;border-radius:.4rem;padding:.4rem}a{text-decoration:underline}p[role=alert]{font-weight:bold}li{margin:.6rem 0}
</style>
