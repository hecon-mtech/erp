<script lang="ts">
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import type {PageData} from '../../routes/pc/1-3/forms/$types';
  let {data}:{data:PageData}=$props();
  type Draft={id:number;itemCode:string;domain:string;prompt:string;valueType:string;requiredRole:string;required:string};
  function blank(id:number):Draft{return {id,itemCode:'',domain:'',prompt:'',valueType:'text',requiredRole:'care_worker',required:'yes'};}
  const source=()=>data.template?.approval?data.template:null;
  function initial(){return source()?.items.map((r,i)=>({id:i,itemCode:r.item_code,domain:r.domain,prompt:r.prompt,valueType:r.value_type,requiredRole:r.required_role,required:r.required?'yes':'no'}))??[blank(0)];}
  let rows=$state<Draft[]>(initial());
  let type=$state(source()?.assessment_type??'basic');
  function addItem(){rows.push(blank(Math.max(0,...rows.map(r=>r.id))+1));}
</script>
<form method="POST">
  <input type="hidden" name="requestId" value={data.requestId}/><input type="hidden" name="previousVersion" value={source()?.version??0}/>
  <label>도구 코드<Input name="toolCode" value={source()?.tool_code??''} readonly={!!source()} required/></label>
  <label>양식명<Input name="title" value={source()?.title??''} required/></label>
  <label>평가 유형<select name="type" bind:value={type}><option value="basic">기초평가</option><option value="needs">욕구사정</option><option value="outcome">결과평가</option><option value="case_followup">사례 후속평가</option></select></label>
  {#if type==='basic'}<label>기초평가 구분<select name="category" required><option value="">선택</option>{#each [['fall','낙상'],['pressure_injury','욕창'],['cognition','인지']] as [key,label] (key)}<option value={key} selected={source()?.category===key}>{label}</option>{/each}</select></label>{/if}
  <label>승인 기관·담당자<Input name="authority" required/></label><label>원본 증빙·문서 번호<Input name="sourceRef" required/></label>
  <label>승인일<Input name="approvedOn" type="date" required/></label><label>적용 시작일<Input name="effectiveOn" type="date" required/></label>
  <h2>승인 문항</h2>
  {#each rows as row,i (row.id)}
    <fieldset><legend>문항 {i+1}</legend>
      <label>문항 코드<Input name="itemCode" bind:value={row.itemCode} required/></label>
      <label>영역<Input name="domain" bind:value={row.domain} required/></label>
      <label>문항 내용<textarea name="prompt" bind:value={row.prompt} required></textarea></label>
      <label>응답 형식<select name="valueType" bind:value={row.valueType}><option value="text">서술</option><option value="number">수치</option><option value="boolean">예·아니요</option></select></label>
      <label>작성 직종 코드<Input name="requiredRole" bind:value={row.requiredRole} required/></label>
      <label>필수 여부<select name="required" bind:value={row.required}><option value="yes">필수</option><option value="no">선택</option></select></label>
      {#if rows.length>1}<Button type="button" variant="outline" onclick={()=>rows=rows.filter(x=>x.id!==row.id)}>문항 제외</Button>{/if}
    </fieldset>
  {/each}
  <Button type="button" variant="outline" onclick={addItem}>문항 추가</Button>
  <Button type="submit">{source()?'개정 버전 등록':'승인 양식 등록'}</Button>
</form>
<style>
 form,fieldset{display:flex;flex-wrap:wrap;align-items:end;gap:1rem}fieldset{flex-basis:100%;border:1px solid #777;border-radius:.4rem;padding:1rem}
 label{display:grid;gap:.3rem}textarea,select{padding:.4rem;border:1px solid currentColor;border-radius:.4rem}h2{width:100%;font-weight:700}
</style>
