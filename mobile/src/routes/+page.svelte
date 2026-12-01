<script lang="ts">
  import {onMount} from 'svelte';
  import Orbit from '../lib/Orbit.svelte';
  import PhotoCapture from '../lib/PhotoCapture.svelte';
  import './mobile.css';
  let token=$state('');
  function readGrant(){token=new URLSearchParams(location.hash.slice(1)).get('capture')??'';}
  onMount(readGrant);
</script>
<svelte:window onhashchange={readGrant}/>
<svelte:head><title>MTech · 증빙 촬영</title><meta name="theme-color" content="#100e1d"/></svelte:head>
<header><div class="brand"><Orbit mini/> MTech</div><span>모바일 촬영</span></header>
<main>{#key token}<PhotoCapture {token}/>{/key}</main>
