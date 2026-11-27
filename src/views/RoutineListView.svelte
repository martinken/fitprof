<script>
  import { getContext, onMount } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import AppShell from '../components/AppShell.svelte';
  import PrintRoutineDialog from '../components/PrintRoutineDialog.svelte';
  import TypePicker from '../components/TypePicker.svelte';
  import { ROUTINE_TYPE_LABELS } from '../domain/constants.js';
  import { formatDuration, routineDuration } from '../domain/duration.js';
  import { assessSessionEnd, buildRoutineSession, sessionIsActive } from '../services/session-service.js';
  import { formatTypeLabel } from '../domain/types.js';

  const { repositories, router, stores, openSettings } = getContext(APP_CONTEXT);
  const sessionStore = stores.session;
  const routineTypeFilterStore = stores.routineTypeFilter;
  let status = 'loading';
  let error = null;
  let routines = [];
  let routineTypeOptions = [];
  let selectedId = null;
  let selectedGraph = null;
  let query = '';
  let creating = false;
  let createDialog;
  let newRoutine = { name: '', routineType: 'strength' };
  let createErrors = {};
  let printDialogOpen = false;

  onMount(load);

  async function load() {
    status = 'loading';
    try {
      [routines, routineTypeOptions] = await Promise.all([repositories.routines.list(), repositories.routineTypes.list()]);
      selectedId = routines.some((routine) => routine.id === selectedId) ? selectedId : routines[0]?.id ?? null;
      await loadSelected();
      status = 'ready';
    } catch (caught) { error = caught; status = 'error'; }
  }

  async function loadSelected() {
    selectedGraph = selectedId ? await repositories.routines.graph(selectedId) : null;
  }

  async function select(id) { selectedId = id; await loadSelected(); }

  function showCreate() {
    newRoutine = { name: '', routineType: 'strength' };
    createErrors = {};
    creating = true;
    createDialog.showModal();
  }

  async function createRoutine() {
    try {
      const routine = await repositories.routines.save(newRoutine);
      createDialog.close(); creating = false;
      stores.notify('Routine created. Add your first block.');
      router.navigate(`/routines/${encodeURIComponent(routine.id)}`);
    } catch (caught) { createErrors = caught.errors ?? { form: caught.message }; }
  }

  async function start() {
    try {
      if (sessionIsActive($sessionStore.value) && !confirm(`Replace the active “${$sessionStore.value.routine.name}” session?`)) return;
      const session = await buildRoutineSession(repositories, selectedId);
      await stores.session.save(session);
      router.navigate('/playback');
    } catch (caught) { stores.notify(caught.message, 'error'); }
  }

  async function endActive() {
    const assessment = assessSessionEnd($sessionStore.value, Date.now());
    const trackingMessage = $sessionStore.value?.mode !== 'routine'
      ? 'This preview will not be added to run history.'
      : assessment.shouldRecord
        ? `You reached ${assessment.percentage}% of the routine, so this will count as a completed run.`
        : `You reached ${assessment.percentage}% of the routine. Runs count after 80%, so this will not be added to run history.`;
    if (!confirm(`End the active session? ${trackingMessage}`)) return;
    if (assessment.shouldRecord) {
      try { await stores.session.complete(assessment.completedSession, Date.now()); }
      catch (error) { stores.notify(`Run history could not be saved: ${error.message}`, 'error'); return; }
    }
    try {
      await stores.session.clear();
      stores.notify('Session ended.');
    } catch (error) { stores.notify(`Session could not be ended: ${error.message}`, 'error'); }
  }

  $: normalizedQuery = query.trim().toLocaleLowerCase('en-US');
  $: filtered = routines.filter((routine) => ($routineTypeFilterStore === 'all' || routine.routineType === $routineTypeFilterStore) && (!normalizedQuery || routine.normalizedName.includes(normalizedQuery)));
  $: if (status === 'ready' && filtered.length && !filtered.some((routine) => routine.id === selectedId)) select(filtered[0].id);

  function routineTypeLabel(value) { return ROUTINE_TYPE_LABELS[value] ?? formatTypeLabel(value); }
</script>

<AppShell title="Routines" subtitle={`${routines.length} saved routines`}>
  <section class="routine-view panel">
    <aside class="routine-list">
      <header class="list-head">
        <div><p class="eyebrow">Your coaching plans</p><h1>Routines</h1></div>
        <button class="primary" on:click={showCreate}>+ New</button>
      </header>

      {#if sessionIsActive($sessionStore.value)}
        <div class="resume-card">
          <div><small>Active session</small><strong>{$sessionStore.value.routine.name}</strong></div>
          <button class="primary" on:click={() => router.navigate('/playback')}>Resume</button>
          <button class="icon ghost" aria-label="End active session" on:click={endActive}>×</button>
        </div>
      {/if}

      <div class="filters">
        <label><span class="sr-only">Search routines</span><input type="search" bind:value={query} placeholder="Search routines…" /></label>
        <label><span class="sr-only">Routine type</span><select bind:value={$routineTypeFilterStore}><option value="all">All types</option>{#each routineTypeOptions as option}<option value={option}>{routineTypeLabel(option)}</option>{/each}</select></label>
      </div>

      <div class="cards" aria-live="polite">
        {#if status === 'loading'}<div class="state">Loading routines…</div>
        {:else if status === 'error'}<div class="state error"><p>{error.message}</p><button on:click={load}>Try again</button></div>
        {:else if routines.length === 0}<div class="state"><h2>Your first routine starts here</h2><p>Group reusable exercises into ordered coaching blocks.</p><button class="primary" on:click={showCreate}>Create a routine</button></div>
        {:else if filtered.length === 0}<div class="state"><p>No routines match those filters.</p><button on:click={() => { query = ''; $routineTypeFilterStore = 'all'; }}>Clear filters</button></div>
        {:else}
          {#each filtered as routine (routine.id)}
            <button class:selected={selectedId === routine.id} class="routine-card" on:click={() => select(routine.id)}>
              <span class="orb" aria-hidden="true">{routine.name.slice(0, 1)}</span>
              <span><strong>{routine.name}</strong><small>{routineTypeLabel(routine.routineType)} · {routine.blockCount} blocks · {routine.exerciseCount} exercises{routine.noteCount ? ` · ${routine.noteCount} notes` : ''}</small></span>
              <span class="duration">{formatDuration(routine.durationSeconds)}</span>
            </button>
          {/each}
        {/if}
      </div>
    </aside>

    <article class="preview">
      {#if selectedGraph}
        <header class="preview-head">
          <div><p class="eyebrow">{routineTypeLabel(selectedGraph.routine.routineType)} routine</p><h2>{selectedGraph.routine.name}</h2></div>
          <div class="summary"><strong>{formatDuration(routineDuration(selectedGraph.items))}</strong><span>{selectedGraph.items.filter((item) => item.kind !== 'note').length} exercises{selectedGraph.items.some((item) => item.kind === 'note') ? ` · ${selectedGraph.items.filter((item) => item.kind === 'note').length} notes` : ''}</span></div>
        </header>
        <div class="preview-body">
          {#if selectedGraph.blocks.length === 0}
            <div class="empty-preview"><h3>No blocks yet</h3><p>Open the routine and add a block to begin building it.</p></div>
          {:else}
            {#each selectedGraph.blocks as block, blockIndex (block.id)}
              <section class="block-preview">
                <header><span class="block-number">{String(blockIndex + 1).padStart(2, '0')}</span><div><strong>{block.name}</strong><small>{formatTypeLabel(block.type)}</small></div></header>
                <div class="exercise-pills">
                  {#each selectedGraph.items.filter((item) => item.blockId === block.id) as item, index}
                    <span class:note-pill={item.kind === 'note'}><b>{item.kind === 'note' ? 'N' : index + 1}</b>{item.kind === 'note' ? (item.noteText || 'Empty note') : item.exerciseName}</span>
                  {:else}<em>No exercises</em>{/each}
                </div>
              </section>
            {/each}
          {/if}
        </div>
        <footer class="preview-actions"><button on:click={() => (printDialogOpen = true)}>Export / Print</button><button on:click={() => router.navigate(`/routines/${encodeURIComponent(selectedId)}`)}>Open routine</button><button class="primary" disabled={!selectedGraph.items.some((item) => item.kind !== 'note')} on:click={start}>Start routine</button></footer>
      {:else if status === 'ready'}
        <div class="welcome"><div class="large-orb">F</div><h2>Shape a routine around your coaching</h2><p>Create a routine, arrange its blocks, then guide it from the playback view.</p><button class="primary" on:click={showCreate}>Create routine</button></div>
      {/if}
    </article>
  </section>
</AppShell>

<dialog bind:this={createDialog} on:close={() => (creating = false)} aria-labelledby="new-routine-title">
  <form class="stack" on:submit|preventDefault={createRoutine}>
    <div class="spread"><div><p class="eyebrow">New coaching plan</p><h2 id="new-routine-title">Create routine</h2></div><button type="button" class="icon ghost" aria-label="Close create routine dialog" on:click={() => createDialog.close()}>×</button></div>
    <label>Routine name<input bind:value={newRoutine.name} maxlength="100" /></label>
    <TypePicker bind:value={newRoutine.routineType} options={routineTypeOptions} label="Routine type" error={createErrors.routineType} />
    {#if createErrors.name || createErrors.form}<p class="form-error">{createErrors.name ?? createErrors.form}</p>{/if}
    <div class="dialog-actions"><button type="button" class="ghost" on:click={() => createDialog.close()}>Cancel</button><button class="primary" disabled={creating && !newRoutine.name.trim()}>Create routine</button></div>
  </form>
</dialog>

<PrintRoutineDialog bind:open={printDialogOpen} routineId={selectedId ?? ''} />

<style>
  .routine-view { height: 100%; display: grid; grid-template-columns: minmax(330px, 40%) minmax(0, 60%); overflow: hidden; }
  .routine-list { min-width: 0; min-height: 0; display: grid; grid-template-rows: auto auto auto minmax(0, 1fr); border-right: 1px solid var(--line); }
  .list-head, .preview-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1.4rem; border-bottom: 1px solid var(--line); }
  h1, h2, h3, p { margin-bottom: 0; }
  .resume-card { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: .55rem; margin: .8rem .8rem 0; border: 1px solid var(--accent); border-radius: 15px; background: var(--selected); padding: .6rem; }
  .resume-card div { min-width: 0; display: grid; }
  .resume-card small { color: var(--accent); }
  .resume-card strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .filters { display: grid; grid-template-columns: minmax(0, 1fr) 130px; gap: .6rem; padding: .8rem; border-bottom: 1px solid var(--line); }
  .cards { min-height: 0; overflow-y: auto; padding: .55rem; }
  .routine-card { width: 100%; min-height: 76px; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .8rem; border-color: transparent; background: transparent; padding: .7rem; text-align: left; }
  .routine-card.selected { border-color: var(--line); background: var(--selected); }
  .routine-card > span:nth-child(2) { min-width: 0; display: grid; gap: .25rem; }
  .routine-card small { overflow: hidden; color: var(--muted); text-overflow: ellipsis; white-space: nowrap; }
  .orb, .large-orb { display: grid; place-items: center; border: 1px solid var(--accent); border-radius: 50%; color: var(--accent); font-weight: 900; }
  .orb { width: 42px; height: 42px; }
  .duration { color: var(--muted); font-variant-numeric: tabular-nums; }
  .preview { min-width: 0; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; background: radial-gradient(circle at 70% 10%, color-mix(in srgb, var(--accent) 7%, transparent), transparent 35%); }
  .preview-head h2 { font-size: clamp(1.7rem, 3vw, 2.8rem); }
  .summary { display: grid; justify-items: end; }
  .summary strong { color: var(--accent); font-size: 1.35rem; }
  .summary span { color: var(--muted); font-size: .78rem; }
  .preview-body { min-height: 0; overflow-y: auto; padding: 1.2rem clamp(1rem, 2.5vw, 2rem); }
  .block-preview { display: grid; grid-template-columns: minmax(150px, 34%) 1fr; gap: 1rem; border-bottom: 1px solid var(--line); padding: 1.2rem 0; }
  .block-preview header { display: flex; align-items: center; gap: .7rem; }
  .block-preview header div { display: grid; }
  .block-preview small { color: var(--muted); text-transform: capitalize; }
  .block-number { color: var(--accent); font-size: .72rem; font-weight: 850; letter-spacing: .12em; }
  .exercise-pills { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
  .exercise-pills span { display: flex; align-items: center; gap: .45rem; border: 1px solid var(--line); border-radius: 999px; background: var(--raised); padding: .45rem .7rem; }
  .exercise-pills b { color: var(--accent); font-size: .72rem; }
  .exercise-pills .note-pill { border-color: color-mix(in srgb, var(--extra-cue) 45%, var(--line)); color: var(--extra-cue); }
  .exercise-pills .note-pill b { color: var(--extra-cue); }
  .exercise-pills em { color: var(--muted); }
  .preview-actions { display: flex; justify-content: flex-end; gap: .7rem; border-top: 1px solid var(--line); padding: 1rem 1.4rem; }
  .state, .welcome, .empty-preview { min-height: 100%; display: grid; place-content: center; justify-items: center; gap: .7rem; padding: 1.5rem; color: var(--muted); text-align: center; }
  .welcome { padding: 2rem; }
  .large-orb { width: 90px; height: 90px; font-size: 2rem; }
  .form-error { color: var(--danger); }
  .dialog-actions { display: flex; justify-content: flex-end; gap: .7rem; }

  @media (max-width: 700px), (orientation: portrait) {
    .routine-view { height: auto; min-height: calc(100dvh - 160px); grid-template-columns: 1fr; overflow: visible; }
    .routine-list { min-height: 60dvh; border-right: 0; border-bottom: 1px solid var(--line); }
    .cards { overflow: visible; }
    .preview { height: calc(100dvh - 160px); min-height: 55dvh; }
    .preview-body { overflow-y: auto; }
    .block-preview { grid-template-columns: 1fr; }
  }
</style>
