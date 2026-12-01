<script module lang="ts">
  export type EvidencePhoto={id:string;src:string;date?:string;kind?:string;createdAt:number};
</script>
<script lang="ts">
  import {Button} from '#lib/components/ui/button/index.js';
  let {photos,photoError=''}:{photos:EvidencePhoto[];photoError?:string}=$props();
  let index=$state(0);
  let photo=$derived(photos[Math.min(index,photos.length-1)]);
  const kinds:Record<string,string>={document:'서류',condition:'상태 사진',other:'기타'};
  let source=$state(''),caption=$state(''),failed=$state(false),captionError=$state(false),attempt=$state(0);
  $effect(()=>{
    void attempt;
    const path=photo?.src;
    source='';caption='';failed=false;captionError=false;
    if(!path)return;
    const request=new AbortController();
    let objectUrl='';
    async function load(){
      try{
        const response=await fetch(path,{signal:request.signal});
        if(!response.ok)throw Error();
        const blob=await response.blob();
        if(request.signal.aborted)return;
        objectUrl=URL.createObjectURL(blob);
        source=objectUrl;
        try{
          const summary=await fetch(path+'/description',{method:'POST',signal:request.signal});
          if(!summary.ok)throw Error();
          const {description}=await summary.json();
          if(!request.signal.aborted)caption=description;
        }catch{if(!request.signal.aborted)captionError=true;}
      }catch{if(!request.signal.aborted)failed=true;}
    }
    void load();
    return ()=>{request.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  });
</script>
{#if photoError}<p role="alert">{photoError}</p>{/if}
{#if photo}
  <figure aria-label="증빙 미리보기">
    <div class="image">
      {#if failed}<p role="alert">사진을 불러오지 못했습니다.</p>
      {:else if source}<img src={source} alt={caption||'등록한 증빙 사진'} onerror={()=>failed=true}/>
      {:else}<p role="status">사진을 불러오는 중…</p>{/if}
    </div>
    <figcaption>
      <div><strong>{kinds[photo.kind??'']??'증빙 사진'}</strong> · {photo.date?'촬영일 '+photo.date:'등록일 '+new Date(photo.createdAt*1000).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})}</div>
      {#if caption}<p class="description">{caption}</p>
      {:else if captionError}<small>사진 설명을 불러오지 못했습니다.</small><Button variant="ghost" onclick={()=>attempt++}>설명 다시 보기</Button>
      {:else if !failed}<small role="status">사진 내용을 확인하고 있습니다…</small>{/if}
      <footer>
        <a href={photo.src} target="_blank" rel="noreferrer">원본 열기 ↗</a>
        {#if photos.length>1}
          <nav aria-label="증빙 사진 탐색">
            <Button variant="ghost" disabled={index===0} onclick={()=>index--}>이전</Button>
            <span aria-live="polite">{index+1} / {photos.length}</span>
            <Button variant="ghost" disabled={index>=photos.length-1} onclick={()=>index++}>다음</Button>
          </nav>
        {/if}
      </footer>
    </figcaption>
  </figure>
{:else if !photoError}<p>등록된 증빙이 없습니다.</p>{/if}
<style>
  figure{max-width:29rem;overflow:hidden;margin:.6rem 0;border:1px solid #50465e;background:#211e2e;color:#f3edf9;border-radius:1rem}
  .image{display:grid;place-items:center;min-height:9rem;background:#15131e}
  img{max-width:100%;max-height:18rem;object-fit:contain}
  figcaption{padding:.85rem 1rem}small{display:block;margin-top:.35rem;color:#cec4d7}p{overflow-wrap:anywhere}
  footer,nav{display:flex;align-items:center;gap:.4rem;flex-wrap:wrap}footer{margin-top:.75rem;justify-content:space-between}
  a{color:#ddc5ff}
</style>
