<script lang="ts">
  import '#lib/styles/shadcn.css';
  import {page} from '$app/state';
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
<div class:pc-workspace={page.route.id !== '/pc/reviews/form16'}>
  {@render children()}
</div>

<style>
  @media screen {
    :global(body:has(.pc-workspace)) {
      margin: 0;
      background: #11111d;
      color: #f4efff;
      color-scheme: dark;
      font: 1rem/1.55 system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
    }
    .pc-workspace {
      --color-primary: #7045b6;
      --color-primary-foreground: #fff;
      --color-background: #241f30;
      --color-foreground: #f4efff;
      --color-border: #5c506b;
      --color-input: #736681;
      --color-muted: #332a41;
      --color-secondary: #332a41;
      --color-secondary-foreground: #f4efff;
      --color-ring: #c7a6ff;
      display: flow-root;
      min-height: 100dvh;
    }
    .pc-workspace :global(*) { box-sizing: border-box; }
    .pc-workspace :global(:where(a:not([data-slot="button"]))) { color: #d8baff; text-underline-offset: .2em; }
    .pc-workspace :global(:where(nav a, header a)) { text-decoration: none; }
    .pc-workspace :global(:where(nav a:hover, header a:hover)) { text-decoration: underline; }
    .pc-workspace :global(:where(input, select, textarea, button)) { font-family: inherit; }
    .pc-workspace :global(:where(input, select, textarea)) { color: #f4efff; }
    .pc-workspace :global([data-slot="input"]) { background: #201c2b; min-height: 2.5rem; }
    .pc-workspace :global([data-slot="input"]::placeholder) { color: #b8adca; }
    .pc-workspace :global(:focus-visible) { outline: 2px solid var(--color-ring); outline-offset: 2px; }
  }
</style>
