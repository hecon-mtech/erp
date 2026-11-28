<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<main>
  {@render children()}
</main>

<style>
  main {
    max-width: 72rem;
    margin: 1.5rem auto;
    padding: 0 clamp(1rem, 3vw, 2rem);
  }
  main :global(h1) { font-size: clamp(1.5rem, 3vw, 2rem); }
  main :global(h2) { font-size: 1.25rem; }
  main :global(:is(h1, h2, h3)) { margin: 1rem 0; font-weight: 700; }
  main :global(form) { flex-wrap: wrap; }
  main :global(label) { min-width: 0; max-width: 100%; }
  @media print { main { margin: 0; padding: 0; } }
</style>
