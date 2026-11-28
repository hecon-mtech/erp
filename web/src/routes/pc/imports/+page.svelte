<script lang="ts">
  import '#lib/styles/shadcn.css';
  import {importColumns,importEntities,importLabels,type Entity} from '#lib/pc/import-types.ts';
  import {resolve} from '$app/paths';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  let {data,form}=$props();
  let entity=$state<Entity>('resident');
  const labels={create:'신규',link:'기존 대상 연결',mapped:'이미 연결',error:'오류'};
</script>
<svelte:head><title>시설 자료 이전 · MTech</title></svelte:head>
<main>
  <a href={resolve('/pc/[[menu]]',{menu:'9-1-1'})}>초기 기준 자료와 설정</a>
  <h1>시설 자료 이전</h1>
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  {#if data.writable}
    <form method="POST" enctype="multipart/form-data" action="?/preview">
      <input type="hidden" name="requestId" value={data.requestId}/>
      <label>자료 종류<select name="entity" bind:value={entity}>{#each importEntities as e (e)}<option value={e}>{importLabels[e]}</option>{/each}</select></label>
      <label>원본 시스템<Input name="source" required/></label>
      <label>{importLabels[entity]} 파일 (UTF-8 TSV)<Input name="file" type="file" accept=".tsv,.txt" required/></label>
      <p>첫 행의 필수 열은 {importColumns[entity].join(', ')}입니다. 기존 대상과 연결할 때 targetId를 추가합니다. 각 열은 탭으로 구분합니다.</p>
      {#if entity==='staff'}<p>기존 직원은 계정과 이메일을 대조합니다. 신규 직원은 권한 없는 이전용 직원 번호로 등록합니다.</p>{:else if entity!=='resident'}<p>시설에 먼저 등록한 기준 자료에 원본 키를 연결합니다. 대상이 없거나 여러 개면 해당 행의 확인이 필요합니다.</p>{/if}
      <Button type="submit">시험 이전</Button>
    </form>
  {/if}
  <form method="GET"><label>배치 번호<Input name="batch" type="number" min="1" required/></label><Button type="submit" variant="outline">이전 결과 조회</Button></form>
  {#if data.batch}
    {@const b=data.batch}
    <h2>배치 {b.batchId} · {importLabels[b.entity]} · {b.source} · {b.status==='confirmed'?'확정':'검토 대기'}</h2>
    <p>총 {b.totals.rows}행 · 신규 {b.totals.create} · 연결 {b.totals.link} · 이미 연결 {b.totals.mapped} · 오류 {b.totals.error}</p>
    <div class="scroll"><table><thead><tr><th>행</th><th>원본 키</th><th>이름·명칭</th>{#if b.entity==='resident'}<th>생년월일</th>{/if}<th>대상 번호</th><th>처리</th><th>오류</th></tr></thead>
    <tbody>{#each b.rows as r (r.line)}<tr><td>{r.line}</td><td>{r.sourceKey}</td><td>{r.name}</td>{#if b.entity==='resident'}<td>{r.birthDate}</td>{/if}<td>{r.targetId??'—'}</td><td>{labels[r.status]}</td><td>{r.error??'—'}</td></tr>{/each}</tbody></table></div>
    {#if b.status==='preview' && b.totals.error===0 && data.writable}
      <form method="POST" action="?/confirm">
        <input type="hidden" name="requestId" value={data.requestId}/><input type="hidden" name="batchId" value={b.batchId}/>
        <Button type="submit">대사 결과 확인 후 이전 확정</Button>
      </form>
    {/if}
  {/if}
</main>
<style>
  main{max-width:75rem;margin:2rem auto;padding:1.5rem}h1,h2{font-weight:700;margin:1rem 0}h1{font-size:2rem}
  a{text-decoration:underline}form{display:flex;gap:1rem;align-items:end;flex-wrap:wrap;border:1px solid currentColor;border-radius:.5rem;padding:1rem;margin:1rem 0}
  select{padding:.45rem;border:1px solid currentColor;border-radius:.4rem;background:inherit;color:inherit}label{display:grid;gap:.3rem}form p{width:100%}.scroll{overflow:auto}table{width:100%;border-collapse:collapse}td,th{padding:.5rem;text-align:left;border-bottom:1px solid currentColor}
</style>
