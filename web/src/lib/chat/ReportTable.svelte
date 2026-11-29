<script lang="ts">
  import type { ReportTable } from './report-types.ts';
  let { table }: {table:ReportTable}=$props();
</script>

<div class="records"><table>
  <thead><tr>{#each table.columns as col,i (i)}<th scope="col">{col}</th>{/each}</tr></thead>
  <tbody>{#each table.rows as row,n (n)}<tr>{#each row as value,j (j)}<td>{value}</td>{/each}</tr>
    {:else}<tr><td colspan={table.columns.length}>해당 내역이 없습니다.</td></tr>{/each}</tbody>
</table></div>
<style>
  .records{overflow:auto}table{width:100%;border-collapse:collapse;font-size:1rem}
  th,td{padding:.6rem;text-align:left;vertical-align:top;border-bottom:1px solid #51455c;white-space:pre-line}
</style>
