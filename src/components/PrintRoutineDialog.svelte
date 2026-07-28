<script>
  import { getContext, tick } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';

  export let open = false;
  export let routineId = '';

  const { router } = getContext(APP_CONTEXT);
  let dialog;
  let mode = 'summary';
  let includeTotals = true;
  let startEachBlock = false;

  $: if (open && dialog && !dialog.open) tick().then(() => dialog.showModal());
  $: if (!open && dialog?.open) dialog.close();

  function close() { open = false; }

  function showPreview() {
    const query = new URLSearchParams({
      totals: includeTotals ? '1' : '0',
      pageBreaks: startEachBlock ? '1' : '0'
    });
    close();
    router.navigate(`/routines/${encodeURIComponent(routineId)}/print/${mode}?${query}`);
  }
</script>

<dialog bind:this={dialog} on:close={close} on:cancel={close} aria-labelledby="print-routine-title">
  <form class="stack" on:submit|preventDefault={showPreview}>
    <div class="spread">
      <div><p class="eyebrow">Paper or PDF</p><h2 id="print-routine-title">Export routine</h2></div>
      <button type="button" class="icon ghost" on:click={close} aria-label="Close export options">×</button>
    </div>
    <p class="explanation">Create an ink-friendly preview, then print it or save it as a PDF using your browser.</p>

    <fieldset>
      <legend>Choose a format</legend>
      <label class:active={mode === 'summary'} class="format-option">
        <input type="radio" bind:group={mode} value="summary" />
        <span><strong>Summary outline</strong><small>Notes, exercises, and configured times without coaching cues.</small></span>
      </label>
      <label class:active={mode === 'detailed'} class="format-option">
        <input type="radio" bind:group={mode} value="detailed" />
        <span><strong>Detailed coaching plan</strong><small>Includes exercise types, general cues, and routine-specific extra cues.</small></span>
      </label>
    </fieldset>

    <fieldset>
      <legend>Layout options</legend>
      <label class="check-option"><input type="checkbox" bind:checked={includeTotals} /><span>Include routine and block duration totals</span></label>
      <label class="check-option"><input type="checkbox" bind:checked={startEachBlock} /><span>Start each block on a new page</span></label>
    </fieldset>

    <div class="dialog-actions"><button type="button" class="ghost" on:click={close}>Cancel</button><button class="primary">Open print preview</button></div>
  </form>
</dialog>

<style>
  h2, p { margin-bottom: 0; }
  .explanation { color: var(--muted); line-height: 1.5; }
  fieldset { display: grid; gap: .55rem; margin: 0; border: 0; padding: 0; }
  legend { margin-bottom: .45rem; color: var(--muted); font-size: .82rem; font-weight: 800; }
  .format-option { grid-template-columns: auto minmax(0, 1fr); align-items: start; border: 1px solid var(--line); border-radius: 14px; background: var(--bg); padding: .8rem; cursor: pointer; }
  .format-option.active { border-color: var(--accent); background: var(--selected); }
  .format-option input, .check-option input { width: 21px; min-height: 21px; }
  .format-option span { display: grid; gap: .25rem; color: var(--text); }
  .format-option small { color: var(--muted); font-weight: 500; line-height: 1.4; }
  .check-option { grid-template-columns: auto minmax(0, 1fr); align-items: center; color: var(--text); }
  .dialog-actions { display: flex; justify-content: flex-end; gap: .7rem; border-top: 1px solid var(--line); padding-top: 1rem; }
</style>
