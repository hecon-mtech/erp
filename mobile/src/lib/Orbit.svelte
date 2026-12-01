<script lang="ts">
  let {mini=false}:{mini?:boolean}=$props();
</script>
<span class="orbit" class:mini aria-hidden="true">
  {#each Array.from({length:12},(_,i)=>i) as n (n)}<i style:--angle={n*30+'deg'}></i>{/each}
</span>
<style>
.orbit{display:inline-block;position:relative;width:72px;height:72px;color:#f7f1ff;filter:drop-shadow(0 0 18px #cba5ff88)}
i{position:absolute;left:45.5%;top:2%;width:9%;height:32%;background:currentColor;border-radius:85%;transform-origin:50% 150%;transform:rotate(var(--angle))}
.mini{width:29px;height:29px;color:#c7aaff;filter:none}
</style>
