<script lang="ts">
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import {facilityDate} from './field-types.ts';
  let {busy,save,cancel}:{busy:boolean;save:(answer:string)=>void;cancel:()=>void}=$props();
  let mode=$state('day'),start=$state(''),end=$state('');
  function submit(e:SubmitEvent){
    e.preventDefault();
    save(mode==='day'?end:mode==='until'?end+'까지':start+'부터 '+end+'까지');
  }
</script>
<form onsubmit={submit} aria-label="식사 조회 기간">
  <label>조회 범위<select bind:value={mode} disabled={busy}><option value="day">하루</option><option value="until">지정한 날까지</option><option value="range">기간 지정</option></select></label>
  {#if mode==='range'}<label>시작일<Input type="date" bind:value={start} required disabled={busy}/></label>{/if}
  <label>{mode==='day'?'기준일':'종료일'}<Input type="date" bind:value={end} min={mode==='range'?start:undefined} required disabled={busy}/></label>
  <Button type="button" variant="outline" disabled={busy} onclick={()=>end=facilityDate()}>오늘</Button>
  <Button type="submit" disabled={busy}>조회</Button>
  <Button type="button" disabled={busy} onclick={()=>save('여태까지')}>여태까지</Button>
  <Button type="button" variant="outline" disabled={busy} onclick={()=>save('기록된 모든 날짜')}>기록된 모든 날짜</Button>
  <Button type="button" variant="outline" disabled={busy} onclick={cancel}>취소</Button>
</form>
<style>
  form{display:flex;align-items:end;flex-wrap:wrap;gap:.7rem;padding:1rem;background:#211e2d;border:1px solid #665971;border-radius:1rem;color-scheme:dark}
  label{display:grid;gap:.3rem}select,form :global(input){color:#faf7ff;background:#272232;border:1px solid #82738e;border-radius:.5rem;padding:.45rem;min-height:44px}
  form :global(button){min-height:44px}
</style>
