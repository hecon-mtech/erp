<script lang="ts">
 import MealPerformer from './MealPerformer.svelte';
 import {resolve} from '$app/paths';
 import {Input} from '#lib/components/ui/input/index.js';
 import {intakeLabels} from './reports.ts';
 import type {PageData} from '../../routes/pc/2-1-1/batch/$types';
 let {option,staff}:{option:PageData['batch']['options'][number];staff:PageData['staff']}=$props();
 let selected=$state(false),status=$state('');
 const key=$derived(option.admissionId+':'+option.planItemId);
</script>
<fieldset>
  <legend><label><input type="checkbox" name="selected" value={key} bind:checked={selected} disabled={!staff.canRecord}/> {option.name} · {option.birthDate} · 입소 {option.admissionId}</label></legend>
  <p>계획 {option.planItemId} · {option.scheduledTime} · {option.plannedDiet} · {option.plannedHelp}</p>
  {#each option.records as r (r.id)}<p><a href={resolve('/pc/2-1-1/corrections')+'?mealId='+r.id}>기록 {r.id} · {r.revision}차 이력</a> · {r.status==='provided'?'제공':r.status==='not_provided'?'미제공':'대상 아님'} · {r.actualDiet??r.reason} · {r.actualHelp??''} · {intakeLabels[String(r.intake)]??''}</p>{/each}
  {#if selected}
    <div class="fields">
      <label>실제 시각<Input type="time" name={key+'.time'} required/></label>
      <label>제공 상태<select name={key+'.status'} bind:value={status} required><option value="">선택</option><option value="provided">제공</option><option value="not_provided">미제공</option><option value="not_applicable">대상 아님</option></select></label>
      {#if status==='provided'}
        <MealPerformer {staff} prefix={key+'.'}/>
        <label>실제 식사 형태<Input name={key+'.actualDiet'} required/></label><label>실제 도움<Input name={key+'.actualHelp'} required/></label>
        <label>섭취량<select name={key+'.intake'} required><option value="">선택</option>{#each Object.entries(intakeLabels) as [k,v] (k)}<option value={k}>{v}</option>{/each}</select></label>
      {:else if status}<label>사유<Input name={key+'.reason'} required/></label>{/if}
      <label>관찰 사항<Input name={key+'.observation'}/></label><label>조치<Input name={key+'.actionTaken'}/></label>
    </div>
  {/if}
</fieldset>
<style>
 fieldset{border:1px solid #888;border-radius:.4rem;padding:.7rem;margin:.5rem 0}.fields{display:flex;gap:.75rem;flex-wrap:wrap}.fields label{display:grid;gap:.25rem}select{padding:.4rem;border:1px solid currentColor;border-radius:.4rem}legend{font-weight:bold}
</style>
