<script lang="ts">
  import TableViewport from '#lib/pc/TableViewport.svelte';
  import CaseCandidates from './domains/CaseCandidates.svelte';
  import OperationsCalendar from './domains/OperationsCalendar.svelte';
  import PatrolScanner from './domains/PatrolScanner.svelte';
  import VisitSchedule from './domains/VisitSchedule.svelte';
  import {resolve} from '$app/paths';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  import {menuTitles,workspaceByCode,correctableMenus} from './workspaces.ts';
  import type {loadWorkspace} from '#lib/server/pc/page.ts';
  import type {WorkspaceValues} from './workspace-types.ts';
  let {workspace:w,date,name,requestId,draft}:{workspace:Awaited<ReturnType<typeof loadWorkspace>>,date:string,name:string,requestId:string,
    draft?:{date:string,subjectId:string,values:WorkspaceValues}}=$props();
  const labels=new Map([...workspaceByCode.values()].flatMap(d=>(d.fields??[]).map(f=>[f.key,f.label] as const)));
  const derivedLabels:Record<string,string>={dailySummary:'원기록 집계',revision:'차수',reviewState:'현재 검토 상태',performerId:'수행 직원 계정',performerName:'수행 직원 이메일'};
  function label(code:string,key:string){
    if(derivedLabels[key])return derivedLabels[key];
    return workspaceByCode.get(code)?.fields?.find(f=>f.key===key)?.label??labels.get(key)??key;
  }
</script>
{#if w.menu.code==='9-1-1'}<a class="import" href={resolve('/pc/imports')}>시설 자료 시험 이전</a>{/if}
{#if w.menu.code==='8-5'}
  <CaseCandidates from={w.from} to={w.to} minimum={w.minimum} result={w.candidates} {requestId} writable={w.writable}/>
{/if}
{#if w.menu.code==='6-4'}
  <OperationsCalendar {date} rows={w.rows} unit={w.unit}/>
  <h2>{date} 운영일지{w.unit?' · '+w.unit:''}</h2>
{:else}
<form method="GET">
  <label>조회 시작일<Input type="date" name="from" value={w.from} required/></label>
  <label>조회 종료일<Input type="date" name="to" value={w.to} required/></label>
  {#if w.menu.subject!=='facility'}<label>대상 검색<Input name="name" value={name}/></label>{/if}
  <Button type="submit">조회</Button><Button type="button" variant="outline" onclick={()=>window.print()}>출력</Button>
</form>
{/if}
{#if w.menu.code==='10-7'}<VisitSchedule from={w.from} rows={w.rows}/>{/if}
{#if w.menu.code==='10-5'}<p><a href={resolve('/facility')}>공개 기관 안내 확인</a></p>{/if}
{#if w.writable && w.menu.code==='10-8'}<PatrolScanner/>{/if}
{#if w.writable}
  <details open><summary>원기록 작성</summary>
    <form method="POST" action="?/record">
      <input type="hidden" name="requestId" value={requestId}/>
      {#if ['1-7','8-9','8-3','6-1'].includes(w.menu.code)}
      <input type="hidden" name="filter.from" value={w.from}/><input type="hidden" name="filter.to" value={w.to}/>
      <input type="hidden" name="filter.name" value={name}/>
      {/if}
      <label>업무 일자<Input type="date" name="date" value={draft?.date??date} required/></label>
      {#if w.menu.subject!=='facility'}
        <label>{w.menu.subject==='staff'?'직원':'수급자'}<select required name="subjectId" value={draft?.subjectId??''}>
          <option value="">대상 선택</option>{#each w.subjects as subject (subject.id)}<option value={subject.id}>{subject.label}</option>{/each}
        </select></label>
      {/if}
      {#each w.menu.fields??[] as f (f.key)}
        <label>{f.label}
          {#if f.type==='choice'}<select name={'field.'+f.key} required={f.required!==false} value={draft?.values[f.key]??''}>
            <option value="">선택</option>{#each f.options??[] as v (v)}<option value={v}>{v}</option>{/each}</select>
          {:else}<Input name={'field.'+f.key} type={f.type} step={f.type==='number'?'any':undefined} required={f.required!==false} value={draft?.values[f.key]??(w.menu.code==='6-4'&&f.key==='unit'?w.unit:'')}/>{/if}
        </label>
      {/each}
      <Button type="submit">{w.menu.code==='6-4'?((draft?.date??date)+' 일지 저장'):'저장'}</Button>
    </form>
  </details>
{/if}
{#if w.menu.sources?.length}
  <div class="sources">원기록 {#each w.menu.sources as code (code)}<a href={resolve('/pc/[[menu]]',{menu:code})}>{menuTitles.get(code)}</a>{/each}</div>
{/if}
{#if w.coverage}
  <section><h2>조회 기간의 항목별 현황</h2>
    <TableViewport><table><thead><tr><th>대상</th><th>확인 항목</th><th>최근 상태</th><th>일자</th><th>작성자</th><th>원기록 번호</th></tr></thead>
      <tbody>{#each w.coverage as c (c.subjectId+'-'+c.category)}<tr><td>{c.subjectName}</td><td>{c.category}</td><td>{c.status}</td><td>{c.date??'—'}</td><td>{c.recorder??'—'}</td><td>{c.recordId??'—'}</td></tr>{:else}<tr><td colspan="6">조회 조건에 해당하는 등록 대상이 없습니다.</td></tr>{/each}</tbody>
    </table></TableViewport>
  </section>
  <h2>원기록</h2>
{/if}
<TableViewport><table>
  <thead><tr><th>일자</th><th>대상</th><th>업무 내역</th><th>작성자</th><th>기록 번호</th></tr></thead>
  <tbody>{#each w.rows.filter(r=>w.menu.code!=='6-4' || r.date===date) as row,i (row.code+'-'+row.id+'-'+i)}
    <tr><td>{row.date}</td><td>{row.subjectName}</td><td><dl>{#each Object.entries(row.values) as [key,value] (key)}
      <div><dt>{label(row.code,key)}</dt><dd>{value}</dd></div>{/each}</dl></td><td>{row.recorder||'—'}</td><td>{#if correctableMenus.has(row.code)}<a href={resolve('/pc/corrections')+'?'+new URLSearchParams({menu:row.code,id:String(row.id)})}>{row.code} · {row.id} 이력</a>{:else}{row.code} · {row.id}{/if}</td></tr>
  {:else}<tr><td colspan="5">해당 기간에 기록이 없습니다.</td></tr>{/each}</tbody>
</table></TableViewport>
<style>
  form,.sources{display:flex;flex-wrap:wrap;align-items:end;gap:.8rem;margin:1rem 0}
  label{display:grid;gap:.35rem}select{background:#241f2f;color:inherit;border:1px solid #655b72;border-radius:.4rem;padding:.45rem}
  details{padding:1rem;border:1px solid #51455c;border-radius:.6rem}summary{cursor:pointer;font-weight:650}
  .sources a,.import{text-decoration:underline}table{width:100%;border-collapse:collapse}td,th{padding:.7rem;border-bottom:1px solid #51455c;text-align:left;vertical-align:top}dl,dd{margin:0}dl div{display:flex;gap:.7rem}dt{font-weight:600}
  @media print{form,details,.sources{display:none}}
</style>
