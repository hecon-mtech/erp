<script lang="ts">
  import MealChat from '#lib/chat/MealChat.svelte';
  import Orbit from '#lib/chat/Orbit.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import '#lib/styles/shadcn.css';
  let { data } = $props();
</script>
<svelte:head><title>MTech · 시설 업무</title><meta name="theme-color" content="#0d0c18"/></svelte:head>
<div class="shell" class:auth={!data.email}>
  <header><div class="wordmark"><Orbit mini/> MTech</div>
    {#if data.email}<div class="account"><Button class="quiet" href="/pc/1-1">PC 업무</Button><span>{data.email}</span><form method="POST" action="?/logout"><Button class="quiet" type="submit">로그아웃</Button></form></div>{/if}
  </header>
  {#if data.email}
    <main class="work">{#key data.email}<MealChat />{/key}</main>
  {:else}
    <main class="welcome">
      <div class="visual"><div class="planet"></div><div class="stars"></div><div class="brand"><Orbit/><b>MTech</b></div></div>
      <section><h1>시설 업무 로그인</h1><p>직원 계정으로 식사 계획과 제공 기록을 확인하세요.</p>
        {#if data.testLoginEnabled}
          <form method="POST" action="?/testLogin"><Button class="primary" type="submit">테스트 계정으로 로그인 <span aria-hidden="true">→</span></Button></form>
        {:else}<Button href="/auth/login" class="primary">Google 계정으로 로그인 <span aria-hidden="true">→</span></Button>{/if}
      </section>
    </main>
  {/if}
</div>
<style>
:global(*){box-sizing:border-box}
:global(body){margin:0;background:#090a12;color:#f9f7ff;font: 1.125rem/1.55 Inter,"Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;color-scheme:dark}
:global(button),:global(input){font-family:inherit}
:global(button:not(:disabled)),:global(summary){cursor:pointer}
:global(:focus-visible){outline:3px solid #e5cbff;outline-offset:4px}
.shell{min-height:100svh;background:radial-gradient(ellipse at 85% -18%,#502597 0,transparent 43%),radial-gradient(ellipse at 8% -22%,#25226b 0,transparent 47%),#0d0d18}
header{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;max-width:1380px;margin:auto;padding:20px clamp(18px,5vw,88px);gap:12px;border-bottom:1px solid #ffffff16}
.wordmark,.account{display:flex;align-items:center;gap:10px}.wordmark{font-size:23px;letter-spacing:-1px;font-weight:730}.account{font-size:14px;color:#c5bfd6}
:global(.quiet){background:#ffffff0b;border:1px solid #ffffff32;color:#eee8fc;border-radius:999px;padding:0 16px;min-height:44px}
.work{max-width:950px;margin:0 auto;padding:0 clamp(14px,4vw,44px)}
.auth{display:flex;flex-direction:column}.auth header{width:100%}.welcome{width:min(92vw,1030px);margin:auto;display:grid;grid-template-columns:1.15fr 1fr;align-items:stretch;border:1px solid #ffffff29;border-radius:36px;overflow:hidden;background:linear-gradient(145deg,#201a36,#10101e 70%);box-shadow:0 36px 100px #0006}
.visual{position:relative;min-height:430px;overflow:hidden;display:grid;place-items:center;isolation:isolate;background:#101020}.planet{position:absolute;z-index:-1;width:144%;aspect-ratio:1;top:-60%;left:-25%;border-radius:50%;background:radial-gradient(ellipse at 48% 48%,#20106b 10%,#3420ab 40%,#642ddd 64%,#a760ff 77%,#dfb8ff 87%);box-shadow:inset -12px -4px 15px #bbaaff,inset 5px -8px 30px #697fff,0 10px 60px #7f4ce27a}
.stars{position:absolute;inset:0;background:radial-gradient(circle at 18% 42%,#fff 1px,transparent 2px),radial-gradient(circle at 73% 21%,#d5bdff 2px,transparent 3px),radial-gradient(circle at 85% 61%,#fff 1px,transparent 2px),radial-gradient(circle at 26% 68%,#c8b6fc 1px,transparent 2px)}
.brand{display:grid;justify-items:center;gap:15px;font-size:34px;letter-spacing:-1.8px}.welcome section{padding:clamp(26px,4vw,60px)}h1{font-size:clamp(28px,3vw,40px);letter-spacing:-.065em;margin:0}.welcome p{color:#c9c2d7;margin:12px 0 32px;word-break:keep-all}
:global(.primary){width:100%;display:flex;align-items:center;justify-content:space-between;border:1px solid #bc91ff;border-radius:999px;background:linear-gradient(110deg,#a75dea,#7138e6);color:white;min-height:56px;padding:0 22px;font-weight:700;font-size:18px}
@media(max-width:720px){.welcome{grid-template-columns:1fr;width:min(94vw,480px);margin:6vh auto}.visual{min-height:250px}.planet{top:auto;bottom:6%;width:120%;left:-10%}.welcome section{padding:26px 24px 34px}.account span{display:none}header{padding:12px 18px}}
</style>
