<script lang="ts">
  import EvidencePreview from './EvidencePreview.svelte';
  import {onMount} from 'svelte';
  type Profile = {
    name:string; birthDate:string;
    stays:{admissionId:number;admittedOn:string;dischargedOn:string|null;days:number}[];
    photos:{id:string;src:string;date?:string;kind?:string;createdAt:number}[];
    qrPath:string|null; photoError?:string;
  };
  let {residentId}:{residentId:number}=$props();
  let profile=$state<Profile|null>(null);
  let message=$state('');
  let showQr=$state(false);
  let showPhotos=$state(false);
  function age(birth:string){
    const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
    return Number(today.slice(0,4))-Number(birth.slice(0,4))-Number(today.slice(5)<birth.slice(5));
  }
  async function refresh(){
    try{
      const response=await fetch('/api/residents/'+residentId+'/evidence');
      if(!response.ok)throw Error('프로필을 불러오지 못했습니다.');
      profile=await response.json();
      message='';
    }catch(e){message=e instanceof Error?e.message:'프로필 조회 실패';}
  }
  onMount(()=>{void refresh();});
</script>

<section class="profile" aria-label="수급자 프로필">
  {#if message}<p role="alert">{message}</p>{/if}
  {#if profile}
    {@const stay=profile.stays[0]}
    <header>
      <span class="avatar" aria-hidden="true">{profile.name.slice(-2)}</span>
      <h2>{profile.name}{profile.birthDate ? ' ('+age(profile.birthDate)+'세)' : ''}</h2>
      <span>{stay ? stay.dischargedOn ? '퇴소' : '입소 중' : '미입소'}</span>
    </header>
    <dl>
      <div><dt>생년월일</dt><dd>{profile.birthDate||'미기재'}</dd></div>
      {#if stay}
        <div><dt>입소일</dt><dd>{stay.admittedOn}</dd></div>
        {#if stay.dischargedOn}<div><dt>퇴소일</dt><dd>{stay.dischargedOn}</dd></div>{/if}
        <div><dt>재원 기간</dt><dd>{stay.days}일</dd></div>
      {/if}
    </dl>
    {#if profile.stays.length>1}
      <details><summary>이전 입소 이력</summary>
        {#each profile.stays.slice(1) as past (past.admissionId)}<p>{past.admittedOn} ~ {past.dischargedOn??'현재'} · {past.days}일</p>{/each}
      </details>
    {/if}
    <details ontoggle={e=>{showPhotos=e.currentTarget.open;if(showPhotos)void refresh();}}>
      <summary>등록 사진</summary>
      {#if showPhotos}<EvidencePreview photos={profile.photos} photoError={profile.photoError}/>{/if}
    </details>
    {#if profile.qrPath}
      <details ontoggle={e=>showQr=e.currentTarget.open}><summary>증빙 촬영 QR</summary>
        {#if showQr}<img width="224" height="224" src={profile.qrPath} alt={profile.name+' 증빙 촬영 QR'}/>{/if}
      </details>
    {/if}
  {:else if !message}<p>프로필을 불러오는 중…</p>{/if}
</section>
<style>
  .profile{width:min(100%,26rem);box-sizing:border-box;margin:1rem 0;padding:1.25rem;border:1px solid #534861;border-radius:1.25rem;background:#211d30;color:#f6f2fc}
  header{display:grid;justify-items:center;gap:.35rem;padding:.4rem 0 1.2rem}
  .avatar{display:grid;place-items:center;width:3.8rem;height:3.8rem;border-radius:50%;background:#4a3966;color:#e9ddff;font-size:1.2rem}
  header h2{font-size:1.35rem;margin:.35rem 0 0}header>span:last-child,dt{color:#c9bed9}
  dl{background:#2b263b;border-radius:.8rem;margin:0;padding:.2rem .9rem}
  dl div{display:flex;justify-content:space-between;gap:1rem;padding:.65rem 0}dl div+div{border-top:1px solid #494153}
  dt,dd{margin:0}details{margin-top:.8rem}summary{cursor:pointer;padding:.35rem 0}
  img{margin-top:.5rem;border-radius:.75rem;max-width:100%;height:auto}
</style>
