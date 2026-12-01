<script lang="ts">
  import {tick} from 'svelte';
  import {readLines} from './read-lines.ts';
  import ReportTable from './ReportTable.svelte';
  import type {ReportSection,ReportTable as Table} from './report-types.ts';
  import MealDates from './MealDates.svelte';
  import MissingFields from './MissingFields.svelte';
  import type {ChatField} from './field-types.ts';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import EvidencePreview, {type EvidencePhoto} from '#lib/pc/EvidencePreview.svelte';
  import EvidenceCard from '#lib/pc/EvidenceCard.svelte';
  import Orbit from './Orbit.svelte';
  import ResidentRegistration from './ResidentRegistration.svelte';
  import MealEvidence from './MealEvidence.svelte';
  import type {Person,Stay} from './meal-result.ts';
  type Resident={residentId:number;name:string;status:'admitted'|'discharged'|'not_admitted';roomName:string|null};
  const statusLabel={admitted:'입소 중',discharged:'퇴소',not_admitted:'미입소'};
  type Item={residentId:number;name:string;date:string|null;meal:string;stays:Stay[]};
  const meals:Record<string,string>={breakfast:'아침',lunch:'점심',dinner:'저녁',snack:'간식'};
  type Message={role:'user'|'assistant';content:string;gallery?:{photos:EvidencePhoto[];photoError:string};qrPath?:string;evidenceId?:number;items?:Item[];view?:string;reviewToken?:string;tools?:string[];table?:Table;sections?:ReportSection[];residents?:Resident[]};
  let fields=$state<ChatField[]>([]);
  let input=$state(''), busy=$state(false), messages=$state<Message[]>([]);
  let choices=$state<Person[]>([]), continuation=$state<string|null>(null), hasNext=$state(false);
  type Action={action:'fields';fields:Record<string,string>}|{action:'register';name:string;birthDate:string}|{action:'confirm'|'cancel'};
  let form=$state(''), initialName=$state(''),initialBirthDate=$state('');
  function submitFields(values:Record<string,string>){
    const summary=fields.map(f=>f.label+' · '+values[f.key]).join(', ');
    return submit(summary,undefined,false,form==='fields'?{action:'fields',fields:values}:undefined);
  }
  function cancelForm(){void submit('취소',undefined,false,{action:'cancel'});}
  let error=$state(''), progress=$state(''), draft=$state('');
  let follow=true;
  function trackScroll(){
    follow=document.documentElement.scrollHeight-window.innerHeight-window.scrollY<100;
  }
  async function scrollToLatest(){
    await tick();
    if(follow)window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});
  }
  let errorTools=$state<string[]>([]);
  async function submit(value:string,person?:Person,nextPage=false,action?:Action,token=continuation){
    if(!value.trim()||busy)return;
    const history=[...messages.map(({role,content})=>({role,content})),{role:'user',content:value.trim()}].slice(-16);
    const payload={history,continuation:token,selection:person?{residentId:person.id}:undefined,nextPage,...action};
    busy=true;error='';errorTools=[];draft='';progress='질문을 확인하고 있어요.';
    messages.push({role:'user',content:value.trim()});
    input='';follow=true;void scrollToLatest();
    try{
      const res=await fetch('/api/chat',{method:'POST',headers:{'content-type':'application/json',accept:'application/x-ndjson'},body:JSON.stringify(payload)});
      if(!res.ok||!res.body)throw new Error('응답을 받지 못했습니다.');
      let finished=false;
      for await(const line of readLines(res.body)){
        if(!line)continue;
        const frame=JSON.parse(line);
        if(frame.kind==='status'){progress=frame.text;continue;}
        if(frame.kind==='delta'){draft+=frame.text;void scrollToLatest();continue;}
        if(frame.kind!=='result')continue;
        finished=true;
        const reply=frame.reply;
        const tools:string[]=(frame.tools??'').split(',').map((name:string)=>name.trim()).filter(Boolean);
        if(frame.closed||reply.error?.code==='expired_command'){
          const previous=messages.find(m=>m.reviewToken===token);
          if(previous)previous.reviewToken=undefined;
        }
        if(!res.ok||reply.status==='error'){errorTools=tools;throw new Error(reply.error?.message??reply.message??'응답을 받지 못했습니다.');}
        messages.push({role:'assistant',content:reply.message,gallery:reply.operation==='evidence.photos' && reply.status==='success'?reply.result?.data:undefined,qrPath:reply.operation==='evidence.captureQr' && reply.status==='success'?reply.result?.data?.qrPath:undefined,evidenceId:['evidence.profile','residents.get'].includes(reply.operation) && reply.status==='success'?reply.result?.data?.residentId:undefined,reviewToken:reply.result?.form==='confirm'?reply.result.continuation:undefined,tools,table:reply.result?.table,sections:reply.result?.sections,residents:reply.result?.residents,items:reply.result?.items,view:reply.result?.view});
        fields=reply.result?.fields??[];form=reply.result?.form??'';initialName=reply.result?.name??'';initialBirthDate=reply.result?.birthDate??'';
        choices=reply.result?.people??[];continuation=reply.result?.continuation??null;hasNext=Boolean(reply.result?.nextPage);input='';
      }
      if(!finished)throw new Error('응답이 중단되었습니다. 처리 결과를 확인해 주세요.');
    }catch(e){error=e instanceof Error?e.message:'연결을 확인해 주세요.';}
    finally{busy=false;draft='';progress='';void scrollToLatest();}
  }
</script>
<svelte:window onscroll={trackScroll}/>
<section class="workspace" class:empty={!messages.length} aria-label="업무 채팅">
  <div class="title"><h1>업무 채팅</h1>
    {#if messages.length||error}<Button class="reset" type="button" disabled={busy} onclick={()=>{messages=[];form='';choices=[];continuation=null;hasNext=false;input='';error='';}}>새 대화</Button>{/if}
  </div>
  {#if !messages.length}
    <div class="intro"><div class="halo"></div><div class="symbol"><Orbit/></div><h2>어떤 업무를<br/>확인할까요?</h2></div>

  {/if}
  <div role="log" aria-live="polite">
    {#each messages as m,i (i)}
      <article class:user={m.role==='user'}>
        {#if m.role==='assistant'}<div class="sender"><Orbit mini/><strong>업무 채팅</strong></div>{/if}
        {#if !m.evidenceId}<p>{m.content}</p>{/if}
        {#if m.gallery}<EvidencePreview photos={m.gallery.photos} photoError={m.gallery.photoError}/>{/if}
        {#if m.qrPath}<img class="capture-qr" width="224" height="224" src={m.qrPath} alt={m.content}/>{/if}
        {#if m.residents?.length}
          <ul class="residents">
            {#each m.residents as resident (resident.residentId)}
              <li><strong>{resident.name}</strong><span>{statusLabel[resident.status]}{resident.roomName?' · '+resident.roomName:''}</span></li>
            {/each}
          </ul>
        {/if}
        {#each m.items??[] as item (JSON.stringify([item.residentId,item.date,item.meal]))}
          {#if (m.items?.length??0)>1}
            <h3>{item.name} · {meals[item.meal]}{item.date?' · '+item.date:''}</h3>
            {#if !item.date}<p>저장된 제공 기록이 없습니다.</p>{/if}
          {/if}
          {#if item.date && !item.stays.length}<p>해당 날짜에 입소 이력이 없습니다.</p>{/if}
          {#each item.stays as stay (stay.admissionId)}
            {#if item.stays.length>1}<p>입소 건 {stay.admissionId}</p>{/if}
            <MealEvidence {stay} view={m.view}/>
          {/each}
        {/each}
        {#if m.evidenceId}<EvidenceCard residentId={m.evidenceId}/>{/if}
        {#if m.table}<ReportTable table={m.table}/>{/if}
        {#each m.sections??[] as section,n (n)}
          <details open={!m.table && m.sections?.length===1}>
            <summary>{section.title} · {section.table.rows.length}행</summary>
            <ReportTable table={section.table}/>
          </details>
        {/each}
        {#if m.reviewToken}
          <div><Button disabled={busy} onclick={()=>submit('확인하고 저장',undefined,false,{action:'confirm'},m.reviewToken)}>확인하고 저장</Button>
            <Button variant="outline" disabled={busy} onclick={()=>submit('저장 취소',undefined,false,{action:'cancel'},m.reviewToken)}>취소</Button></div>
        {/if}
        {#if m.tools?.length}<small class="tools">사용 도구 · {m.tools.join(' → ')}</small>{/if}
      </article>
    {/each}
    {#if busy}<article class="pending"><div class="sender"><Orbit mini/><strong>업무 채팅</strong></div><p>{draft||progress}</p></article>{/if}
  </div>
  {#if form==='register'}
    {#key continuation}<ResidentRegistration {initialName} {initialBirthDate} {busy} save={(name,birthDate)=>submit('등록',undefined,false,{action:'register',name,birthDate})} cancel={cancelForm}/>{/key}
  {:else if form==='mealDates'}
    {#key continuation}<MealDates {busy} save={answer=>submit(answer)} cancel={cancelForm}/>{/key}
  {:else if form==='fields'||form==='clarify'}
    {#key continuation}<MissingFields {fields} {busy} save={submitFields} cancel={cancelForm}/>{/key}
  {/if}
  {#each choices as p (p.id)}
    <Button class="example" type="button" disabled={busy} onclick={()=>submit(p.name+' 선택',p)}>{p.name} · {p.birthDate} · #{p.id}</Button>
  {/each}
  {#if hasNext}<Button class="example" disabled={busy} onclick={()=>submit('다음 페이지',undefined,true)}>다음 페이지</Button>{/if}
  <div class="dock">
    {#if error}<p role="alert">{error}</p>{#if errorTools.length}<small class="tools">사용 도구 · {errorTools.join(' → ')}</small>{/if}{/if}
    <form onsubmit={(e)=>{e.preventDefault();void submit(input);}}>
      <Input id="meal-question" aria-label="메시지" bind:value={input} maxlength={2000} disabled={busy} placeholder="업무에 대해 물어보세요" autocomplete="off"/>
      <Button class="send" type="submit" aria-label={busy?'조회 중':'메시지 보내기'} disabled={busy||!input.trim()}>{busy?'…':'↑'}</Button>
    </form>
    <small>업무 기록은 시설 서버에서 조회합니다. 질문과 설명을 생성할 증빙 사진은 OpenAI로 전달됩니다.</small>
  </div>
  {#if !messages.length}
    <div class="examples" role="group" aria-label="질문 예시">
      {#each [
        { label: '점심 계획과 기록 비교', prompt: '예시가람 어르신 점심은 계획대로 드셨나요?' },
        { label: '수급자 목록', prompt: '수급자 목록을 보여줘' },
        { label: '수급자 등록', prompt: '수급자 등록' }
      ] as example (example.label)}
        <Button type="button" class="example pill" disabled={busy} onclick={()=>{input=example.prompt;document.getElementById('meal-question')?.focus();}}>{example.label}</Button>
      {/each}
    </div>
  {/if}
</section>
<style>
  .capture-qr{display:block;width:min(224px,100%);height:auto;border-radius:12px}
.workspace.empty{justify-content:center;padding-block:clamp(16px,4vh,48px);gap:16px}
.empty .dock{position:static;margin:0;padding:0;background:none}
.empty .intro{margin:0;min-height:clamp(100px,16vh,160px);justify-content:center}
.empty [role=log]{display:none}
.pending p{color:#d7cbea}

.workspace{min-height:calc(100svh - 85px);display:flex;flex-direction:column;padding:20px 0 0}.title,.sender{display:flex;gap:10px;align-items:center}.title{justify-content:space-between}.title h1{font-size:18px;color:#e7e2f2;margin:0;font-weight:600}
.intro{position:relative;isolation:isolate;overflow:hidden;display:flex;align-items:center;gap:25px;padding:32px clamp(22px,5vw,58px);min-height:190px;margin:20px 0;border-radius:28px;border:1px solid #ffffff2b;background:linear-gradient(115deg,#22203e 5%,#2e1951 75%,#191525)}
.halo{position:absolute;z-index:-1;right:-8%;top:-155%;width:70%;aspect-ratio:1;border-radius:50%;background:radial-gradient(ellipse at 40% 38%,#21195b 33%,#6132c3 65%,#9a5cec 85%,#e4c2ff);box-shadow:inset -5px -6px 12px #cdb9ff,0 6px 40px #9953ee99}
.symbol{flex:none}.intro h2{font-size:clamp(28px,3.2vw,44px);line-height:1.22;letter-spacing:-.06em;margin:0}
.examples{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.examples :global(.pill){width:auto;min-height:34px;height:auto;padding:5px 13px;border-radius:999px;background:#ffffff08;border:1px solid #ffffff30;color:#ded7ee;font-size:14px;font-weight:500;line-height:1.5}
.examples :global(.pill:hover){background:#ffffff12;border-color:#ba9ce094}

:global(.example){display:flex;justify-content:space-between;gap:.6rem;text-align:left;white-space:normal;color:#f4efff;font-size:17px;font-weight:500;line-height:1.5;background:linear-gradient(135deg,#242233,#1d1b2a);border:1px solid #ffffff25;border-radius:16px;padding:14px 18px;height:auto;min-height:60px}
:global(.example span){color:#c7aaff}:global(.example:hover),:global(.reset:hover){background:#343044}
:global(.reset){min-height:44px;border-radius:999px;background:#272332;color:#eee9fc;border:1px solid #ffffff25;padding:0 15px}
article{margin:18px 0;max-width:100%;overflow-wrap:anywhere}.sender{font-size:16px;color:#e2d4fa}.sender+p{margin:8px 0}article p{white-space:pre-line;font-size:20px}.user{width:fit-content;max-width:88%;margin-left:auto;background:linear-gradient(115deg,#3d2c50,#2b2438);border:1px solid #ffffff35;border-radius:22px 22px 6px 22px;padding:12px 18px}.user p{margin:0}
.dock{position:sticky;bottom:0;margin-top:auto;padding:18px 0 max(15px,env(safe-area-inset-bottom));background:linear-gradient(transparent,#0d0d18 18%)}form{display:flex;gap:8px;align-items:center;padding:7px 8px 7px 20px;border-radius:32px;background:#252332;border:1px solid #716780}form:focus-within{border-color:#be96ff}form :global(input){min-width:0;width:100%;font-size:18px;color:white;border:0;outline:none;background:transparent;box-shadow:none;height:44px}form :global(input::placeholder){color:#bcb5cc}
:global(.send){flex:none;width:48px;height:48px;border:1px solid #cbaaff;border-radius:50%;background:linear-gradient(145deg,#d19eff,#9454f7 65%,#713bd3);color:#fff;font-size:27px;line-height:1}:global(.send:disabled){opacity:.65}small{display:block;text-align:center;color:#b6afc5;font-size:13px;margin-top:7px}[role=alert]{color:#ffd2d2}
.residents{list-style:none;padding:0;border:1px solid #ffffff26;border-radius:16px;overflow:hidden}.residents li{display:flex;justify-content:space-between;gap:1rem;padding:12px 16px;background:#211e2d}.residents li+li{border-top:1px solid #ffffff1a}.residents span{color:#d2c9de}.tools{text-align:start;font-size:13px;color:#bcb2cc;margin-top:8px}
@media(max-width:650px){.workspace{min-height:calc(100svh - 69px);padding-top:14px}.intro{min-height:170px;gap:15px}.halo{width:95%;top:-90%;right:-35%}.symbol{transform:scale(.8);margin-left:-8px}.dock{padding-top:12px}}
</style>
