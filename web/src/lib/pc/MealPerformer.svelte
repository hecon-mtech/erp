<script lang="ts">
  import {Input} from '#lib/components/ui/input/index.js';
  let {staff,prefix=''}:{staff:{actor:string;choices:{id:string;email:string}[]};prefix?:string}=$props();
  let performer=$state('');
</script>
{#if staff.choices.length}
  <label>실제 수행 직원<select name={prefix+'performer'} bind:value={performer}><option value="">본인 수행</option>{#each staff.choices as s (s.id)}<option value={s.id}>{s.email}</option>{/each}</select></label>
  {#if performer}<label>대리 입력 사유<Input name={prefix+'proxyReason'} required/></label>{/if}
{/if}
<style>label{display:grid;gap:.3rem}select{border:1px solid currentColor;border-radius:.4rem;padding:.4rem}</style>
