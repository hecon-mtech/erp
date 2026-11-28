<script lang="ts">
 import '#lib/styles/shadcn.css';
 import {resolve} from '$app/paths';
 import {Button} from '#lib/components/ui/button/index.js';
 import {Input} from '#lib/components/ui/input/index.js';
 import MealBatchRow from '#lib/pc/MealBatchRow.svelte';
 let {data,form}=$props();
 const meals={breakfast:'아침',lunch:'점심',dinner:'저녁',snack:'간식'};
</script>
<svelte:head><title>끼니별 식사 통합 입력 · MTech</title></svelte:head>
<main><a href={resolve('/pc/[[menu]]',{menu:'2-1-1'})}>끼니별 식사 조회</a><h1>끼니별 식사 통합 입력</h1>
  <form method="GET"><label>기록일<Input type="date" name="date" value={data.batch.date} required/></label>
    <label>끼니<select name="meal">{#each Object.entries(meals) as [k,v] (k)}<option value={k} selected={data.batch.meal===k}>{v}</option>{/each}</select></label>
    <Button type="submit">계획 조회</Button>
  </form>
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  {#if data.batch.options.length}
    <form method="POST">
      <input type="hidden" name="requestId" value={data.requestId}/><input type="hidden" name="date" value={data.batch.date}/><input type="hidden" name="meal" value={data.batch.meal}/>
      <p>실제 기록할 수급자와 계획을 선택해 주세요.</p>
      {#each data.batch.options as option (data.batch.date+':'+data.batch.meal+':'+option.planItemId)}<MealBatchRow {option} staff={data.staff}/>{/each}
      {#if data.staff.canRecord}<Button type="submit">선택한 식사 기록 저장</Button>{/if}
    </form>
  {:else}<p>선택한 날짜·끼니에 유효한 식사 계획이 없습니다.</p>{/if}
</main>
<style>main{max-width:70rem;margin:2rem auto;padding:1rem}h1{font-size:1.6rem;font-weight:bold}form{margin:1rem 0}form[method=GET]{display:flex;align-items:end;gap:1rem}label{display:grid}a{text-decoration:underline}select{border:1px solid currentColor;border-radius:.4rem;padding:.4rem}</style>
