<script lang="ts">
  import {Button} from '#lib/components/ui/button/index.js';
  import {Input} from '#lib/components/ui/input/index.js';
  let {initialName, initialBirthDate, busy, save, cancel}:{
    initialName:string;initialBirthDate:string;busy:boolean;
    save:(name:string,birthDate:string)=>void;cancel:()=>void
  }=$props();
  let name=$derived(initialName),birthDate=$derived(initialBirthDate);
</script>

<form onsubmit={(event)=>{event.preventDefault();if(name.trim()&&birthDate)save(name.trim(),birthDate);}}>
  <h3>수급자 등록</h3>
  <label for="resident-name">이름</label>
  <Input id="resident-name" bind:value={name} required disabled={busy} autocomplete="off"/>
  <label for="resident-birth">생년월일</label>
  <Input id="resident-birth" type="date" bind:value={birthDate} required disabled={busy}/>
  <div><Button type="button" variant="outline" disabled={busy} onclick={cancel}>취소</Button>
    <Button type="submit" disabled={busy||!name.trim()||!birthDate}>등록</Button></div>
</form>
<style>
  form{display:grid;gap:.65rem;max-width:32rem;padding:1.3rem;background:#211e2d;border:1px solid #ffffff30;border-radius:18px}
  h3{margin:0 0 .35rem;font-size:1.15rem}label{color:#ded4ed} form :global(input){min-height:44px;color-scheme:dark;color:#faf7ff;font-size:1rem}
  div{display:flex;justify-content:flex-end;gap:.65rem;margin-top:.5rem}div :global(button){min-height:44px;padding:0 1.3rem}
</style>
