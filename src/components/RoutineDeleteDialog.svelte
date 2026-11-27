<script>
  import { createEventDispatcher, tick } from 'svelte';

  export let open = false;
  export let routineName = '';
  export let blockCount = 0;
  export let exerciseCount = 0;
  export let noteCount = 0;
  export let scheduledCount = 0;
  export let busy = false;
  export let error = '';

  const dispatch = createEventDispatcher();
  let dialog;
  let cancelButton;
  let acknowledged = false;

  $: if (open && dialog && !dialog.open) {
    acknowledged = false;
    tick().then(() => {
      dialog?.showModal();
      cancelButton?.focus();
    });
  }
  $: if (!open && dialog?.open) dialog.close();

  function close() {
    if (busy) return;
    acknowledged = false;
    open = false;
  }

  function confirmDelete() {
    if (!acknowledged || busy) return;
    dispatch('confirm');
  }
</script>

<dialog
  class="routine-delete-dialog"
  bind:this={dialog}
  role="alertdialog"
  aria-labelledby="routine-delete-title"
  aria-describedby="routine-delete-description"
  on:close={close}
  on:cancel|preventDefault={close}
>
  <form class="delete-form" on:submit|preventDefault={confirmDelete}>
    <header class="danger-header">
      <span class="warning-icon" aria-hidden="true">!</span>
      <div>
        <p class="eyebrow">Permanent deletion</p>
        <h2 id="routine-delete-title">Delete entire routine?</h2>
      </div>
    </header>

    <p id="routine-delete-description" class="description">
      You are about to permanently delete <strong>“{routineName}”</strong>. This is more destructive than deleting a single block and cannot be undone.
    </p>

    <section class="consequences" aria-label="Deletion consequences">
      <h3>This will delete</h3>
      <ul>
        <li><strong>{blockCount}</strong> {blockCount === 1 ? 'block' : 'blocks'}</li>
        <li><strong>{exerciseCount}</strong> exercise {exerciseCount === 1 ? 'placement' : 'placements'}</li>
        <li><strong>{noteCount}</strong> {noteCount === 1 ? 'note' : 'notes'}</li>
      </ul>
      {#if scheduledCount}
        <p class="schedule-warning">
          {scheduledCount} current or future schedule {scheduledCount === 1 ? 'entry' : 'entries'} will remain visible, but cannot be started.
        </p>
      {/if}
    </section>

    <label class="acknowledgment">
      <input type="checkbox" bind:checked={acknowledged} disabled={busy} />
      <span>I understand that this deletes the entire routine.</span>
    </label>

    {#if error}<p class="form-error" role="alert">{error}</p>{/if}

    <footer class="dialog-actions">
      <button bind:this={cancelButton} type="button" class="ghost" disabled={busy} on:click={close}>Cancel</button>
      <button type="submit" class="delete-button" disabled={!acknowledged || busy}>
        {busy ? 'Deleting routine…' : 'Delete routine permanently'}
      </button>
    </footer>
  </form>
</dialog>

<style>
  .routine-delete-dialog {
    width: min(620px, calc(100vw - 2rem));
    border: 2px solid color-mix(in srgb, var(--danger) 75%, var(--line));
    background:
      linear-gradient(color-mix(in srgb, var(--danger) 7%, var(--panel)), color-mix(in srgb, var(--danger) 2%, var(--panel)));
    box-shadow: 0 24px 70px rgb(0 0 0 / 48%);
  }
  .routine-delete-dialog::backdrop { background: rgb(8 4 5 / 82%); }
  .delete-form { display: grid; gap: 1.15rem; }
  .danger-header { display: flex; align-items: center; gap: .9rem; }
  .danger-header h2, .danger-header p, .description, .consequences p { margin: 0; }
  .danger-header .eyebrow { color: var(--danger); }
  .warning-icon {
    width: 48px;
    height: 48px;
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    border: 2px solid var(--danger);
    border-radius: 50%;
    color: var(--danger);
    font-size: 1.45rem;
    font-weight: 950;
  }
  .description { color: var(--muted); line-height: 1.55; }
  .description strong { color: var(--text); }
  .consequences {
    display: grid;
    gap: .75rem;
    border: 1px solid color-mix(in srgb, var(--danger) 38%, var(--line));
    border-radius: 16px;
    background: color-mix(in srgb, var(--danger) 7%, var(--bg));
    padding: 1rem;
  }
  .consequences h3 { margin: 0; font-size: .82rem; letter-spacing: .08em; text-transform: uppercase; }
  .consequences ul { display: flex; flex-wrap: wrap; gap: .55rem; margin: 0; padding: 0; list-style: none; }
  .consequences li { border: 1px solid var(--line); border-radius: 999px; background: var(--panel); padding: .45rem .7rem; color: var(--muted); font-size: .84rem; }
  .consequences li strong { color: var(--text); }
  .schedule-warning { border-top: 1px solid color-mix(in srgb, var(--danger) 30%, var(--line)); padding-top: .75rem; color: var(--danger); line-height: 1.45; }
  .acknowledgment {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: .75rem;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--raised);
    padding: .9rem;
    color: var(--text);
    cursor: pointer;
  }
  .acknowledgment input { width: 24px; min-height: 24px; accent-color: var(--danger); }
  .form-error { margin: 0; color: var(--danger); font-size: .85rem; }
  .dialog-actions { display: flex; justify-content: flex-end; gap: .7rem; border-top: 1px solid var(--line); padding-top: 1rem; }
  button.delete-button { border-color: var(--danger); background: var(--danger); color: #24100e; }

  @media (max-width: 520px) {
    .consequences ul { align-items: stretch; flex-direction: column; }
    .dialog-actions { flex-direction: column-reverse; }
    .dialog-actions button { width: 100%; }
  }
</style>
