<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { Button } from './components/ui/button/index.js';

  type Photo = { url:string; file:File; key:string; saved:boolean };
  let {token}:{token:string}=$props();
  let kind=$state('document');
  let date=$state(new Date(Date.now()+9*3600000).toISOString().slice(0,10));
  let residentId=$state(0);
  onMount(async ()=>{
    if(!token)return;
    try{
      const r=await fetch('/api/capture',{headers:{authorization:'Bearer '+token}});
      if(!r.ok)throw Error('QR을 사용할 수 없습니다. PC에서 다시 발급해 주세요.');
      residentId=(await r.json()).residentId;
    }catch(e){error=e instanceof Error?e.message:'시설 연결 실패';}
  });
  async function upload(){
    busy=true;error='';
    try{
      for(const photo of photos){
        if(photo.saved)continue;
        const r=await fetch('/api/capture',{method:'POST',headers:{authorization:'Bearer '+token,'idempotency-key':photo.key,'x-photo-kind':kind,'x-capture-date':date},body:photo.file});
        if(!r.ok){const result=await r.json().catch(()=>null);throw Error(result?.message??'사진을 등록하지 못했습니다.');}
        photo.saved=true;
      }
      complete=true;
    }catch(e){error=e instanceof Error?e.message:'연결을 확인한 뒤 다시 등록하세요.';}
    finally{busy=false;}
  }
  let camera: HTMLInputElement;
  let album: HTMLInputElement;
  let photos = $state<Photo[]>([]);
  let current = $state(0);
  let replacing = false;
  let complete = $state(false);
  let busy = $state(false);
  let error = $state('');

  function openCamera(replace = false) {
    replacing = replace;
    camera.click();
  }
  async function select(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    error = '';
    busy = true;
    for (const file of files) {
      if(file.size>8*1024*1024 || !['image/jpeg','image/png'].includes(file.type)){
        error='8MB 이하 JPEG 또는 PNG 사진을 선택해 주세요.';continue;
      }
      const key=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
      } catch {
        URL.revokeObjectURL(url);
        error = '이 사진을 열 수 없습니다. JPEG 또는 PNG 사진을 선택해 주세요.';
        continue;
      }
      if (replacing && photos[current]) {
        URL.revokeObjectURL(photos[current].url);
        photos[current] = { url,file,key,saved:false };
      } else {
        photos.push({ url,file,key,saved:false });
        current = photos.length - 1;
      }
      replacing = false;
    }
    busy = false;
  }
  function remove() {
    URL.revokeObjectURL(photos[current].url);
    photos.splice(current, 1);
    current = Math.max(0, Math.min(current, photos.length - 1));
  }
  onDestroy(() => photos.forEach(photo => URL.revokeObjectURL(photo.url)));
</script>

<input hidden bind:this={camera} type="file" accept="image/*" capture="environment" onchange={() => select(camera)} />
<input hidden bind:this={album} type="file" accept="image/*" multiple onchange={() => select(album)} />

<section class="capture" aria-label="입소 서류 촬영">
  {#if residentId}<p>수급자 번호 {residentId} · 증빙 자료</p>{/if}
  <div class="section-heading"><h1>{complete ? '등록 완료' : photos.length ? '사진 검토' : '서류 촬영'}</h1><span>{photos.length}장</span></div>
  {#if photos.length}
    <div class="preview"><img src={photos[current].url} alt={'선택한 사진 ' + (current + 1)} /></div>
    <div class="thumbs" aria-label="촬영한 사진">
      {#each photos as photo, index (photo.url)}
        <button class:chosen={current === index} aria-pressed={current === index} aria-label={'사진 ' + (index + 1)} onclick={() => current = index}><img src={photo.url} alt="" /></button>
      {/each}
    </div>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if complete}
    <p role="status">사진 {photos.length}장을 수급자 {residentId}번의 증빙으로 등록했습니다.</p>
    <Button class="secondary" onclick={() => {for(const photo of photos)URL.revokeObjectURL(photo.url);photos=[];current=0;complete=false;}}>새 사진 촬영</Button>
  {:else}
    {#if photos.length}
      <label>사진 종류 <select bind:value={kind} disabled={busy || photos.some(p=>p.saved)}><option value="document">서류</option><option value="condition">상태 사진</option><option value="other">기타</option></select></label>
      <label>촬영일 <input type="date" bind:value={date} disabled={busy || photos.some(p=>p.saved)} /></label>
      <div class="tools"><Button disabled={busy || photos[current].saved} onclick={() => openCamera(true)}>다시 찍기</Button><Button disabled={busy || photos[current].saved} onclick={remove}>선택 사진 삭제</Button></div>
      <Button class="primary" disabled={busy || !residentId} onclick={upload}>{busy ? '등록 중…' : '사진 '+photos.filter(p=>!p.saved).length+'장 등록'}</Button>
      <Button class="secondary" disabled={busy} onclick={() => openCamera()}>한 장 더 촬영</Button>
    {:else}
      <Button class="shutter" disabled={busy} onclick={() => openCamera()}>
        <svg aria-hidden="true" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
          <path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3.5"/>
        </svg>
        사진 촬영
      </Button>
    {/if}
    <Button class="album" disabled={busy} onclick={() => { replacing = false; album.click(); }}>앨범에서 선택</Button>
  {/if}
  <p class="notice">{residentId ? '등록한 사진은 PC 수급자 화면에서 확인할 수 있습니다.' : '사진을 등록하려면 PC 수급자 화면의 QR을 스캔하세요.'}</p>
</section>
