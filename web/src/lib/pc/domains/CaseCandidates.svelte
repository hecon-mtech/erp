<script lang="ts">
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import type {caseCandidates} from '#lib/server/pc/case-candidates.ts';
  let {from,to,minimum,result,requestId,writable}:{from:string;to:string;minimum:string;result:ReturnType<typeof caseCandidates>|null;requestId:string;writable:boolean}=$props();
</script>
<h2>식사 기록 기반 사례 후보</h2>
<form method="GET">
  <label>관찰 시작일<Input type="date" name="from" value={from} required/></label>
  <label>관찰 종료일<Input type="date" name="to" value={to} required/></label>
  <label>최소 발생 횟수<Input type="number" min="1" name="minimum" value={minimum} required/></label>
  <Button type="submit">후보 조회</Button>
</form>
{#if result}
  {#each result.candidates as c (c.key)}
    <details><summary>{c.name} · {c.rule} · {c.evidence.length}건{c.stage?' · '+c.stage:''}</summary>
      <ul>{#each c.evidence as e (e.recordId)}<li>{e.date} · 계획 {e.planVersionId} ({e.planned}) · 식사 기록 {e.recordId} ({e.actual})</li>{/each}</ul>
      {#if writable && !c.stage}
        <form method="POST" action="?/record">
          <input type="hidden" name="requestId" value={requestId+'-'+c.key}/>
          <input type="hidden" name="date" value={to}/>
          <input type="hidden" name="subjectId" value={c.residentId}/>
          <input type="hidden" name="field.stage" value="후보 검토"/>
          <input type="hidden" name="field.candidateKey" value={c.key}/>
          <input type="hidden" name="field.observedFrom" value={from}/>
          <input type="hidden" name="field.observedTo" value={to}/>
          <input type="hidden" name="field.minimum" value={minimum}/>
          <input type="hidden" name="field.evidence" value={c.rule}/>
          <label>사례 식별명<Input name="field.caseKey" required/></label>
          <label>검토 내용<Input name="field.summary" required/></label>
          <Button type="submit">근거 확인 후 사례 검토 등록</Button>
        </form>
      {/if}
    </details>
  {:else}<p>조건에 해당하는 반복 기록이 없습니다.</p>{/each}
{/if}
<style>
  h2{font-size:1.25rem;font-weight:650}form{display:flex;align-items:end;flex-wrap:wrap;gap:.8rem;margin:1rem 0}
  label{display:grid;gap:.3rem}details{padding:.8rem;border-bottom:1px solid #51455c}summary{cursor:pointer}ul{margin:.8rem 0}
</style>
