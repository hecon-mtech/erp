<script lang="ts">
  import {onDestroy,tick} from 'svelte';
  import {resolve} from '$app/paths';
  import {invalidateAll} from '$app/navigation';
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';

  let tag=$state(''),note=$state(''),message=$state(''),busy=$state(false),camera=$state(false);
  let video=$state<HTMLVideoElement|null>(null),field=$state<HTMLInputElement|null>(null);
  let stream:MediaStream|null=null, cameraRun=0;
  let pending:{key:string;id:string}|null=null;
  function stop(){
    cameraRun++;
    stream?.getTracks().forEach(t=>t.stop());
    stream=null;camera=false;
  }
  onDestroy(stop);
  async function save(){
    if(!tag.trim() || busy)return;
    busy=true;message='';
    try{
      const localDate=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
      const values={action:'순회 스캔',tag:tag.trim(),...(note.trim()?{result:note.trim()}:{})};
      const key=JSON.stringify([localDate,values]);
      if(pending?.key!==key)pending={key,id:crypto.randomUUID()};
      const response=await fetch(resolve('/api/pc-workspaces/[menu]/records',{menu:'10-8'}),{
        method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({date:localDate,values,requestId:pending.id})});
      const result=await response.json();
      if(!response.ok){message=result.error?.message??'기록을 확인해 주세요.';return;}
      pending=null;message=result.values.place+' · '+result.values['스캔 시각']+' 순회 저장 (#'+result.id+')';
      tag='';note='';await invalidateAll();
    }catch{message='저장 결과를 확인할 수 없습니다. 같은 스캔 값으로 다시 확인해 주세요.';}
    finally{busy=false;field?.focus();}
  }
  async function start(){
    if(camera || busy)return;
    stop();
    const run=cameraRun;message='';camera=true;
    try{
      if(!navigator.mediaDevices?.getUserMedia){
        stop();message='카메라 권한을 사용할 수 없는 접속입니다. USB 스캐너 입력을 사용해 주세요.';return;
      }
      const {default:decode}=await import('jsqr');
      if(run!==cameraRun)return;
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if(run!==cameraRun){media.getTracks().forEach(t=>t.stop());return;}
      stream=media;await tick();
      if(run!==cameraRun || !video)return;
      const preview=video;
      preview.srcObject=media;await preview.play();
      const canvas=document.createElement('canvas');
      const scale=Math.min(1,960/Math.max(preview.videoWidth,preview.videoHeight));
      canvas.width=Math.max(1,Math.round(preview.videoWidth*scale));
      canvas.height=Math.max(1,Math.round(preview.videoHeight*scale));
      const context=canvas.getContext('2d',{willReadFrequently:true});
      if(!context)throw Error('camera_frame');
      while(run===cameraRun){
        context.drawImage(preview,0,0,canvas.width,canvas.height);
        const frame=context.getImageData(0,0,canvas.width,canvas.height);
        const code=decode(frame.data,frame.width,frame.height);
        if(code){tag=code.data;stop();await save();break;}
        await new Promise(resolve=>setTimeout(resolve,200));
      }
    }catch{if(run===cameraRun){stop();message='카메라를 시작하지 못했습니다. 권한을 확인하거나 USB 스캐너를 사용해 주세요.';}}
  }
</script>
<section><h2>순회 태그 스캔</h2>
  <form onsubmit={event=>{event.preventDefault();void save();}}>
    <label>관찰 사항<Input bind:value={note}/></label>
    <label>USB 스캐너 입력<Input bind:ref={field} bind:value={tag} id="patrol-scan" required autocomplete="off" placeholder="태그를 읽고 Enter"/></label>
    <Button type="submit" disabled={busy}>스캔 저장</Button>
    <Button type="button" variant="outline" disabled={busy} onclick={camera?stop:start}>{camera?'카메라 중지':'카메라로 QR 스캔'}</Button>
  </form>
  {#if camera}<video {@attach (node)=>{video=node;return ()=>{video=null;};}} muted playsinline></video>{/if}
  <p role="status">{message}</p>
</section>
<style>section{margin:1rem 0}h2{font-size:1.2rem;font-weight:650}form{display:flex;flex-wrap:wrap;gap:.8rem;align-items:end}label{display:grid;gap:.4rem}video{max-width:20rem;margin:.6rem 0}p{margin:.45rem 0}@media print{section{display:none}}</style>
