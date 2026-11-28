<script lang="ts">
  import {invalidateAll} from '$app/navigation';
  import {resolve} from '$app/paths';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import '#lib/styles/shadcn.css';
  let {data}=$props();
  let grantId=$state(''), reportId=$state(''), scope=$state('days'), expiresOn=$state('');
  let result=$state<{link:string;proof:string;shareId:number}|null>(null);
  let message=$state(''),busy=$state(false);
  const grant=$derived(data.grants.find(g=>String(g.id)===grantId));
  const options=$derived(data.reports.filter(r=>r.residentId===grant?.residentId));
  const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const secret=(bytes:number)=>hex(crypto.getRandomValues(new Uint8Array(bytes)));
  const digest=async(value:string)=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
  let pending:{key:string;token:string;proof:string;requestId:string}|null=null;
  async function issue(event:SubmitEvent){
    event.preventDefault();
    if(!grant || busy)return;
    message='';result=null;busy=true;
    try{
      const key=[grant.id,reportId,scope,expiresOn].join('|');
      if(pending?.key!==key)pending={key,token:secret(32),proof:secret(16),requestId:crypto.randomUUID()};
      const {token,proof,requestId}=pending;
      const response=await fetch(resolve('/api/family-shares'),{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({residentId:grant.residentId,grantId:grant.id,reportId:Number(reportId),scope,expiresOn,
          linkDigest:await digest(token),proofDigest:await digest(proof),requestId})});
      const body=await response.json();
      if(!response.ok){message=body.error.message;return;}
      result={link:new URL(resolve('/family/document'),location.href).href+'#'+token,proof,shareId:body.shareId};
      pending=null;await invalidateAll();
    }catch{message='발급 결과를 확인할 수 없습니다. 같은 입력으로 다시 확인해 주세요.';}finally{busy=false;}
  }
  async function revoke(event:SubmitEvent,id:number){
    event.preventDefault();
    if(busy)return;
    const reason=String(new FormData(event.currentTarget as HTMLFormElement).get('reason')??'');
    busy=true;message='';
    try{
      const response=await fetch(resolve('/api/family-shares/[shareId]/revoke',{shareId:String(id)}),{method:'POST',
        headers:{'content-type':'application/json'},body:JSON.stringify({reason,requestId:crypto.randomUUID()})});
      const body=await response.json();
      if(!response.ok){message=body.error.message;return;}
      if(result?.shareId===id)result=null;
      await invalidateAll();
    }catch{message='회수 상태를 다시 조회해 주세요.';}finally{busy=false;}
  }
</script>
<svelte:head><title>보호자 문서 공유 · MTech</title><meta name="referrer" content="no-referrer"/></svelte:head>
<main>
  <a href={resolve('/pc/[[menu]]',{menu:'10-6'})}>보호자 계정 연결</a>
  <h1>보호자 문서 공유</h1>
  <form onsubmit={issue}>
    <label>승인된 수급자·보호자<select required bind:value={grantId} onchange={()=>{reportId='';scope='days';}}><option value="">선택</option>{#each data.grants as g (g.id)}<option value={String(g.id)}>{g.label}</option>{/each}</select></label>
    <label>확정 월간 문서<select required bind:value={reportId}><option value="">선택</option>{#each options as r (r.id)}<option value={String(r.id)}>{r.label}</option>{/each}</select></label>
    <label>공개 항목<select bind:value={scope}><option value="days">수급자 이름·월·차수·제공일</option>{#if grant?.scope==='월간 제공일 및 식사 제공 내역'}<option value="meals">제공일과 끼니별 제공 상태·식사 형태</option>{/if}</select></label>
    <label>열람 만료일<Input required type="date" bind:value={expiresOn}/></label>
    <Button type="submit" disabled={busy}>문서 링크 발급</Button>
  </form>
  {#if result}
    <section><h2>발급 번호 {result.shareId}</h2><p>확인된 보호자에게 링크와 확인 코드를 서로 다른 경로로 전달하세요. 이 화면을 벗어나면 다시 확인할 수 없습니다.</p>
      <label>보호자 링크<Input readonly value={result.link}/></label><label>확인 코드<Input readonly value={result.proof}/></label>
    </section>
  {/if}
  {#if message}<p role="alert">{message}</p>{/if}
  <h2>발급 이력</h2>
  {#each data.shares as s (s.id)}
    <article><h3>#{s.id} · {s.label}</h3><p>만료일 {s.expiry}{s.revoked?' · 회수 완료':''}</p>
      {#if !s.revoked}<form onsubmit={(event)=>revoke(event,s.id)}><label>회수 사유<Input name="reason" required/></label><Button type="submit" variant="outline" disabled={busy}>회수</Button></form>{/if}
    </article>
  {:else}<p>발급한 문서가 없습니다.</p>{/each}
</main>
<style>
  main{max-width:64rem;margin:auto;padding:2rem;font-family:system-ui,sans-serif}h1,h2,h3{font-weight:650;margin:1rem 0}h1{font-size:2rem}
  form{display:flex;gap:.8rem;align-items:end;flex-wrap:wrap}label{display:grid;gap:.35rem;margin:.6rem 0}select{color:inherit;border:1px solid #7778;padding:.4rem}section,article{margin:1rem 0;border-bottom:1px solid #8887;padding-bottom:1rem}
</style>
