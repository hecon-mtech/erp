<script lang="ts">
  import MealPerformer from './MealPerformer.svelte';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import {intakeLabels} from './reports.ts';
  import type {PageData} from '../../routes/pc/[[menu]]/$types';
  let {data}:{data:PageData}=$props();
  let status=$state('provided');
</script>
{#if (data.screen==='roster' && data.permissions.canRegister) || (data.screen==='consultations' && data.permissions.canConsult) || (data.screen==='meal' && data.permissions.canRecordMeal && data.plans.length)}
  <form method="POST" action="?/save">
    <input type="hidden" name="requestId" value={data.requestId}/>
    {#if data.screen==='roster'}
      <h2>수급자 신규 등록</h2>
      <label>이름<Input name="name" required/></label>
      <label>생년월일<Input type="date" name="birthDate" required/></label>
    {:else if data.screen==='consultations'}
      <h2>상담 기록 작성</h2>
      <label>수급자<select name="residentId" required><option value="">선택</option>{#each data.stays as r (r.id)}<option value={r.id}>{r.label}</option>{/each}</select></label>
      <label>상담 대상<select name="participant"><option value="resident">본인</option><option value="guardian">보호자</option></select></label>
      <label>상담 일시<Input type="datetime-local" name="time" required/></label>
      <label>상담 내용<textarea name="summary" required></textarea></label>
      <label>후속 조치<textarea name="followUp"></textarea></label>
    {:else}
      <h2>{data.name} · 식사 제공 기록</h2>
      <input type="hidden" name="name" value={data.name}/><input type="hidden" name="date" value={data.date}/><input type="hidden" name="meal" value={data.serving}/>
      <label>식사 계획<select name="plan" required>{#each data.plans as p (p.id)}<option value={p.id}>{p.label}</option>{/each}</select></label>
      <label>기록 시각<Input name="time" type="time" required/></label>
      <label>제공 상태<select name="status" bind:value={status}><option value="provided">제공</option><option value="not_provided">미제공</option><option value="not_applicable">대상 아님</option></select></label>
      {#if status==='provided'}
        {#if data.mealStaff}<MealPerformer staff={data.mealStaff}/>{/if}
        <label>실제 식사 형태<Input name="actualDiet" required/></label>
        <label>제공한 도움<Input name="actualHelp" required/></label>
        <label>섭취량<select name="intake" required><option value="">선택</option>{#each Object.entries(intakeLabels) as [key,label] (key)}<option value={key}>{label}</option>{/each}</select></label>
      {:else}<label>사유<Input name="reason" required/></label>{/if}
      <label>관찰 사항<Input name="observation"/></label><label>조치<Input name="actionTaken"/></label>
    {/if}
    <Button type="submit">저장</Button>
  </form>
{/if}
<style>
  form{display:flex;align-items:end;flex-wrap:wrap;gap:.8rem;margin:1.5rem 0;padding:1rem;border:1px solid #51455c;border-radius:.6rem}
  h2{width:100%;font-weight:650}label{display:grid;gap:.4rem}select,textarea{background:#241f2f;color:inherit;border:1px solid #655b72;border-radius:.4rem;padding:.45rem}
  @media print{form{display:none}}
</style>
