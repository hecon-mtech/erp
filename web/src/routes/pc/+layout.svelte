<script lang="ts">
  import {onMount} from 'svelte';
  import {beforeNavigate,afterNavigate} from '$app/navigation';
  let {children}=$props();
  let dirty=false;
  const message='저장하지 않은 입력이 있습니다. 이 화면을 나갈까요?';
  beforeNavigate(nav=>{if(dirty&&!nav.willUnload&&!window.confirm(message))nav.cancel();});
  afterNavigate(()=>{dirty=false;});
  onMount(()=>{
    const changed=(event:Event)=>{
      const element=event.target;
      if(element instanceof HTMLElement && element.closest('form')?.method==='post')dirty=true;
    };
    const submitted=(event:SubmitEvent)=>{
      if(event.target instanceof HTMLFormElement && event.target.method==='post')dirty=false;
    };
    const leaving=(event:BeforeUnloadEvent)=>{
      if(dirty){event.preventDefault();event.returnValue='';}
    };
    document.addEventListener('input',changed);
    document.addEventListener('submit',submitted);
    window.addEventListener('beforeunload',leaving);
    return ()=>{
      document.removeEventListener('input',changed);
      document.removeEventListener('submit',submitted);
      window.removeEventListener('beforeunload',leaving);
    };
  });
</script>
{@render children()}
