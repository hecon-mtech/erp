<script lang="ts">
  import '#lib/styles/shadcn.css';
  import AssessmentPlan from '#lib/pc/AssessmentPlan.svelte';
  import {resolve} from '$app/paths';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  let {data,form}=$props();
</script>
<svelte:head><title>수급자 평가 기록 · MTech</title></svelte:head>
<main>
  <a href={resolve('/pc/[[menu]]',{menu:'1-3'})}>평가 양식 목록</a>
  <h1>수급자 평가 기록</h1>
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  <form method="GET">
    <label>기준일<Input type="date" name="date" value={data.date} required/></label>
    <label>입소 건<select name="admissionId"><option value="">전체</option>
      {#each data.stays as r (r.admissionId)}<option value={r.admissionId} selected={r.admissionId===data.stay}>{r.name} · {r.birthDate} · 입소 {r.admissionId}</option>{/each}
    </select></label><Button type="submit">평가 목록 조회</Button>
  </form>
  {#if data.stay && data.mode==='plan'}<AssessmentPlan {data}/>{/if}
  {#if data.stay && data.mode!=='plan'}
    <ul>{#each data.assessments as a (a.id)}
      <li><a href={'?'+new URLSearchParams({assessmentId:String(a.id),date:data.date})}>{a.assessed_on} · {data.templates.find(t=>t.id===a.template_id)?.title} · {a.status==='draft'?'작성 중':'완료'} · 평가 {a.id}</a></li>
    {:else}<li>작성된 평가가 없습니다.</li>{/each}</ul>
    <form method="POST">
      <input type="hidden" name="action" value="create"/><input type="hidden" name="requestId" value={'create-'+data.requestId}/>
      <input type="hidden" name="admissionId" value={data.stay}/>
      <label>정정할 완료 평가<select name="priorAssessmentId"><option value="">신규 평가</option>{#each data.assessments.filter(a=>a.status==='complete') as previous (previous.id)}<option value={previous.id}>#{previous.id} · {previous.assessed_on}</option>{/each}</select></label>
      <label>정정 시 사유<Input name="changeReason"/></label><label>평가일<Input type="date" name="date" value={data.date} required/></label>
      <label>평가 양식<select name="templateVersionId" required><option value="">선택</option>{#each data.templates as t (t.id)}<option value={t.id}>{t.title}</option>{/each}</select></label>
      <Button type="submit">초안 생성</Button>
    </form>
  {/if}
  {#if data.assessment}
    {@const assessment=data.assessment}
    <h2>{data.templates.find(t=>t.id===assessment.template_id)?.title}</h2>
    <p>입소 {assessment.admission_id} · {assessment.assessed_on} · {assessment.status==='draft'?'작성 중':'완료'}</p>
    {#each data.items as item (item.item_code)}
      {@const response=assessment.answers.find(a=>a.item_code===item.item_code)}
      {@const answer=response?.value}
      {#if assessment.status==='draft'}
        <form method="POST">
          <input type="hidden" name="action" value="answer"/><input type="hidden" name="requestId" value={item.item_code+'-'+data.requestId}/>
          <input type="hidden" name="revision" value={assessment.revision}/><input type="hidden" name="assessmentId" value={assessment.id}/>
          <input type="hidden" name="date" value={assessment.assessed_on}/><input type="hidden" name="itemCode" value={item.item_code}/>
          <label>{item.prompt}{item.required?' (필수)':''}
            {#if item.value_type==='boolean'}
              <select name="answer" required><option value="">선택</option><option value="true" selected={answer===true}>예</option><option value="false" selected={answer===false}>아니요</option></select>
            {:else if item.value_type==='number'}<Input type="number" step="any" name="answer" value={answer===undefined?'':String(answer)} required/>
            {:else}<textarea name="answer" value={answer===undefined?'':String(answer)} required></textarea>{/if}
          </label><label>원점수<Input type="number" name="rawScore" step="any" value={response?.raw_score??''}/></label>{#if response}<label>응답 변경 사유<Input name="changeReason"/></label>{/if}<Button type="submit">문항 저장</Button>
        </form>
      {:else}<p>{item.prompt} · {answer===undefined?'미작성':answer===true?'예':answer===false?'아니요':answer}{response?.raw_score!=null?' · 원점수 '+response.raw_score:''}</p>{/if}
    {/each}
    {#if assessment.status==='draft'}
      <form method="POST">
        <input type="hidden" name="action" value="complete"/><input type="hidden" name="requestId" value={'complete-'+data.requestId}/>
        <input type="hidden" name="revision" value={assessment.revision}/><input type="hidden" name="assessmentId" value={assessment.id}/><input type="hidden" name="date" value={assessment.assessed_on}/>
        <Button type="submit">평가 완료</Button>
      </form>
    {/if}
  {/if}
</main>
<style>
  main{max-width:64rem;margin:2rem auto;padding:1.5rem}h1,h2{font-size:1.65rem;font-weight:bold;margin:1rem 0}h2{font-size:1.25rem}form{display:flex;align-items:end;gap:1rem;flex-wrap:wrap;margin:1rem 0}label{display:grid;gap:.3rem}select,textarea{border:1px solid currentColor;border-radius:.4rem;padding:.4rem}a{text-decoration:underline}p[role=alert]{font-weight:bold}li{margin:.6rem 0}
</style>
