<script lang="ts">
  import '#lib/styles/shadcn.css';
  import {Button} from '#lib/components/ui/button/index.js';
  let {data}=$props();
</script>
<svelte:head><title>{data.page.name} · 기관 안내</title><meta name="referrer" content="no-referrer"/></svelte:head>
<main>
  <h1>{data.page.name}</h1>
  {#if data.page.address}<p>주소 · {data.page.address}</p>{/if}
  {#if data.page.phone}<p>대표 전화 · {data.page.phone}</p>{/if}
  <Button href={data.page.href} rel="noreferrer noopener">{data.page.title}</Button>
  <small>{data.page.domain}</small>
</main>
<style>main{max-width:44rem;margin:auto;padding:3rem 1.5rem;font-family:system-ui,sans-serif}h1{font-size:2rem;font-weight:650;margin-bottom:1.5rem}p{margin:.75rem 0}small{display:block;margin-top:.4rem}</style>
