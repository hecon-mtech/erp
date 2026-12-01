<script lang="ts">
  import EvidenceCard from '#lib/pc/EvidenceCard.svelte';
  import TableViewport from '#lib/pc/TableViewport.svelte';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import {workspaceByCode} from '#lib/pc/workspaces.ts';
  import WorkspacePanel from '#lib/pc/WorkspacePanel.svelte';
  import EntryForm from '#lib/pc/EntryForm.svelte';
  import catalog from '#lib/pc/menu.json';
  import {screens} from '#lib/pc/reports.ts';
  import {resolve} from '$app/paths';
  let {data,form}=$props();
  let filter=$state('');
  const sections=$derived(catalog.map(section=>({...section,menus:section.menus.filter(m=>
    [section.name,m.code,m.title].some(text=>text.includes(filter.trim())))})).filter(s=>s.menus.length));
</script>
<svelte:head><title>{data.menu.title} · MTech</title></svelte:head>
<header><a href={resolve('/')}>MTech</a><span>시설 업무</span>{#if data.permissions.dashboard}<a href={resolve('/pc/dashboard')}>입소·면회 현황</a>{/if}<Button variant="outline" href={resolve('/')}>업무 채팅</Button></header>
<div class="layout">
  <nav aria-label="PC 업무 메뉴">
    <h2>업무 메뉴</h2>
    <Input aria-label="메뉴 검색" placeholder="메뉴 이름 또는 번호" bind:value={filter}/>
    {#each sections as section (section.code)}
      <details open={!!filter || section.menus.some(m=>m.code===data.menu.code)}>
        <summary>{section.name}</summary>
        {#each section.menus as menu (menu.code)}
          {#if data.allowed.includes(menu.code)}
            <a aria-current={menu.code===data.menu.code?'page':undefined} href={resolve('/pc/[[menu]]',{menu:menu.code})}>{menu.title}</a>
          {:else}
            <span class="pending">{menu.title} <small>{screens[menu.code]||workspaceByCode.has(menu.code)?'권한 필요':'보류'}</small></span>
          {/if}
        {/each}
      </details>
    {/each}
  </nav>
  <main>
    <p>{data.menu.code} · {catalog.find(s=>s.menus.some(m=>m.code===data.menu.code))?.name}</p>
    <h1>{data.menu.title}</h1>
    {#if data.menu.code==='1-1'}<p><a href={resolve('/pc/1-1/history')}>입퇴소·등급·생활실 이력</a> · <a href={resolve('/pc/1-1/files')}>입소 서류와 설명 증빙</a></p>{/if}
    {#if data.menu.code==='2-1-1'}<p><a href={resolve('/pc/2-1-1/batch')+'?'+new URLSearchParams({date:data.date,meal:data.serving})}>여러 수급자 식사 통합 입력</a></p>{/if}
    {#if data.menu.code==='1-3'}<p><a href={resolve('/pc/1-3/forms')}>시설 승인 양식 등록·개정</a></p>{/if}
    {#if ['1-2','1-3','3-4'].includes(data.menu.code)}<p><a href={resolve('/pc/1-3/edit')}>수급자 평가 작성·조회</a> · <a href={resolve('/pc/1-1/files')}>설명 증빙</a></p>{/if}
    {#if ['2-1','2-1-3','2-9','2-10'].includes(data.menu.code)}<p><a href={resolve('/pc/reviews')}>하루 기록 확인·월간 검토와 출력</a></p>{/if}
    {#if ['10-2','10-3','10-6'].includes(data.menu.code)}<p><a href={resolve('/pc/family-shares')}>보호자 공개 승인·회수</a></p>{/if}
    {#if data.workspace}
      {#if form?.message}<p role="alert">{form.message}</p>{/if}
      <WorkspacePanel workspace={data.workspace} date={data.date} name={data.name} requestId={data.requestId} draft={form?.draft}/>
    {:else if data.screen}
      {#if data.screen!=='forms'}
        <form method="GET">
          <label>기준일<Input type="date" name="date" value={data.date} required/></label>
          {#if data.screen!=='monthly'}<label>수급자 이름<Input name="name" value={data.name} required={data.screen==='meal'} placeholder={data.screen==='meal'?'이름 입력':'전체 수급자'}/></label>{/if}
          {#if data.screen==='meal'}<label>끼니<select name="meal" value={data.serving}><option value="breakfast">아침</option><option value="lunch">점심</option><option value="dinner">저녁</option><option value="snack">간식</option></select></label>{/if}
          <Button type="submit">조회</Button>
        </form>
      {/if}
      {#if ['assessments','pressure'].includes(data.screen)}<p>{data.date.slice(0,4)}년 {Number(data.date.slice(5,7))<=6?'상반기':'하반기'}</p>{/if}
      {#if data.screen==='monthly'}<p>{data.date.slice(0,4)}년 · 등록된 입퇴소 이력 기준</p><Button variant="outline" onclick={()=>window.print()}>통계 출력</Button>{/if}
      {#if form?.message}<p role="alert">{form.message}</p>{/if}
      <EntryForm {data}/>
      {#if data.screen==='outing-entry' && data.permissions.canDepart}
        <h2>출발 등록</h2>
        <form method="POST" action="?/outing">
          <input type="hidden" name="action" value="depart"/><input type="hidden" name="requestId" value={'depart-'+data.requestId}/>
          <label>입소 건<select required name="target"><option value="">선택</option>{#each data.stays as s (s.id)}<option value={s.id}>{s.label}</option>{/each}</select></label>
          <label>구분<select name="kind"><option value="outing">외출</option><option value="overnight">외박</option></select></label>
          <label>출발 일시<Input type="datetime-local" required name="time"/></label><Button type="submit">출발 저장</Button>
        </form>
        {#if data.outside.length}
          <h2>복귀 등록</h2>
          <form method="POST" action="?/outing">
            <input type="hidden" name="action" value="return"/><input type="hidden" name="requestId" value={'return-'+data.requestId}/>
            <label>외출·외박 건<select required name="target"><option value="">선택</option>{#each data.outside as s (s.id)}<option value={s.id}>{s.label}</option>{/each}</select></label>
            <label>복귀 일시<Input type="datetime-local" required name="time"/></label><Button type="submit">복귀 저장</Button>
          </form>
        {/if}
      {/if}
      {#if data.screen==='outings'}<Button variant="outline" onclick={()=>window.print()}>내역 출력</Button>{/if}
      {#if data.screen==='roster' && data.report.rows.length===1}
        {#key data.report.rows[0][0]}<EvidenceCard residentId={Number(data.report.rows[0][0])}/>{/key}
      {/if}
      {#if data.report.columns.length}
        <TableViewport><table><thead><tr>{#each data.report.columns as c (c)}<th>{c}</th>{/each}</tr></thead>
          <tbody>{#each data.report.rows as row,i (i)}<tr>{#each row as v,j (j)}<td>{#if data.report.links?.[i]?.[j]}<a href={data.report.links[i][j]}>{v}</a>{:else}{v}{/if}</td>{/each}</tr>{:else}<tr><td colspan={data.report.columns.length}>조회된 기록이 없습니다.</td></tr>{/each}</tbody>
        </table></TableViewport>
      {:else if data.screen==='meal'}<p>수급자 이름과 날짜를 입력해 식사 계획과 제공 기록을 조회하세요.</p>{/if}
    {:else}<p>외부 연동 및 사업주 협의를 위해 보류한 메뉴입니다.</p>{/if}
  </main>
</div>
<style>
  header{display:flex;align-items:center;gap:1rem;padding:1rem 3vw;background:#211b31;border-bottom:1px solid #51455c}header>a:first-child{font-size:1.45rem;font-weight:750}header span{margin-right:auto}
  .layout{display:grid;grid-template-columns:minmax(16rem,21rem) minmax(0,1fr);max-width:100rem;margin:auto}nav{padding:1.25rem;border-right:1px solid #413848;height:calc(100dvh - 74px);overflow:auto}h2{font-size:1.2rem;margin:.4rem 0 1rem}details{margin:.6rem 0}summary{cursor:pointer;padding:.5rem 0}nav a,.pending{display:block;padding:.55rem .8rem;border-radius:.5rem}a[aria-current=page]{background:#463259;color:white}.pending{color:#b9b0c4}.pending small{font-size:.75rem;color:#a29aaa}main{padding:clamp(1.25rem,3vw,3.5rem)}main>p{color:#c9c0d4}h1{font-size:clamp(1.5rem,3vw,2.3rem);margin:.5rem 0 1.5rem}form{display:flex;align-items:end;flex-wrap:wrap;gap:.8rem;margin:1.25rem 0}label{display:grid;gap:.4rem}select{background:#241f2f;border:1px solid #655b72;border-radius:.4rem;padding:.45rem}table{border-collapse:collapse;width:100%}th,td{padding:.8rem .7rem;text-align:left;border-bottom:1px solid #483f50;white-space:nowrap}th{color:#dcc9f4;background:#252032}
  @media print{header,nav,form,main :global(button){display:none}.layout{display:block}main{color:black;background:white}th,td{color:black}}
  @media(max-width:760px){.layout{display:block}nav{height:auto;max-height:32vh;border-bottom:1px solid #413848}main{padding:1rem}}
</style>
