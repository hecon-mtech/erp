<script lang="ts">
 import '#lib/styles/shadcn.css';
 import {resolve} from '$app/paths';
 import {Input} from '#lib/components/ui/input/index.js';
 import {Button} from '#lib/components/ui/button/index.js';
 import {intakeLabels} from '#lib/pc/reports.ts';
 let {data,form}=$props();
 const states:Record<string,string>={provided:'제공',not_provided:'미제공',not_applicable:'대상 아님'};
 const labels:Record<string,string>={status:'제공 상태',actualDiet:'실제 식사 형태',actualHelp:'도움',intake:'섭취량',reason:'미제공 사유',observation:'관찰',actionTaken:'조치',performer:'실제 수행 직원',proxyReason:'대리 입력 사유'};
 const show=(k:string,v:unknown)=>k==='status'?states[String(v)]:k==='intake'?intakeLabels[String(v)]??'—':String(v??'—');
 let changed=$state('');
 const status=$derived(changed||data.audit.latest.status);
</script>
<svelte:head><title>식사 기록 정정 이력 · MTech</title></svelte:head>
<main><a href={resolve('/pc/[[menu]]',{menu:'2-1-1'})}>끼니별 식사 조회</a><h1>식사 기록 {data.audit.mealId} · {data.audit.latest.revision}차</h1>
  <p>최초 입력 직원 {data.audit.latest.recorder} · {new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'}).format(data.audit.latest.occurredAt*1000)}</p>
  <dl>{#each Object.entries(labels) as [key,label] (key)}<dt>{label}</dt><dd>{show(key,data.audit.latest[key as keyof typeof data.audit.latest])}</dd>{/each}</dl>
  <h2>정정 이력</h2>{#each data.audit.history as r (r.revision)}
    <p>{r.revision}차 · {r.correctedBy} · {r.reason} · {new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short'}).format(r.correctedAt*1000)}</p>
    <ul>{#each Object.keys(r.actual) as k (k)}{@const key=k as keyof typeof r.actual}{#if r.previous[key]!==r.actual[key]}<li>{labels[key]} · {show(key,r.previous[key])} → {show(key,r.actual[key])}</li>{/if}{/each}</ul>
  {:else}<p>정정 이력이 없습니다.</p>{/each}
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  {#if data.staff.canCorrect}
  <h2>실제 기록 정정</h2>
  <form method="POST">
    <input type="hidden" name="mealId" value={data.audit.mealId}/><input type="hidden" name="requestId" value={data.key}/><input type="hidden" name="revision" value={data.audit.latest.revision}/>
    <label>제공 상태<select name="status" value={status} onchange={e=>changed=e.currentTarget.value}>{#each Object.entries(states) as [k,v] (k)}<option value={k}>{v}</option>{/each}</select></label>
    {#if status==='provided'}
      <label>실제 식사 형태<Input name="actualDiet" value={data.audit.latest.actualDiet??''} required/></label><label>제공한 도움<Input name="actualHelp" value={data.audit.latest.actualHelp??''} required/></label>
      <label>섭취량<select name="intake" required><option value="">선택</option>{#each Object.entries(intakeLabels) as [k,v] (k)}<option value={k} selected={data.audit.latest.intake===k}>{v}</option>{/each}</select></label>
      <label>실제 수행 직원<Input name="performer" value={data.audit.latest.performer??data.staff.actor} required/></label><label>대리 입력 사유<Input name="proxyReason" value={data.audit.latest.proxyReason??''}/></label>
    {:else}<label>미제공·제외 사유<Input name="reason" value={data.audit.latest.reason??''} required/></label>{/if}
    <label>관찰 사항<Input name="observation" value={data.audit.latest.observation??''}/></label><label>조치<Input name="actionTaken" value={data.audit.latest.actionTaken??''}/></label>
    <label>정정 사유<Input name="changeReason" required/></label><Button type="submit">정정 차수 저장</Button>
  </form>
  {/if}
</main>
<style>main{max-width:64rem;margin:2rem auto;padding:1rem}form{display:flex;align-items:end;gap:.75rem;flex-wrap:wrap}label{display:grid}select{padding:.4rem;border:1px solid currentColor;border-radius:.4rem}h1,h2{font-weight:bold;margin:1rem 0}dl{display:grid;grid-template-columns:auto 1fr;gap:.3rem 1rem}a{text-decoration:underline}</style>
