<script lang="ts">
  import {onMount} from 'svelte';
  import {resolve} from '$app/paths';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import '#lib/styles/shadcn.css';
  import type {openDocument} from '#lib/server/pc/family-shares.ts';
  let token='',proof=$state(''),message=$state(''),busy=$state(false);
  let document=$state<ReturnType<typeof openDocument>|null>(null);
  let requestId='';
  const servings:Record<string,string>={breakfast:'아침',lunch:'점심',dinner:'저녁',snack:'간식'};
  const outcomes:Record<string,string>={provided:'제공',not_provided:'미제공',not_applicable:'대상 아님'};
  onMount(()=>{
    token=location.hash.slice(1);
    history.replaceState(history.state,'',location.pathname);
    requestId=crypto.randomUUID();
  });
  async function view(event:SubmitEvent){
    event.preventDefault();if(busy)return;
    message='';busy=true;
    try{
      const response=await fetch(resolve('/family/document/view'),{method:'POST',headers:{'content-type':'application/json'},
        cache:'no-store',referrerPolicy:'no-referrer',body:JSON.stringify({token,proof:proof.trim(),requestId})});
      const data=await response.json();
      if(!response.ok){message=data.message;return;}
      document=data;proof='';token='';
    }catch{message='열람 결과를 확인할 수 없습니다. 다시 확인해 주세요.';}finally{busy=false;}
  }
</script>
<svelte:head><title>보호자 문서 열람</title><meta name="referrer" content="no-referrer"/></svelte:head>
<main>
  <h1>보호자 문서 열람</h1>
  {#if document}
    <h2>{document.resident} · {document.month} 제공내역 · {document.version}차</h2>
    {#each document.days as day (day.date)}<section><h3>{day.date}</h3>
      {#each day.meals as meal,i (i)}<p>{servings[meal.serving]??meal.serving} · {outcomes[meal.status]??meal.status}{meal.diet?' · '+meal.diet:''}</p>{/each}
    </section>{/each}
    <Button variant="outline" onclick={()=>{document=null;message='문서를 닫았습니다. 다시 열람하려면 받은 링크를 여세요.';}}>문서 닫기</Button>
  {:else}
    <form onsubmit={view}><label>시설에서 별도로 받은 확인 코드<Input required type="password" autocomplete="off" bind:value={proof}/></label><Button type="submit" disabled={busy}>열람</Button></form>
  {/if}
  {#if message}<p role="alert">{message}</p>{/if}
</main>
<style>
  main{max-width:44rem;margin:auto;padding:2rem;font-family:system-ui,sans-serif}h1,h2,h3{font-weight:650;margin:1rem 0}
  h1{font-size:2rem}label{display:grid;gap:.45rem}form{display:grid;gap:1rem}section{padding-bottom:.6rem;border-bottom:1px solid #8886}
</style>
