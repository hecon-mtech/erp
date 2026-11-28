<script lang="ts">
  import {resolve} from '$app/paths';
  import {Input} from '#lib/components/ui/input/index.js';
  import {Button} from '#lib/components/ui/button/index.js';
  import '#lib/styles/shadcn.css';
  let {data,form}=$props();
</script>
<main>
  <a href={resolve('/pc/[[menu]]',{menu:data.menu.code})}>{data.title}</a>
  <h1>원기록 #{data.row.recordId} · {data.row.revision}차</h1>
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  <form method="POST" action="?/save">
    <input type="hidden" name="id" value={data.row.recordId}/><input type="hidden" name="menu" value={data.menu.code}/>
    <input type="hidden" name="revision" value={data.row.revision}/><input type="hidden" name="requestId" value={data.requestId}/>
    {#each data.menu.fields??[] as f (f.key)}
      <label>{f.label}{#if f.type==='choice'}<select name={f.key} value={data.row.values[f.key]??''} required={f.required!==false}><option value="">선택</option>{#each f.options??[] as v (v)}<option value={v}>{v}</option>{/each}</select>
      {:else}<Input type={f.type} step={f.type==='number'?'any':undefined} name={f.key} value={data.row.values[f.key]??''} required={f.required!==false}/>{/if}</label>
    {/each}
    {#if data.menu.code==='2-1'}<label><input type="checkbox" name="cancelled"/> 이 제공 사건을 취소하고 실적 집계에서 제외</label>{/if}
    <label>정정 사유<Input name="reason" required/></label><Button type="submit">정정 저장</Button>
  </form>
  <h2>정정 이력</h2>{#each data.row.history as revision (Number(revision.revision))}
    <details><summary>{revision.revision}차 · {revision.actor} · {revision.reason}</summary>
      <p>이전 값 {JSON.stringify(revision.prior)}</p><p>정정값 {JSON.stringify(revision.revised)}</p>
    </details>
  {:else}<p>정정 이력이 없습니다.</p>{/each}
</main>
<style>main{max-width:65rem;margin:2rem auto;padding:1rem}form{display:flex;flex-wrap:wrap;align-items:end;gap:1rem;margin:1rem 0}label{display:grid;gap:.3rem}h1,h2{font-size:1.4rem;font-weight:600;margin:1rem 0}a{text-decoration:underline}</style>
