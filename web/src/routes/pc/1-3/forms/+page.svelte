<script lang="ts">
 import '#lib/styles/shadcn.css';
 import {resolve} from '$app/paths';
 import ApprovedForm from '#lib/pc/ApprovedForm.svelte';
 let {data,form}=$props();
</script>
<svelte:head><title>평가 양식 승인·개정 · MTech</title></svelte:head>
<main>
  <a href={resolve('/pc/[[menu]]',{menu:'1-3'})}>평가 양식 목록</a><h1>평가 양식 승인·개정</h1>
  <ul>{#each data.versions as v (v.id)}<li><a href={'?templateVersionId='+v.id}>{v.tool_code} · {v.title} · {v.version}차 · {v.effectiveOn} 적용</a></li>{:else}<li>등록한 시설 승인 양식이 없습니다.</li>{/each}</ul>
  {#if data.template?.approval}
    <p>{data.template.approval.approvedOn} · {data.template.approval.authority} · {data.template.approval.sourceRef}</p>
    <a href={resolve('/pc/1-3/forms')}>새 도구 등록</a>
  {/if}
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  {#key data.requestId}<ApprovedForm {data}/>{/key}
</main>
<style>main{max-width:66rem;margin:2rem auto;padding:1rem}h1{font-weight:700;font-size:1.6rem}ul,p{margin:1rem 0}a{text-decoration:underline}</style>
