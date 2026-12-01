<script lang="ts">
  import EvidenceCard from '#lib/pc/EvidenceCard.svelte';
  import DetailPage from '#lib/pc/DetailPage.svelte';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import {resolve} from '$app/paths';
  import {fileNames,fileFields,fileStages,nextStages} from '#lib/pc/admission-files.ts';
  let {data,form}=$props();
</script>
<svelte:head><title>입소 서류와 처리 이력 · MTech</title></svelte:head>
<DetailPage>
  <a href={resolve('/pc/[[menu]]',{menu:'1-1'})}>수급자 목록</a><h1>입소 서류와 처리 이력</h1>
  {#if data.residentId}{#key data.residentId}<EvidenceCard residentId={data.residentId}/>{/key}{/if}
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  <form method="GET">
    <label>수급자<select name="residentId" required><option value="">선택</option>{#each data.residents as r (r.residentId)}<option value={r.residentId} selected={r.residentId===data.residentId}>{r.name} · {r.birthDate} · {r.residentId}</option>{/each}</select></label>
    <label>작성할 문서<select name="kind">{#each Object.entries(fileNames) as [key,name] (key)}<option value={key} selected={key===data.kind}>{name}</option>{/each}</select></label><Button type="submit">열기</Button>
  </form>
  {#if data.residentId}
    <h2>문서 목록</h2>
    <ul>{#each data.latest as r (r.id)}<li><a href={'?'+new URLSearchParams({residentId:String(data.residentId),fileId:String(r.id),kind:r.kind})}>{r.id} · {fileNames[r.kind]} · {fileStages[r.stage]} · {r.occurredOn}</a></li>{:else}<li>등록된 문서가 없습니다.</li>{/each}</ul>
    {#snippet evidence()}
      <label>발생일<Input type="date" name="occurredOn" value={data.date} required/></label>
      <label>증빙 내용·참조번호<Input name="evidence" required/></label><label>검토·보완·개정 사유<Input name="note"/></label>
    {/snippet}
    {#if data.file}
      {@const file=data.file}
      <h2>문서 {file.id} · {fileNames[file.kind]}</h2>
      {#each fileFields[file.kind] as field (field.key)}{#if file.metadata[field.key]}<p>{field.label} · {file.metadata[field.key]}</p>{/if}{/each}
      {#if file.predecessorId}<p>이전 문서 {file.predecessorId}</p>{/if}
      <ol>{#each data.rows.filter(r=>r.id===file.id) as r (r.revision)}<li>{r.occurredOn} · {fileStages[r.stage]} · {r.evidence} · {r.actor}{r.note?' · '+r.note:''}</li>{/each}</ol>
      {#if nextStages(file.kind,file.stage).length && !data.latest.some(r=>r.predecessorId===file.id)}
        <form method="POST">
          <input type="hidden" name="action" value="advance"/><input type="hidden" name="residentId" value={data.residentId}/><input type="hidden" name="fileId" value={file.id}/>
          <input type="hidden" name="kind" value={file.kind}/><input type="hidden" name="revision" value={file.revision}/><input type="hidden" name="requestId" value={'stage-'+data.requestId}/>
          <label>처리 단계<select name="stage" required><option value="">선택</option>{#each nextStages(file.kind,file.stage) as stage (stage)}<option value={stage}>{fileStages[stage]}</option>{/each}</select></label>
          {@render evidence()}<Button type="submit">처리 이력 저장</Button>
        </form>
      {/if}
    {/if}
    <h2>{fileNames[data.kind]} 작성</h2>
    <form method="POST">
      <input type="hidden" name="action" value="start"/><input type="hidden" name="residentId" value={data.residentId}/><input type="hidden" name="kind" value={data.kind}/><input type="hidden" name="requestId" value={'start-'+data.requestId}/>
      <label>입소 건<select name="admissionId" required={data.kind==='plan_explanation'}><option value="">선택</option>{#each data.stays as s (s.admissionId)}<option value={s.admissionId}>{new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul'}).format(s.admittedAt*1000)} · 입소 {s.admissionId}</option>{/each}</select></label>
      {#if ['plan_explanation','external'].includes(data.kind)}<label>확정 계획 번호<Input name="planVersionId" type="number" min="1" required={data.kind==='plan_explanation'}/></label>{/if}
      <label>개정 전 문서<select name="predecessorId"><option value="">신규</option>{#each data.latest.filter(r=>r.kind===data.kind&&!data.latest.some(f=>f.predecessorId===r.id)) as r (r.id)}<option value={r.id}>{r.id} · {fileStages[r.stage]} · {r.occurredOn}</option>{/each}</select></label>
      {#each fileFields[data.kind] as field (field.key)}
        <label>{field.label}{#if field.type==='choice'}<select name={field.key} required={field.required}><option value="">선택</option>{#each field.options??[] as opt (opt)}<option value={opt}>{opt}</option>{/each}</select>
          {:else}<Input name={field.key} type={field.type} required={field.required}/>{/if}</label>
      {/each}
      {@render evidence()}<Button type="submit">문서 저장</Button>
    </form>
  {/if}
</DetailPage>
<style>
  form{display:flex;align-items:end;gap:1rem;flex-wrap:wrap;margin:1rem 0}label{display:grid;gap:.3rem}select{border:1px solid currentColor;border-radius:.4rem;padding:.4rem}a{text-decoration:underline}p[role=alert]{font-weight:bold}li{margin:.6rem 0}
</style>
