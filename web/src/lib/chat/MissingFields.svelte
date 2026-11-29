<script lang="ts">
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { facilityDate, type ChatField } from './field-types.ts';

  let { fields, busy, save, cancel }: {
    fields: ChatField[]; busy: boolean;
    save: (values: Record<string,string>) => void; cancel: () => void;
  } = $props();

  function setToday(form: HTMLFormElement | null, key: string) {
    const control = form?.elements.namedItem(key);
    if (control instanceof HTMLInputElement) {
      control.value = facilityDate();
      control.focus();
    }
  }
  function submit(event: SubmitEvent) {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const values = Object.fromEntries(fields.map(f => {
      const value = String(data.get(f.key) ?? '');
      return [f.key, f.type === 'datetime' ? value+'T'+data.get(f.key+'.time')+':00+09:00' : value];
    }));
    save(values);
  }
</script>
<form onsubmit={submit} aria-label="업무 필수 항목">
  {#each fields as f (f.key)}
    <div>
      {#if f.type==='date'||f.type==='datetime'}
        <label>{f.label}{f.optional?' (해당 시)':''}{f.type==='datetime'?' · 날짜':''}<Input type="date" name={f.key} value={f.initial?.slice(0,10)} required={!f.optional} disabled={busy}/></label>
        <Button type="button" variant="outline" disabled={busy} onclick={e=>setToday(e.currentTarget.closest('form'),f.key)}>오늘</Button>
        {#if f.type==='datetime'}<label>시각 (한국 시간)<Input type="time" name={f.key+'.time'} required={!f.optional} disabled={busy}/></label>{/if}
      {:else if f.type==='choice'||f.type==='boolean'}
        <label>{f.label}{f.optional?' (해당 시)':''}<select name={f.key} value={f.initial??''} required={!f.optional} disabled={busy}><option value="">선택</option>
          {#each f.options??['true','false'] as v (v)}<option value={v}>{f.type==='boolean'?(v==='true'?'예':'아니요'):v}</option>{/each}
        </select></label>
      {:else if f.type==='array'||f.type==='object'}
        <label>{f.label}{f.optional?' (해당 시)':''} (JSON)<textarea value={f.initial} name={f.key} required={!f.optional} disabled={busy}></textarea></label>
      {:else}
        <label>{f.label}{f.optional?' (해당 시)':''}<Input name={f.key} type={f.type==='integer'?'number':f.type} value={f.initial} step={f.type==='number'?'any':undefined} required={!f.optional} disabled={busy}/></label>
      {/if}
    </div>
  {/each}
  <div><Button type="submit" disabled={busy}>입력 완료</Button><Button type="button" variant="outline" disabled={busy} onclick={cancel}>취소</Button></div>
</form>
<style>
  form{display:grid;gap:1rem;padding:1rem;background:#211e2d;border:1px solid #665971;border-radius:1rem;color-scheme:dark}
  div{display:flex;gap:.6rem;align-items:end;flex-wrap:wrap}label{display:grid;gap:.3rem;max-width:100%}
  select,textarea,form :global(input){font:inherit;color:#faf7ff;background:#272232;border:1px solid #82738e;border-radius:.5rem;padding:.45rem;min-height:44px;box-sizing:border-box}
  form :global(button){min-height:44px}form :global(button[type=button]){color:#f8efff;background:#342c40}
</style>
