<script>
  import { getContext, tick } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import { downloadBackupFile, importExerciseRecords, importExercises, parseBackup, readBackup, restoreBackup } from '../services/backup-service.js';
  import { parseExerciseSpreadsheet } from '../domain/spreadsheet-import.js';
  import { formatTypeLabel } from '../domain/types.js';

  export let open = false;
  export let mode = 'import';
  const { repositories, stores, router } = getContext(APP_CONTEXT);
  const sessionStore = stores.session;
  let dialog;
  let backup = null;
  let fileName = '';
  let error = '';
  let busy = false;
  let importMode = 'restore';
  let conflictStrategy = 'skip';
  let importSource = 'backup';
  let spreadsheetText = '';
  let spreadsheetPreview = null;

  $: if (open && dialog && !dialog.open) {
    reset();
    tick().then(async () => {
      dialog.showModal();
      if (mode === 'export') {
        try { backup = await readBackup(repositories.database); }
        catch (caught) { error = caught.message; }
      }
    });
  }
  $: if (!open && dialog?.open) dialog.close();

  function reset() {
    backup = null;
    fileName = '';
    error = '';
    busy = false;
    importMode = 'restore';
    conflictStrategy = 'skip';
    importSource = 'backup';
    spreadsheetText = '';
    spreadsheetPreview = null;
  }
  function close() { open = false; }

  function selectSource(source) {
    importSource = source;
    error = '';
  }

  async function chooseFile(event) {
    error = ''; backup = null;
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    fileName = file.name;
    try { backup = parseBackup(await file.text()); }
    catch (caught) { error = caught.errors?.import ?? caught.message; }
  }

  async function reviewSpreadsheet() {
    error = '';
    spreadsheetPreview = null;
    try {
      const parsed = parseExerciseSpreadsheet(spreadsheetText);
      const local = await repositories.exercises.list();
      const localNames = new Set(local.map((exercise) => exercise.normalizedName));
      const rows = parsed.rows.map((row) => ({ ...row, conflict: row.errors.length === 0 && localNames.has(row.exercise.normalizedName) }));
      spreadsheetPreview = { ...parsed, rows, conflictCount: rows.filter((row) => row.conflict).length };
    } catch (caught) {
      error = caught.errors?.import ?? caught.message;
    }
  }

  async function runImport() {
    if (importSource === 'spreadsheet') {
      if (!spreadsheetPreview || spreadsheetPreview.invalidCount) return;
      busy = true;
      error = '';
      try {
        const result = await importExerciseRecords(repositories.database, spreadsheetPreview.exercises, conflictStrategy);
        stores.notify(`Imported ${result.added} new and ${result.overwritten} updated exercises; ${result.skipped} skipped.`);
        close();
        router.navigate('/exercises');
        location.reload();
      } catch (caught) {
        error = caught.errors?.import ?? caught.message;
      } finally {
        busy = false;
      }
      return;
    }

    if (!backup) return;
    busy = true; error = '';
    try {
      if (importMode === 'restore') {
        if (!confirm('Replace all local exercises, routines, schedule entries, and run history with this backup? Settings and the active session are not imported.')) return;
        const counts = await restoreBackup(repositories.database, backup, $sessionStore.value);
        stores.notify(`Restored ${counts.routines} routines and ${counts.exercises} exercises.`);
      } else {
        const result = await importExercises(repositories.database, backup, conflictStrategy);
        stores.notify(`Imported ${result.added} new and ${result.overwritten} updated exercises; ${result.skipped} skipped.`);
      }
      close(); router.navigate(importMode === 'restore' ? '/routines' : '/exercises');
      location.reload();
    } catch (caught) { error = caught.errors?.import ?? caught.message; }
    finally { busy = false; }
  }
</script>

<dialog bind:this={dialog} on:close={close} on:cancel={close} aria-labelledby="data-dialog-title">
  <div class="stack">
    <header class="spread"><div><p class="eyebrow">Local data</p><h2 id="data-dialog-title">{mode === 'export' ? 'Export backup' : 'Import data'}</h2></div><button class="icon ghost" on:click={close} aria-label="Close">×</button></header>

    {#if mode === 'export'}
      <p class="explanation">Download a JSON backup containing exercises, routines, schedule entries, run history, blocks, exercise placements, and notes. Device settings and active sessions are excluded.</p>
      {#if backup}<div class="counts"><span><strong>{backup.exercises.length}</strong> exercises</span><span><strong>{backup.routines.length}</strong> routines</span><span><strong>{backup.scheduleEntries.length}</strong> scheduled</span><span><strong>{backup.routineRuns.length}</strong> completed runs</span><span><strong>{backup.blocks.length}</strong> blocks</span><span><strong>{backup.occurrences.length}</strong> block items</span></div>{:else if !error}<p>Preparing backup…</p>{/if}
      {#if error}<p class="form-error" role="alert">{error}</p>{/if}
      <footer class="actions"><button class="ghost" on:click={close}>Cancel</button><button class="primary" disabled={!backup} on:click={() => downloadBackupFile(backup)}>Download backup</button></footer>
    {:else}
      <div class="source-tabs" role="tablist" aria-label="Import source">
        <button role="tab" aria-selected={importSource === 'backup'} class:active={importSource === 'backup'} on:click={() => selectSource('backup')}>Backup file</button>
        <button role="tab" aria-selected={importSource === 'spreadsheet'} class:active={importSource === 'spreadsheet'} on:click={() => selectSource('spreadsheet')}>Paste spreadsheet</button>
      </div>

      {#if importSource === 'backup'}
        <p class="explanation">FitProf validates the whole file before it changes any local data.</p>
        <label class="file-picker">Backup JSON file<input type="file" accept="application/json,.json" on:change={chooseFile} /></label>
        {#if fileName}<p class="selected-file">Selected: {fileName}</p>{/if}
        {#if backup}
          <div class="valid-file"><strong>Valid FitProf backup</strong><span>{backup.exercises.length} exercises · {backup.routines.length} routines · {backup.scheduleEntries.length} scheduled · {backup.routineRuns.length} runs · {backup.blocks.length} blocks · {backup.occurrences.length} block items</span></div>
          <fieldset><legend>Import method</legend><label class="radio"><input type="radio" bind:group={importMode} value="restore" /><span><strong>Full restore</strong><small>Replace exercises, routines, schedule, and run history. Blocked while a session is active.</small></span></label><label class="radio"><input type="radio" bind:group={importMode} value="exercises" /><span><strong>Exercises only</strong><small>Merge the backup exercise library into this device.</small></span></label></fieldset>
          {#if importMode === 'exercises'}<label>Name conflicts<select bind:value={conflictStrategy}><option value="skip">Keep local exercise (skip incoming)</option><option value="overwrite">Overwrite local exercise (preserve local id)</option></select></label>{/if}
        {/if}
      {:else}
        <p class="explanation">Copy cells from Google Sheets with a header row, then paste them below. Required columns are type, name, active time, rest time, and cues.</p>
        <label>Spreadsheet rows
          <textarea class="paste-area" bind:value={spreadsheetText} on:input={() => { spreadsheetPreview = null; error = ''; }} placeholder={'type\tname\tactive time\trest time\tcues\nstanding\tBodyweight Squat\t45\t15\tKeep knees tracking over toes'}></textarea>
        </label>
        <div class="review-row"><small>Times may be seconds or M:SS, such as 1:30.</small><button on:click={reviewSpreadsheet} disabled={!spreadsheetText.trim()}>Review pasted rows</button></div>

        {#if spreadsheetPreview}
          <div class="preview-counts" aria-live="polite">
            <span class="ready"><strong>{spreadsheetPreview.validCount}</strong> valid</span>
            <span class:has-errors={spreadsheetPreview.invalidCount}><strong>{spreadsheetPreview.invalidCount}</strong> invalid</span>
            <span class:has-conflicts={spreadsheetPreview.conflictCount}><strong>{spreadsheetPreview.conflictCount}</strong> name conflicts</span>
          </div>
          <div class="row-preview">
            <table>
              <thead><tr><th>Row</th><th>Exercise</th><th>Timing</th><th>Status</th></tr></thead>
              <tbody>
                {#each spreadsheetPreview.rows as row}
                  <tr class:invalid={row.errors.length} class:conflict={row.conflict}>
                    <td>{row.rowNumber}</td>
                    <td><strong>{row.exercise.name || 'Unnamed exercise'}</strong><small>{formatTypeLabel(row.exercise.type) || 'No type'}</small></td>
                    <td>{Number.isFinite(row.exercise.activeSeconds) ? row.exercise.activeSeconds : '—'} / {Number.isFinite(row.exercise.restSeconds) ? row.exercise.restSeconds : '—'} sec</td>
                    <td>{row.errors.length ? row.errors.join(' ') : row.conflict ? 'Name conflict' : 'Ready'}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          {#if spreadsheetPreview.invalidCount}
            <p class="form-error" role="alert">Correct every invalid row in the spreadsheet, then paste and review it again. Nothing has been imported.</p>
          {:else if spreadsheetPreview.conflictCount}
            <label>Name conflicts<select bind:value={conflictStrategy}><option value="skip">Keep local exercise (skip pasted row)</option><option value="overwrite">Overwrite local exercise (preserve local id)</option></select></label>
          {/if}
        {/if}
      {/if}
      {#if error}<p class="form-error" role="alert">{error}</p>{/if}
      <footer class="actions"><button class="ghost" on:click={close}>Cancel</button><button class="primary" disabled={busy || (importSource === 'backup' ? !backup : !spreadsheetPreview || spreadsheetPreview.invalidCount)} on:click={runImport}>{busy ? 'Importing…' : importSource === 'spreadsheet' ? 'Import pasted exercises' : importMode === 'restore' ? 'Restore backup' : 'Import exercises'}</button></footer>
    {/if}
  </div>
</dialog>

<style>
  h2, p { margin-bottom: 0; }
  dialog { width: min(760px, calc(100vw - 2rem)); }
  .explanation { color: var(--muted); line-height: 1.5; }
  .source-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; border: 1px solid var(--line); border-radius: 16px; background: var(--bg); padding: .35rem; }
  .source-tabs button { border-color: transparent; background: transparent; color: var(--muted); }
  .source-tabs button.active { background: var(--selected); color: var(--text); }
  .counts { display: grid; grid-template-columns: repeat(2, 1fr); gap: .6rem; }
  .counts span { display: grid; border: 1px solid var(--line); border-radius: 13px; background: var(--raised); padding: .8rem; color: var(--muted); }
  .counts strong { color: var(--text); font-size: 1.25rem; }
  .selected-file { color: var(--muted); font-size: .82rem; }
  .valid-file { display: grid; gap: .25rem; border: 1px solid var(--accent); border-radius: 14px; background: var(--selected); padding: .9rem; }
  .valid-file span { color: var(--muted); font-size: .82rem; }
  .paste-area { min-height: 10rem; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: .82rem; white-space: pre; }
  .review-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
  .review-row small { color: var(--muted); }
  .preview-counts { display: grid; grid-template-columns: repeat(3, 1fr); gap: .5rem; }
  .preview-counts span { display: grid; border: 1px solid var(--line); border-radius: 12px; background: var(--raised); padding: .65rem; color: var(--muted); font-size: .76rem; }
  .preview-counts strong { color: var(--text); font-size: 1.1rem; }
  .preview-counts .ready { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); }
  .preview-counts .has-errors { border-color: var(--danger); }
  .preview-counts .has-conflicts { border-color: var(--extra-cue); }
  .row-preview { max-height: 15rem; overflow: auto; border: 1px solid var(--line); border-radius: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: .78rem; }
  th, td { border-bottom: 1px solid var(--line); padding: .55rem; text-align: left; vertical-align: top; }
  th { position: sticky; top: 0; background: var(--raised); color: var(--muted); }
  td small { display: block; margin-top: .15rem; color: var(--muted); text-transform: capitalize; }
  tr.invalid td:last-child { color: var(--danger); }
  tr.conflict td:last-child { color: var(--extra-cue); }
  fieldset { display: grid; gap: .55rem; margin: 0; border: 0; padding: 0; }
  legend { margin-bottom: .5rem; color: var(--muted); font-size: .82rem; font-weight: 700; }
  .radio { grid-template-columns: auto 1fr; align-items: start; border: 1px solid var(--line); border-radius: 13px; padding: .75rem; cursor: pointer; }
  .radio input { width: 20px; min-height: 20px; }
  .radio span { display: grid; gap: .2rem; color: var(--text); }
  .radio small { color: var(--muted); font-weight: 500; line-height: 1.4; }
  .form-error { color: var(--danger); white-space: pre-line; }
  .actions { display: flex; justify-content: flex-end; gap: .7rem; border-top: 1px solid var(--line); padding-top: 1rem; }

  @media (max-width: 600px) {
    .review-row { align-items: stretch; flex-direction: column; }
    .preview-counts { grid-template-columns: 1fr; }
    th:nth-child(3), td:nth-child(3) { display: none; }
  }
</style>
