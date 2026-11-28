<script lang="ts">
  import {Button} from '#lib/components/ui/button/index.js';
  import {comparisonRows,headings,type Stay} from './meal-result.ts';
  import type {EChartsType} from 'echarts/core';
  let {stay,view='compare'}:{stay:Stay;view?:string}=$props();

  let mode=$state<'표'|'그래프'>('표');
  const rows=$derived(comparisonRows(stay,view));
  function draw(chart:EChartsType, host:HTMLElement){
    const width=host.clientWidth;
    if(mode==='그래프'){
      const groups=['provided','not_provided','not_applicable'];
      chart.resize({width});
      chart.setOption({animation:false,textStyle:{color:'#e6def4'},grid:{left:68,right:34,top:12,bottom:32},
        xAxis:{type:'value',minInterval:1,name:'건',nameGap:6},yAxis:{type:'category',inverse:true,data:['제공','미제공','대상 아님']},
        series:[{type:'bar',barMaxWidth:18,label:{show:true,position:'right'},data:groups.map(status=>stay.records.filter(r=>r.status===status).length),itemStyle:{color:'#a880ff'}}]},true);
      return;
    }
    const context=document.createElement('canvas').getContext('2d');
    if(!context)return;
    const widths=headings.map((heading,column)=>{
      context.font='bold 15px system-ui';
      const header=context.measureText(heading).width;
      context.font='16px system-ui';
      return Math.ceil(Math.max(header,...rows.map(row=>context.measureText(row[column]).width)))+18;
    });
    const total=widths.reduce((sum,value)=>sum+value,0);
    const extra=Math.max(0,width-total)/widths.length;
    chart.resize({width:Math.max(width,total)});
    let x=0;
    const graphic=widths.flatMap((cellWidth,c)=>{
      const left=x;x+=cellWidth+extra;
      return [headings,...rows].map((r,i)=>({type:'text',left:left+6,top:i*38+10,silent:true,
        style:{text:r[c],fill:i?'#f3ecff':'#cbb7f1',font:(i?'16px':'bold 15px')+' system-ui'}}));
    });
    chart.setOption({animation:false,graphic},true);
  }
  function mountChart(host:HTMLElement){
    let chart:EChartsType|undefined;
    let active=true;
    const redraw=()=>{if(chart){chart.resize();draw(chart,host);}};
    const observer=new ResizeObserver(redraw);
    $effect(()=>{mode;rows;redraw();});
    void import('./echarts.ts').then(({init})=>{
      if(!active)return;
      chart=init(host);observer.observe(host);redraw();
    });
    return ()=>{active=false;observer.disconnect();chart?.dispose();};
  }

</script>
<div class="result-panel"><div class="switch" aria-label="조회 결과 표시 방식">
  {#each (view==='plan'?['표']:['표','그래프']) as label (label)}
    <Button type="button" variant={mode===label?'default':'outline'} aria-pressed={mode===label} onclick={()=>mode=label==='표'?'표':'그래프'}>{label}</Button>
  {/each}
</div>
{#if mode==='그래프'}<p>실제 제공 상태별 기록 수</p>{/if}
<div class="scroll"><div class="chart" {@attach mountChart} aria-hidden="true" style:height={(mode==='표'?(rows.length+1)*38:165)+'px'}></div></div>
{#if view!=='actual' && !stay.plans.length}<p>해당 끼니의 계획 항목이 없습니다.</p>{/if}
{#if view!=='plan' && !stay.records.length}<p>저장된 실제 기록이 없습니다.</p>{/if}
<div class="sr-only"><table aria-label="식사 계획과 실제 기록 비교"><thead><tr>{#each headings as h (h)}<th>{h}</th>{/each}</tr></thead>
<tbody>{#each rows as row,i (i)}<tr>{#each row as v,j (j)}<td>{v}</td>{/each}</tr>{/each}</tbody></table></div></div>
<style>
.result-panel{background:#1d1b29;border:1px solid #ffffff25;border-radius:22px;padding:16px}.switch :global(button){border-radius:20px;color:#eee8fc;background:#302b3d;border:1px solid #ffffff25;min-height:44px;padding:0 18px}.switch :global(button[aria-pressed="true"]){background:#decbff;color:#231432}.switch{display:flex;gap:.5rem;margin:.75rem 0}.scroll{overflow:auto}.chart{min-width:400px}table{border-collapse:collapse}td,th{padding:.4rem;text-align:left}
</style>
