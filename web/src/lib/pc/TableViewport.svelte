<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<div class="table-viewport">
  {@render children()}
</div>

<style>
  .table-viewport { max-width: 100%; overflow-x: auto; }
  @media print { .table-viewport { overflow: visible; } }
</style>
