<script lang="ts">
  import {resolve} from '$app/paths';
  import '#lib/styles/shadcn.css';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  let {data,form}=$props();
  const stats=$derived(data.dashboard.counts);
</script>
<svelte:head><title>시설 현황 · MTech</title></svelte:head>
<main>
  <nav><a href={resolve('/pc/[[menu]]',{menu:'1-1'})}>PC 업무</a> · <a href={resolve('/pc/[[menu]]',{menu:'10-7'})}>면회 예약·방문 기록</a></nav>
  <h1>시설 현황</h1>
  <form method="GET">
    <label>기준일<Input name="date" type="date" required value={data.dashboard.date}/></label>
    <label>기준 시각<Input name="time" type="time" value={data.time}/></label>
    <label>생활실<Input name="room" value={data.room} placeholder="전체"/></label>
    <Button type="submit">조회</Button>
  </form>
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  <details><summary>입소 예정 {stats.plannedAdmissions}건 · 퇴소 예정 {stats.plannedDischarges}건</summary>
    {#if data.canSchedule}
      <form method="POST" action="?/schedule">
        <input type="hidden" name="requestId" value={data.requestId}/><input type="hidden" name="action" value="create"/>
        <label>수급자<select name="residentId" required><option value="">선택</option>{#each data.residents as r (r.id)}<option value={r.id}>{r.label}</option>{/each}</select></label>
        <label>구분<select name="kind"><option value="admission">입소 예정</option><option value="discharge">퇴소 예정</option></select></label>
        <label>예정일<Input name="scheduledOn" type="date" required value={data.dashboard.date}/></label><Button type="submit">예정 등록</Button>
      </form>
    {/if}
    {#each data.dashboard.schedule as s (s.id)}
      <p>{s.name} · {s.kind==='admission'?'입소 예정':'퇴소 예정'} · #{s.id}</p>
      {#if data.canSchedule}
        <form method="POST" action="?/schedule">
          <input type="hidden" name="action" value="cancel"/><input type="hidden" name="kind" value={s.kind}/>
          <input type="hidden" name="requestId" value={data.requestId+'-'+s.id}/><input type="hidden" name="scheduleId" value={s.id}/>
          <input type="hidden" name="residentId" value={s.residentId}/><input type="hidden" name="scheduledOn" value={data.dashboard.date}/>
          <label>취소 사유<Input name="reason" required/></label><Button variant="outline" type="submit">예정 취소</Button>
        </form>
      {/if}
    {:else}<p>등록된 예정 건이 없습니다.</p>{/each}
  </details>
  <p>입소 {stats.admissions}건 · 퇴소 {stats.discharges}건 · 재원 {stats.residents}명 · 외출·외박 중 {stats.away}명</p>
  <details open><summary>입소·퇴소·재원 상세</summary>
    <table><thead><tr><th>구분</th><th>입소 번호</th><th>수급자</th><th>생활실</th></tr></thead><tbody>
      {#each data.dashboard.stays as s (s.kind+'-'+s.admissionId)}<tr><td>{s.kind}</td><td>{s.admissionId}</td><td>{s.name}</td><td>{s.room??'—'}</td></tr>{:else}<tr><td colspan="4">해당 기록이 없습니다.</td></tr>{/each}
    </tbody></table>
  </details>
  <p>유효 예약 {stats.bookings}건 · 방문 {stats.visits}건 · 실제 방문객 {stats.visitors}명 · 방문 중 {stats.visitingNow}명</p>
  <details open><summary>예약·방문 상세</summary>
    <table><thead><tr><th>번호</th><th>수급자</th><th>회차</th><th>장소</th><th>상태</th><th>인원</th></tr></thead><tbody>
      {#each data.dashboard.visits as v (v.bookingId)}<tr><td>{v.bookingId}</td><td>{v.name}</td><td>{v.slot}</td><td>{v.place}</td><td>{v.walkIn?'예약 없는 방문 · ':''}{v.status}</td><td>{v.visitors}</td></tr>{:else}<tr><td colspan="6">해당 기록이 없습니다.</td></tr>{/each}
    </tbody></table>
  </details>
</main>
<style>
  main{max-width:68rem;margin:auto;padding:clamp(1rem,3vw,3rem);font-family:system-ui,sans-serif}
  nav{margin-bottom:1.5rem}h1{font-weight:700;font-size:2rem}p,summary{margin:1rem 0}summary{cursor:pointer}
  form{display:flex;align-items:end;flex-wrap:wrap;gap:.8rem;margin:1rem 0}label{display:grid;gap:.3rem}
  details{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{text-align:left;border-bottom:1px solid #7776;padding:.5rem}
</style>
