<script lang="ts">
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import type {PageData} from '../../routes/pc/1-3/edit/$types';
  let {data}:{data:PageData}=$props();
</script>
{#snippet request(action:string)}
  <input type="hidden" name="action" value={action}/><input type="hidden" name="requestId" value={action+'-'+data.requestId}/>
  <input type="hidden" name="admissionId" value={data.stay}/><input type="hidden" name="date" value={data.date}/>
  {#if data.plan}<input type="hidden" name="planId" value={data.plan.id}/><input type="hidden" name="revision" value={data.plan.revision}/>{/if}
{/snippet}
{#if data.plan}
  {@const p=data.plan}
  <h2>급여제공계획 {p.version_no}차 · {p.status==='draft'?'작성 중':'확정'}</h2>
  <p>적용 기간 {p.effective_from} ~ {p.effective_until??'종료일 미지정'} · 입소 {p.admission_id} · 계획 {p.id}</p>
  <ul>{#each p.items as item,i (i)}<li>{item.service_code} · {item.assistance_level} · {item.frequency} {item.count}회 · {item.scheduled_time} · {item.responsible_role} · {item.planned_diet??''}</li>{:else}<li>등록된 서비스 항목이 없습니다.</li>{/each}</ul>
  {#if p.status==='draft'}
    <form method="POST">{@render request('plan-append')}
      <label>서비스 코드<Input name="serviceCode" required/></label><label>도움 정도<Input name="assistanceLevel" required/></label>
      <label>반복 주기<Input name="frequency" required/></label><label>횟수<Input name="count" type="number" min="1" required/></label>
      <label>예정 시각<Input name="scheduledTime" type="time" required/></label><label>담당 직종<Input name="responsibleRole" required/></label>
      <label>항목 적용 시작<Input name="effectiveFrom" type="date" value={p.effective_from}/></label><label>종료일<Input name="effectiveUntil" type="date"/></label>
      <label>계획 식사 형태<Input name="plannedDiet"/></label><label>특이사항<Input name="note"/></label><Button type="submit">서비스 항목 추가</Button>
    </form>
    <form method="POST">{@render request('plan-confirm')}<label><input type="checkbox" name="reviewPeriod" required/> 적용 기간을 검토했습니다.</label><Button type="submit">계획 확정</Button></form>
  {/if}
{/if}
{#if !data.plan || data.plan.status==='confirmed'}
  <form method="POST">{@render request('plan-create')}
    <h2>{data.plan?'후속 계획 작성':'계획 초안 작성'}</h2>
    <label>시작일<Input name="effectiveFrom" type="date" value={data.date} required/></label><label>종료일<Input name="effectiveUntil" type="date"/></label>
    {#if data.plan}<input type="hidden" name="previousVersionId" value={data.plan.id}/><label>변경 사유<Input name="changeReason" required/></label>{/if}
    <fieldset><legend>근거 평가</legend>{#each data.assessments.filter(a=>a.status==='complete') as a (a.id)}
      <label><input type="checkbox" name="assessmentIds" value={a.id}/>{a.assessed_on} · {data.templates.find(t=>t.id===a.template_id)?.title} · 평가 {a.id}</label>
    {/each}</fieldset><Button type="submit">초안 저장</Button>
  </form>
{/if}
<style>
  h2{font-size:1.25rem;font-weight:bold;margin:1rem 0}form{display:flex;align-items:end;gap:1rem;flex-wrap:wrap;margin:1rem 0}form h2{width:100%}label{display:grid;gap:.3rem}li{margin:.6rem 0}
</style>
