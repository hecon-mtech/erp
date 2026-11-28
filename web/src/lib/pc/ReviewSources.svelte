<script lang="ts">
  import {workspaceByCode,menuTitles} from './workspaces.ts';
  import {intakeLabels} from './reports.ts';
  import type {reviewDay} from '#lib/server/reviews/service.ts';
  let {source}:{source:ReturnType<typeof reviewDay>['source']}=$props();
  const koTime=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',timeStyle:'short'});
  const mealNames:Record<string,string>={breakfast:'아침',lunch:'점심',dinner:'저녁',snack:'간식'};
  const outcome:Record<string,string>={provided:'제공',not_provided:'미제공',not_applicable:'대상 아님'};
  function serviceName(code:unknown){const key=String(code).replace(/^meal\./,'');return mealNames[key]??String(code);}
</script>
<details><summary>유효 계획과 원기록 보기</summary>
  <h3>당시 계획</h3>
  {#each source.plans as p (Number(p.admissionId))}
    <p>입소 건 {p.admissionId} · {p.plan?'계획 #'+p.plan.id:'유효 계획 없음'}</p>
    {#each p.plan?.items??[] as item (Number(item.id))}
      <p>{item.scheduled_time} · {serviceName(item.service_code)} · {item.planned_diet??''} {item.assistance_level} · {item.frequency}</p>
    {/each}
  {/each}
  <h3>식사 원기록</h3>
  {#each source.meals as m (Number(m.id))}
    <p>#{m.id} · {koTime.format(Number(m.occurredAt)*1000)} · {serviceName(m.serviceCode)} · {outcome[String(m.status)]}
      · {[m.actualDiet,m.actualHelp,intakeLabels[String(m.intake)],m.reason,m.observation,m.actionTaken].filter(Boolean).join(' · ')}</p>
  {:else}<p>식사 원기록이 없습니다.</p>{/each}
  <h3>요양 원기록</h3>
  {#each source.events as event (event.id)}
    <p>#{event.id} · {menuTitles.get(event.menu_code)} · {event.values.performer??event.recorder}</p>
    <dl>{#each workspaceByCode.get(event.menu_code)?.fields??[] as field (field.key)}
      {#if event.values[field.key]!=null}<div><dt>{field.label}</dt><dd>{event.values[field.key]}</dd></div>{/if}
    {/each}</dl>
  {:else}<p>요양 원기록이 없습니다.</p>{/each}
</details>
<style>
 details{padding:.8rem 0}summary{cursor:pointer}h3{font-weight:650;margin:.8rem 0 .3rem}p{margin:.2rem 0}dl{margin:.3rem 0 1rem}dl div{display:flex;gap:.7rem}dt{color:#746b80}dd{margin:0}
</style>
