<script>
  import { getContext, tick } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import { formatDay } from '../domain/calendar.js';
  import { formatDuration } from '../domain/duration.js';
  import { formatTypeLabel } from '../domain/types.js';
  import { routineTypeColorKey } from '../domain/routine-colors.js';
  import { decorateDay } from '../services/schedule-service.js';
  import { buildRoutineSession, sessionIsActive } from '../services/session-service.js';

  export let open = false;
  export let dateKey = '';
  export let routines = [];
  export let data = { entries: [], runs: [], linkedRuns: [] };
  export let onClose = () => {};
  export let onChanged = async () => {};

  const { repositories, router, stores } = getContext(APP_CONTEXT);
  const sessionStore = stores.session;
  let dialog;
  let query = '';
  let adding = false;
  let busy = false;

  $: details = decorateDay(data, routines);
  $: normalizedQuery = query.trim().toLocaleLowerCase('en-US');
  $: filteredRoutines = routines.filter((routine) => !normalizedQuery || [routine.name, routine.routineType].join(' ').toLocaleLowerCase('en-US').includes(normalizedQuery));
  $: if (open && dialog && !dialog.open) tick().then(() => dialog?.showModal());
  $: if (!open && dialog?.open) dialog.close();

  function close() {
    adding = false;
    query = '';
    onClose();
  }

  async function add(routineId) {
    busy = true;
    try {
      await repositories.schedule.add(dateKey, routineId);
      stores.notify('Routine added to schedule.');
      await onChanged();
    } catch (error) { stores.notify(error.message, 'error'); }
    finally { busy = false; }
  }

  async function markRun(routineId) {
    busy = true;
    try {
      await repositories.schedule.addRun(dateKey, routineId);
      stores.notify('Routine added to run history.');
      await onChanged();
    } catch (error) { stores.notify(error.message, 'error'); }
    finally { busy = false; }
  }

  async function remove(entry) {
    if (!confirm(`Remove “${entry.name}” from ${formatDay(dateKey)}? Completed run history will be kept.`)) return;
    busy = true;
    try {
      await repositories.schedule.remove(entry.id);
      stores.notify('Scheduled routine removed.');
      try { await onChanged(); }
      catch (error) { stores.notify(`Routine was removed, but the schedule could not refresh: ${error.message}`, 'error'); }
    } catch (error) { stores.notify(`Scheduled routine could not be removed: ${error.message}`, 'error'); }
    finally { busy = false; }
  }

  async function removeRun(run) {
    if (!confirm(`Delete the run record for “${run.name}”?`)) return;
    busy = true;
    try {
      await repositories.schedule.removeRun(run.id);
      stores.notify('Run record deleted.');
      try { await onChanged(); }
      catch (error) { stores.notify(`Run record was deleted, but the schedule could not refresh: ${error.message}`, 'error'); }
    } catch (error) { stores.notify(`Run record could not be deleted: ${error.message}`, 'error'); }
    finally { busy = false; }
  }

  async function start(entry) {
    if (!entry.routineId) return;
    try {
      if (sessionIsActive($sessionStore.value) && !confirm(`Replace the active “${$sessionStore.value.routine.name}” session?`)) return;
      const session = await buildRoutineSession(repositories, entry.routineId, { scheduleEntryId: entry.id, mode: 'routine' });
      await stores.session.save(session);
      router.navigate('/playback');
    } catch (error) { stores.notify(error.message, 'error'); }
  }

  function typeStyle(type) {
    return `--type-color: var(--routine-${routineTypeColorKey(type)})`;
  }

  function entryStatus(entry) {
    if (!entry.linkedRuns.length) return 'Scheduled';
    const otherDates = [...new Set(entry.linkedRuns.filter((run) => run.dateKey !== dateKey).map((run) => run.dateKey))];
    if (otherDates.length) return `Ran on ${otherDates.join(', ')}`;
    return entry.linkedRuns.length === 1 ? 'Ran' : `Ran ${entry.linkedRuns.length} times`;
  }

</script>

<dialog bind:this={dialog} on:close={close} on:cancel|preventDefault={close} aria-labelledby="day-schedule-title">
  <div class="stack">
    <header class="spread">
      <div><p class="eyebrow">Day schedule</p><h2 id="day-schedule-title">{dateKey ? formatDay(dateKey) : ''}</h2></div>
      <button class="icon ghost" on:click={close} aria-label="Close day schedule">×</button>
    </header>

    <section class="day-section">
      <div class="section-head"><h3>Planned</h3><button class="primary" on:click={() => (adding = !adding)}>{adding ? 'Done adding' : '+ Add routine'}</button></div>
      {#if adding}
        <div class="picker">
          <label>Find a routine<input type="search" bind:value={query} placeholder="Search by name or type…" /></label>
          <div class="picker-list">
            {#each filteredRoutines as routine (routine.id)}
              <article class="picker-row" style={typeStyle(routine.routineType)}>
                <span class="swatch" aria-hidden="true"></span><span class="picker-copy"><strong>{routine.name}</strong><small>{formatTypeLabel(routine.routineType)} · {formatDuration(routine.durationSeconds)} · {routine.exerciseCount} exercises</small></span>
                <span class="picker-actions"><button disabled={busy} on:click={() => add(routine.id)}>Schedule</button><button class="primary" disabled={busy} on:click={() => markRun(routine.id)}>Mark run</button></span>
              </article>
            {:else}
              <div class="empty"><p>{routines.length ? 'No routines match.' : 'Create a routine before adding it to a day.'}</p>{#if !routines.length}<button on:click={() => router.navigate('/routines')}>Go to routines</button>{/if}</div>
            {/each}
          </div>
        </div>
      {/if}
      <div class="records">
        {#each details.entries as entry (entry.id)}
          <article class="record" style={typeStyle(entry.type)}>
            <span class="swatch" aria-hidden="true"></span>
            <div><strong>{entry.linkedRuns.length ? '✓ ' : ''}{entry.name}</strong><small>{formatTypeLabel(entry.type)} · {entryStatus(entry)}</small>{#if !entry.available}<em>Routine deleted</em>{/if}</div>
            <div class="record-actions">{#if entry.available}<button disabled={busy} on:click={() => router.navigate(`/routines/${encodeURIComponent(entry.routineId)}`)}>Open</button><button class="primary" disabled={busy} on:click={() => start(entry)}>{entry.linkedRuns.length ? 'Run again' : 'Start'}</button>{/if}<button class="danger" disabled={busy} on:click={() => remove(entry)}>Remove</button></div>
          </article>
        {:else}<p class="empty-line">No routines are planned for this day.</p>{/each}
      </div>
    </section>

    <section class="day-section">
      <div class="section-head"><h3>Run history</h3><span>{details.runs.length} completed</span></div>
      <div class="records">
        {#each details.runs as run (run.id)}
          <article class="record" style={typeStyle(run.type)}>
            <span class="swatch" aria-hidden="true"></span>
            <div><strong>✓ {run.name}</strong><small>{formatTypeLabel(run.type)} · {run.completionReason === 'manual' ? 'Manually recorded' : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(run.startedAt))}{run.completionReason === 'ended-early' ? ` · Ended at ${run.completionPercent}%` : ''}</small>{#if run.scheduleEntryId}<em>Started from schedule</em>{/if}</div>
            <div class="record-actions">{#if run.available}<button disabled={busy} on:click={() => router.navigate(`/routines/${encodeURIComponent(run.routineId)}`)}>Open</button>{/if}<button class="danger" disabled={busy} on:click={() => removeRun(run)}>Delete record</button></div>
          </article>
        {:else}<p class="empty-line">No completed routines were recorded on this day.</p>{/each}
      </div>
    </section>
  </div>
</dialog>

<style>
  dialog { width: min(900px, calc(100vw - 2rem)); }
  h2, h3, p { margin-bottom: 0; }
  .day-section { display: grid; gap: .8rem; border-top: 1px solid var(--line); padding-top: 1rem; }
  .section-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
  .section-head span, small, .empty-line { color: var(--muted); }
  .picker { display: grid; gap: .7rem; border: 1px solid var(--line); border-radius: 16px; background: var(--bg); padding: .8rem; }
  .picker-list, .records { display: grid; gap: .55rem; }
  .picker-list { max-height: 15rem; overflow: auto; }
  .picker-row, .record { min-width: 0; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .7rem; border: 1px solid var(--line); border-left: 4px solid var(--type-color); border-radius: 13px; background: var(--raised); padding: .65rem; text-align: left; }
  .picker-copy, .record > div:nth-child(2) { min-width: 0; display: grid; gap: .18rem; }
  .picker-row small, .record small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .picker-actions { display: flex; gap: .35rem; }
  .picker-actions button { min-height: 44px; padding: .5rem .7rem; }
  .swatch { width: 12px; height: 12px; border: 2px solid var(--type-color); border-radius: 50%; background: color-mix(in srgb, var(--type-color) 35%, transparent); }
  .record-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .35rem; }
  .record-actions button { min-height: 44px; padding: .5rem .7rem; }
  em { color: var(--danger); font-size: .74rem; }
  .empty { display: grid; place-items: center; gap: .6rem; padding: 1rem; color: var(--muted); text-align: center; }
  @media (max-width: 700px), (orientation: portrait) {
    dialog { width: calc(100vw - 1rem); max-height: calc(100dvh - 1rem); padding: 1rem; }
    .record { grid-template-columns: auto minmax(0, 1fr); }
    .picker-row { grid-template-columns: auto minmax(0, 1fr); }
    .picker-actions { grid-column: 1 / -1; }
    .picker-actions button { flex: 1; }
    .record-actions { grid-column: 1 / -1; justify-content: stretch; }
    .record-actions button { flex: 1; }
  }
</style>
