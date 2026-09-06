<script>
  import { getContext, onDestroy, onMount, tick } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import AppShell from '../components/AppShell.svelte';
  import ExercisePicker from '../components/ExercisePicker.svelte';
  import PrintRoutineDialog from '../components/PrintRoutineDialog.svelte';
  import TypePicker from '../components/TypePicker.svelte';
  import { ROUTINE_TYPE_LABELS } from '../domain/constants.js';
  import { blockDuration, formatDuration, routineDuration } from '../domain/duration.js';
  import { moveById, ordered } from '../domain/ordering.js';
  import { formatTypeLabel, groupExercisesForBlock, normalizeType } from '../domain/types.js';
  import { buildRoutineSession, sessionIsActive } from '../services/session-service.js';

  export let routineId;
  const { repositories, router, stores } = getContext(APP_CONTEXT);
  const sessionStore = stores.session;
  let status = 'loading';
  let graph = null;
  let library = [];
  let selectedBlockId = null;
  let selectedOccurrenceId = null;
  let errors = {};
  let saving = false;
  let copying = false;
  let addBlockDialog;
  let addExerciseDialog;
  let changeExerciseDialog;
  let addBlockDraft = { name: '', type: '' };
  let blockDraft = null;
  let addExerciseId = '';
  let addExerciseQuery = '';
  let replacementExerciseId = '';
  let replacementExerciseQuery = '';
  let changeExerciseError = '';
  let changingExercise = false;
  let occurrenceDraft = null;
  let occurrenceAutosaveReady = false;
  let occurrenceAutosaveTimer;
  let lastOccurrenceSnapshot = '';
  let occurrenceAutosaveStatus = '';
  let typeOptions = [];
  let routineTypeOptions = [];
  let noteTextarea;
  let printDialogOpen = false;

  onMount(load);
  async function load(preserveSelection = true) {
    try {
      const [nextGraph, exercises, availableTypes, availableRoutineTypes] = await Promise.all([repositories.routines.graph(routineId), repositories.exercises.list(), repositories.types.list(), repositories.routineTypes.list()]);
      graph = nextGraph; library = exercises; typeOptions = availableTypes; routineTypeOptions = availableRoutineTypes;
      if (!graph) { status = 'not-found'; return; }
      if (!preserveSelection || !graph.blocks.some((item) => item.id === selectedBlockId)) selectedBlockId = graph.blocks[0]?.id ?? null;
      if (selectedOccurrenceId && !graph.occurrences.some((item) => item.id === selectedOccurrenceId)) selectedOccurrenceId = null;
      if (!preserveSelection || blockDraft?.id !== selectedBlockId) syncBlockDraft();
      syncOccurrenceDraft();
      status = 'ready';
    } catch (error) { stores.notify(error.message, 'error'); status = 'error'; }
  }

  function occurrenceWithTiming(occurrence) {
    if (!occurrence || occurrence.kind === 'note') return occurrence;
    const exercise = graph?.exercises.find((item) => item.id === occurrence.exerciseId);
    return {
      ...occurrence,
      activeSeconds: occurrence.activeSeconds ?? exercise?.activeSeconds,
      restSeconds: occurrence.restSeconds ?? exercise?.restSeconds
    };
  }

  function syncOccurrenceDraft() {
    clearTimeout(occurrenceAutosaveTimer);
    occurrenceAutosaveReady = false;
    const occurrence = graph?.occurrences.find((item) => item.id === selectedOccurrenceId);
    occurrenceDraft = occurrence ? occurrenceWithTiming(occurrence) : null;
    lastOccurrenceSnapshot = occurrenceDraft ? JSON.stringify(occurrenceDraft) : '';
    occurrenceAutosaveStatus = '';
    setTimeout(() => { occurrenceAutosaveReady = Boolean(occurrenceDraft); }, 0);
  }

  function syncBlockDraft() {
    const block = graph?.blocks.find((item) => item.id === selectedBlockId);
    blockDraft = block ? { ...block } : null;
  }

  $: occurrenceSnapshot = occurrenceDraft ? JSON.stringify(occurrenceDraft) : '';
  $: if (occurrenceAutosaveReady && occurrenceDraft && occurrenceSnapshot !== lastOccurrenceSnapshot) queueOccurrenceAutosave(occurrenceSnapshot);
  onDestroy(() => clearTimeout(occurrenceAutosaveTimer));

  function queueOccurrenceAutosave(snapshot) {
    clearTimeout(occurrenceAutosaveTimer);
    occurrenceAutosaveStatus = 'Unsaved changes';
    const draft = { ...occurrenceDraft };
    occurrenceAutosaveTimer = setTimeout(async () => {
      try {
        const saved = draft.kind === 'note'
          ? await repositories.routines.updateNote(draft)
          : await repositories.routines.updateOccurrence(draft);
        const index = graph.occurrences.findIndex((item) => item.id === saved.id);
        if (index >= 0) graph.occurrences[index] = saved;
        if (saved.kind !== 'note') {
          graph.items = graph.items.map((item) => item.occurrenceId === saved.id
            ? { ...item, activeSeconds: saved.activeSeconds, restSeconds: saved.restSeconds, extraCues: saved.extraCues }
            : item);
          graph = { ...graph, occurrences: [...graph.occurrences], items: [...graph.items] };
        }
        lastOccurrenceSnapshot = snapshot;
        occurrenceAutosaveStatus = 'Changes saved';
      } catch (error) {
        errors = error.errors ?? { form: error.message };
        occurrenceAutosaveStatus = 'Unable to save';
      }
    }, 650);
  }

  $: selectedBlock = graph?.blocks.find((item) => item.id === selectedBlockId) ?? null;
  $: selectedOccurrence = graph?.occurrences.find((item) => item.id === selectedOccurrenceId) ?? null;
  $: selectedExercise = selectedOccurrence?.kind === 'note' ? null : graph?.exercises.find((item) => item.id === (occurrenceDraft?.exerciseId ?? selectedOccurrence?.exerciseId)) ?? null;
  $: replacementExercises = library.filter((exercise) => exercise.id !== occurrenceDraft?.exerciseId);
  $: usedExerciseIds = [...new Set((graph?.occurrences ?? []).filter((occurrence) => occurrence.kind !== 'note').map((occurrence) => occurrence.exerciseId))];
  $: blockTypeHasUnsavedChanges = Boolean(selectedBlock && blockDraft && normalizeType(selectedBlock.type) !== normalizeType(blockDraft.type));
  $: exerciseCount = graph?.items.filter((item) => item.kind !== 'note').length ?? 0;
  $: noteCount = graph?.items.filter((item) => item.kind === 'note').length ?? 0;

  function routineTypeLabel(value) { return ROUTINE_TYPE_LABELS[value] ?? formatTypeLabel(value); }

  function blockItems(blockId) { return ordered(graph?.occurrences.filter((item) => item.blockId === blockId) ?? []); }
  function blockExerciseCount(blockId) { return graph?.items.filter((item) => item.blockId === blockId && item.kind !== 'note').length ?? 0; }
  function blockNoteCount(blockId) { return graph?.items.filter((item) => item.blockId === blockId && item.kind === 'note').length ?? 0; }
  function exercisePosition(items, index) { return items.slice(0, index + 1).filter((item) => item.kind !== 'note').length; }

  function selectBlock(id) { errors = {}; selectedBlockId = id; selectedOccurrenceId = null; syncBlockDraft(); syncOccurrenceDraft(); }
  function selectOccurrence(id) { errors = {}; selectedOccurrenceId = id; selectedBlockId = graph.occurrences.find((item) => item.id === id)?.blockId ?? selectedBlockId; syncBlockDraft(); syncOccurrenceDraft(); }

  async function saveRoutine() {
    saving = true; errors = {};
    try { graph.routine = await repositories.routines.save(graph.routine); stores.notify('Routine saved.'); }
    catch (error) { errors = error.errors ?? { form: error.message }; }
    finally { saving = false; }
  }

  async function deleteRoutine() {
    const scheduledCount = await repositories.schedule.futureReferenceCount(routineId);
    const scheduleMessage = scheduledCount ? ` ${scheduledCount} current or future schedule ${scheduledCount === 1 ? 'entry' : 'entries'} will remain visible but cannot be started.` : '';
    if (!confirm(`Delete “${graph.routine.name}” and all of its blocks?${scheduleMessage}`)) return;
    await repositories.routines.remove(routineId); await stores.session.load(); stores.notify('Routine deleted.'); router.navigate('/routines');
  }

  async function copyRoutine() {
    const name = prompt('Name for the copied routine:', `${graph.routine.name} copy`);
    if (name === null) return;
    copying = true; errors = {};
    try {
      const copied = await repositories.routines.copy(routineId, name);
      stores.notify(`Copied routine as “${copied.name}”.`);
      router.navigate(`/routines/${encodeURIComponent(copied.id)}`);
    } catch (error) {
      errors = error.errors ?? { form: error.message };
      stores.notify(Object.values(errors)[0] ?? error.message, 'error');
    } finally { copying = false; }
  }

  function showAddBlock() { errors = {}; addBlockDraft = { name: `Block ${graph.blocks.length + 1}`, type: typeOptions[0] ?? '' }; addBlockDialog.showModal(); }
  async function addBlock() {
    try { const block = await repositories.routines.addBlock(routineId, addBlockDraft); addBlockDialog.close(); selectedBlockId = block.id; selectedOccurrenceId = null; blockDraft = null; await load(); stores.notify('Block added.'); }
    catch (error) { errors = error.errors ?? { form: error.message }; }
  }

  async function updateBlock() {
    if (!blockDraft) return;
    try { blockDraft = await repositories.routines.updateBlock(blockDraft); await load(); stores.notify('Block saved.'); }
    catch (error) { errors = error.errors ?? { form: error.message }; }
  }

  async function removeBlock() {
    if (!confirm(`Delete “${selectedBlock.name}” and all of its exercises and notes?`)) return;
    await repositories.routines.removeBlock(selectedBlock.id); selectedBlockId = null; selectedOccurrenceId = null; await load(false); stores.notify('Block deleted.');
  }

  async function moveBlock(id, direction) {
    const next = moveById(graph.blocks, id, direction);
    await repositories.routines.reorderBlocks(routineId, next.map((item) => item.id)); await load();
  }

  function firstExerciseId(exercises, blockType, query = '') {
    const groups = groupExercisesForBlock(exercises, blockType, query);
    return groups.matching[0]?.id ?? groups.other[0]?.id ?? '';
  }

  function showAddExercise() {
    if (!selectedBlock || !library.length || blockTypeHasUnsavedChanges) return;
    addExerciseQuery = '';
    addExerciseId = firstExerciseId(library, selectedBlock.type);
    addExerciseDialog.showModal();
  }

  async function addOccurrence() {
    if (!selectedBlock || !addExerciseId || blockTypeHasUnsavedChanges) return;
    try { const occurrence = await repositories.routines.addOccurrence(selectedBlock.id, addExerciseId); addExerciseDialog.close(); selectedOccurrenceId = occurrence.id; await load(); stores.notify('Exercise added to block.'); }
    catch (error) { stores.notify(Object.values(error.errors ?? {})[0] ?? error.message, 'error'); }
  }

  async function addNote() {
    if (!selectedBlock) return;
    try {
      const note = await repositories.routines.addNote(selectedBlock.id);
      selectedOccurrenceId = note.id;
      await load();
      await tick();
      noteTextarea?.focus();
      stores.notify('Note added to block.');
    } catch (error) { stores.notify(Object.values(error.errors ?? {})[0] ?? error.message, 'error'); }
  }

  async function saveOccurrence() {
    try {
      if (occurrenceDraft.kind === 'note') await repositories.routines.updateNote(occurrenceDraft);
      else await repositories.routines.updateOccurrence(occurrenceDraft);
      lastOccurrenceSnapshot = JSON.stringify(occurrenceDraft); occurrenceAutosaveStatus = 'Changes saved'; await load();
      stores.notify(occurrenceDraft.kind === 'note' ? 'Note saved.' : 'Exercise details saved.');
    }
    catch (error) { errors = error.errors ?? { form: error.message }; }
  }

  function showChangeExercise() {
    if (!occurrenceDraft || !replacementExercises.length) return;
    replacementExerciseQuery = '';
    replacementExerciseId = firstExerciseId(replacementExercises, selectedBlock.type);
    changeExerciseError = '';
    changeExerciseDialog.showModal();
  }

  async function changeExercise() {
    if (!occurrenceDraft || !replacementExerciseId || replacementExerciseId === occurrenceDraft.exerciseId) return;
    changingExercise = true;
    occurrenceAutosaveReady = false;
    clearTimeout(occurrenceAutosaveTimer);
    try {
      const saved = await repositories.routines.updateOccurrence({ ...occurrenceDraft, exerciseId: replacementExerciseId });
      occurrenceDraft = { ...saved };
      lastOccurrenceSnapshot = JSON.stringify(occurrenceDraft);
      changeExerciseDialog.close();
      await load();
      stores.notify('Exercise changed.');
    } catch (error) {
      changeExerciseError = Object.values(error.errors ?? {})[0] ?? error.message;
      occurrenceAutosaveReady = true;
    } finally {
      changingExercise = false;
    }
  }

  async function removeOccurrence() {
    if (selectedOccurrence?.kind === 'note' && occurrenceDraft?.text && !confirm('Delete this note?')) return;
    const wasNote = selectedOccurrence?.kind === 'note';
    occurrenceAutosaveReady = false;
    clearTimeout(occurrenceAutosaveTimer);
    await repositories.routines.removeOccurrence(selectedOccurrenceId); selectedOccurrenceId = null; await load(); stores.notify(wasNote ? 'Note removed from block.' : 'Exercise removed from block.');
  }

  async function moveOccurrence(id, direction) {
    const blockId = graph.occurrences.find((item) => item.id === id)?.blockId;
    if (!blockId) return;
    const items = ordered(graph.occurrences.filter((item) => item.blockId === blockId));
    const next = moveById(items, id, direction);
    await repositories.routines.reorderOccurrences(blockId, next.map((item) => item.id)); await load();
  }

  async function start(startIndex = 0, running = true, mode = 'routine') {
    try {
      if (sessionIsActive($sessionStore.value) && !confirm(`Replace the active “${$sessionStore.value.routine.name}” session?`)) return;
      const session = await buildRoutineSession(repositories, routineId, { startIndex, running, mode });
      await stores.session.save(session); router.navigate('/playback');
    } catch (error) { stores.notify(error.message, 'error'); }
  }

  function previewOccurrence() {
    const index = graph.items.findIndex((item) => item.occurrenceId === selectedOccurrenceId);
    start(index, false, 'preview');
  }
</script>

<AppShell title={graph?.routine.name ?? 'Routine'} subtitle={graph ? `${routineTypeLabel(graph.routine.routineType)} · ${exerciseCount} exercises${noteCount ? ` · ${noteCount} notes` : ''}` : ''}>
  {#if status === 'loading'}<section class="panel state">Loading routine…</section>
  {:else if status === 'not-found'}<section class="panel state"><h1>Routine not found</h1><button on:click={() => router.navigate('/routines')}>Back to routines</button></section>
  {:else if status === 'error'}<section class="panel state"><h1>Unable to load routine</h1><button on:click={() => load(false)}>Try again</button></section>
  {:else}
    <section class="routine-editor panel">
      <header class="editor-head">
        <button class="ghost" on:click={() => router.navigate('/routines')}>← Routines</button>
        <div class="identity">
          <input class="name-input" aria-label="Routine name" bind:value={graph.routine.name} maxlength="100" />
          <div class="meta"><TypePicker bind:value={graph.routine.routineType} options={routineTypeOptions} label="Routine type" error={errors.routineType} /><span>{graph.blocks.length} blocks</span><span>{exerciseCount} exercises{noteCount ? ` · ${noteCount} notes` : ''}</span><span>{formatDuration(routineDuration(graph.items))}</span></div>
        </div>
        <div class="routine-actions"><button class="ghost" on:click={() => (printDialogOpen = true)}>Export / Print</button><button class="ghost" on:click={copyRoutine} disabled={copying}>{copying ? 'Copying…' : 'Copy Routine'}</button><button class="danger ghost" on:click={deleteRoutine}>Delete Routine</button></div>
      </header>

      <div class="workspace">
        <div class="outline" aria-label="Routine outline">
          {#if graph.blocks.length === 0}
            <div class="empty"><h2>Add your first block</h2><p>Blocks organize exercises into sections such as warm-up, standing, or floor work.</p><button class="primary" on:click={showAddBlock}>+ Add block</button></div>
          {:else}
            {#each graph.blocks as block, blockIndex (block.id)}
              <section class:selected={selectedBlockId === block.id} class="block-section">
                <div class="block-row" role="button" tabindex="0" on:click={() => selectBlock(block.id)} on:keydown={(event) => event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ') && selectBlock(block.id)}>
                  <span class="index">{String(blockIndex + 1).padStart(2, '0')}</span>
                  <span><strong>{block.name}</strong><small>{formatTypeLabel(block.type)} · {blockExerciseCount(block.id)} exercises{blockNoteCount(block.id) ? ` · ${blockNoteCount(block.id)} notes` : ''} · {formatDuration(blockDuration(graph.items, block.id))}</small></span>
                  <span class="reorder"><button class="icon ghost" disabled={blockIndex === 0} aria-label={`Move ${block.name} up`} on:click|stopPropagation={() => moveBlock(block.id, -1)}>↑</button><button class="icon ghost" disabled={blockIndex === graph.blocks.length - 1} aria-label={`Move ${block.name} down`} on:click|stopPropagation={() => moveBlock(block.id, 1)}>↓</button></span>
                </div>
                <div class="occurrences">
                  {#each blockItems(block.id) as occurrence, index (occurrence.id)}
                    {@const exercise = graph.exercises.find((item) => item.id === occurrence.exerciseId)}
                    <div class:selected-exercise={selectedOccurrenceId === occurrence.id} class:note-row={occurrence.kind === 'note'} class="occurrence-row" role="button" tabindex="0" on:click={() => selectOccurrence(occurrence.id)} on:keydown={(event) => event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ') && selectOccurrence(occurrence.id)}>
                      <span class="drag-number">{occurrence.kind === 'note' ? 'N' : exercisePosition(blockItems(block.id), index)}</span>
                      {#if occurrence.kind === 'note'}
                        <span><strong>{occurrence.text || 'Empty note'}</strong><small>Note · Pauses playback</small></span>
                      {:else}
                        <span><strong>{exercise?.name ?? 'Missing exercise'}</strong><small>{formatDuration(occurrence.activeSeconds ?? exercise?.activeSeconds)} active · {formatDuration(occurrence.restSeconds ?? exercise?.restSeconds)} rest{occurrence.extraCues ? ' · Extra cue' : ''}</small></span>
                      {/if}
                      <span class="reorder"><button class="icon ghost" disabled={index === 0} aria-label={`Move ${occurrence.kind === 'note' ? 'note' : exercise?.name} up`} on:click|stopPropagation={() => moveOccurrence(occurrence.id, -1)}>↑</button><button class="icon ghost" disabled={index === blockItems(block.id).length - 1} aria-label={`Move ${occurrence.kind === 'note' ? 'note' : exercise?.name} down`} on:click|stopPropagation={() => moveOccurrence(occurrence.id, 1)}>↓</button></span>
                    </div>
                  {/each}
                  {#if selectedBlockId === block.id}
                    <div class="quick-add">
                      <button on:click={showAddExercise} disabled={!library.length || blockTypeHasUnsavedChanges}>+ Add exercise</button>
                      <button on:click={addNote}>+ Add note</button>
                      <span>{library.length ? `${formatTypeLabel(block.type)} matches are shown first` : 'Create an exercise in the library first'}</span>
                      {#if blockTypeHasUnsavedChanges}<span class="quick-add-warning">Save the block type before adding an exercise.</span>{/if}
                    </div>
                  {/if}
                </div>
              </section>
            {/each}
            <button class="add-block-inline" on:click={showAddBlock}>+ Add another block</button>
          {/if}
        </div>

        <aside class="inspector">
          {#if selectedOccurrence && occurrenceDraft && selectedOccurrence.kind === 'note'}
            <div class="inspector-head"><div><p class="eyebrow">Block note</p><h2>{selectedBlock?.name}</h2></div><button class="danger ghost" on:click={removeOccurrence}>Delete</button></div>
            <div class="inspector-body note-inspector">
              <p class="hint">This note appears in the routine at this position and pauses playback until you continue.</p>
              <label>Note text<textarea bind:this={noteTextarea} bind:value={occurrenceDraft.text} maxlength="4000" placeholder="Add an equipment, event, or class reminder."></textarea><span class="autosave" role="status">{occurrenceAutosaveStatus}</span></label>
              {#if errors.text || errors.form}<p class="form-error">{errors.text ?? errors.form}</p>{/if}
            </div>
            <div class="inspector-actions"><button class="primary" on:click={saveOccurrence}>Save note</button></div>
          {:else if selectedOccurrence && occurrenceDraft && selectedExercise}
            <div class="inspector-head"><div><p class="eyebrow">{formatTypeLabel(selectedExercise.type)}</p><h2>{selectedExercise.name}</h2></div><button class="danger ghost" on:click={removeOccurrence}>Remove</button></div>
            <div class="inspector-body">
              <div class="timing-grid">
                <label><span>Active seconds</span><input type="number" min="0" max="3599" step="1" inputmode="numeric" bind:value={occurrenceDraft.activeSeconds} />{#if errors.activeSeconds}<small class="field-error">{errors.activeSeconds}</small>{/if}</label>
                <label><span>Rest seconds</span><input type="number" min="0" max="3599" step="1" inputmode="numeric" bind:value={occurrenceDraft.restSeconds} />{#if errors.restSeconds}<small class="field-error">{errors.restSeconds}</small>{/if}</label>
              </div>
              <section class="cue"><span>General cue</span><p>{selectedExercise.cues || 'No general coaching cue.'}</p></section>
              <label>Extra cue for this occurrence<textarea bind:value={occurrenceDraft.extraCues} maxlength="4000" placeholder="Add a block-specific adjustment or reminder."></textarea><span class="autosave" role="status">{occurrenceAutosaveStatus}</span></label>
              {#if errors.form}<p class="form-error">{errors.form}</p>{/if}
            </div>
            <div class="inspector-actions"><button on:click={showChangeExercise} disabled={!replacementExercises.length}>Change Exercise</button><button on:click={previewOccurrence}>Preview here</button><button class="primary" on:click={saveOccurrence}>Save details</button></div>
          {:else if selectedBlock && blockDraft}
            <div class="inspector-head"><div><p class="eyebrow">{formatTypeLabel(blockDraft.type)} block</p><h2>{blockDraft.name}</h2></div><button class="danger ghost" on:click={removeBlock}>Delete</button></div>
            <div class="inspector-body"><label>Block name<input bind:value={blockDraft.name} maxlength="100" /></label><TypePicker bind:value={blockDraft.type} options={typeOptions} label="Block type" error={errors.type} /><p class="hint">Block type controls picker priority only. Exercises of every type can be added.</p>{#if errors.name || errors.form}<p class="form-error">{errors.name ?? errors.form}</p>{/if}</div>
            <div class="inspector-actions"><button class="primary" on:click={updateBlock}>Save block</button></div>
          {:else}
            <div class="empty"><h2>Select a block, exercise, or note</h2><p>Its editable details will appear here.</p></div>
          {/if}
        </aside>
      </div>

      <footer class="editor-footer"><button class="ghost" on:click={showAddBlock}>+ Add block</button><span class="save-error">{errors.name ?? errors.form ?? ''}</span><button on:click={saveRoutine} disabled={saving}>{saving ? 'Saving…' : 'Save routine'}</button><button class="primary" on:click={() => start()} disabled={!exerciseCount}>Start routine</button></footer>
    </section>
  {/if}
</AppShell>

<dialog bind:this={addBlockDialog} aria-labelledby="add-block-title"><form class="stack" on:submit|preventDefault={addBlock}><div class="spread"><div><p class="eyebrow">Routine section</p><h2 id="add-block-title">Add block</h2></div><button type="button" class="icon ghost" aria-label="Close add block dialog" on:click={() => addBlockDialog.close()}>×</button></div><label>Block name<input bind:value={addBlockDraft.name} maxlength="100" /></label><TypePicker bind:value={addBlockDraft.type} options={typeOptions} label="Block type" error={errors.type} />{#if errors.name || errors.form}<p class="form-error">{errors.name ?? errors.form}</p>{/if}<div class="dialog-actions"><button type="button" class="ghost" on:click={() => addBlockDialog.close()}>Cancel</button><button class="primary">Add block</button></div></form></dialog>

<dialog class="exercise-dialog" bind:this={addExerciseDialog} aria-labelledby="add-exercise-title">
  <form class="stack" on:submit|preventDefault={addOccurrence}>
    <div class="spread"><div><p class="eyebrow">{selectedBlock?.name}</p><h2 id="add-exercise-title">Add exercise</h2></div><button type="button" class="icon ghost" aria-label="Close add exercise dialog" on:click={() => addExerciseDialog.close()}>×</button></div>
    <ExercisePicker exercises={library} blockType={selectedBlock?.type ?? ''} {usedExerciseIds} bind:selectedId={addExerciseId} bind:query={addExerciseQuery} />
    <div class="dialog-actions"><button type="button" class="ghost" on:click={() => addExerciseDialog.close()}>Cancel</button><button class="primary" disabled={!addExerciseId}>Add exercise</button></div>
  </form>
</dialog>

<dialog bind:this={changeExerciseDialog} on:close={() => (changeExerciseError = '')} aria-labelledby="change-exercise-title">
  <form class="stack" on:submit|preventDefault={changeExercise}>
    <div class="spread"><div><p class="eyebrow">{selectedBlock?.name}</p><h2 id="change-exercise-title">Change exercise</h2></div><button type="button" class="icon ghost" aria-label="Close change exercise dialog" on:click={() => changeExerciseDialog.close()}>×</button></div>
    <p class="hint">Replace {selectedExercise?.name} while keeping its position, configured times, and block-specific cue.</p>
    <ExercisePicker exercises={replacementExercises} blockType={selectedBlock?.type ?? ''} {usedExerciseIds} bind:selectedId={replacementExerciseId} bind:query={replacementExerciseQuery} />
    {#if changeExerciseError}<p class="form-error">{changeExerciseError}</p>{/if}
    <div class="dialog-actions"><button type="button" class="ghost" on:click={() => changeExerciseDialog.close()}>Cancel</button><button class="primary" disabled={!replacementExerciseId || changingExercise}>{changingExercise ? 'Changing…' : 'Change exercise'}</button></div>
  </form>
</dialog>

<PrintRoutineDialog bind:open={printDialogOpen} {routineId} />

<style>
  .routine-editor { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; }
  .editor-head { min-height: 82px; display: grid; grid-template-columns: 1fr minmax(320px, 2fr) 1fr; align-items: center; gap: 1rem; border-bottom: 1px solid var(--line); padding: .8rem 1.2rem; }
  .identity { min-width: 0; display: grid; justify-items: center; gap: .35rem; }
  .name-input { min-height: 38px; border: 0; background: transparent; padding: 0; text-align: center; font-size: clamp(1.3rem, 2.5vw, 2rem); font-weight: 900; letter-spacing: -.03em; }
  .meta { display: flex; align-items: center; gap: .6rem; color: var(--muted); font-size: .75rem; }
  .meta :global(.type-field) { flex: 0 1 auto; }
  .meta :global(.type-field > label) { display: flex; align-items: center; gap: .35rem; color: var(--muted); font-size: .75rem; }
  .meta :global(.type-field select) { min-width: 0; }
  .meta :global(.type-field > label + label) { display: grid; margin-top: .35rem; }
  .meta :global(.type-field .field-error) { display: block; }
  .meta span + span::before { content: '·'; margin-right: .6rem; }
  .routine-actions { justify-self: end; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .5rem; }
  .workspace { min-height: 0; display: grid; grid-template-columns: minmax(0, 61%) minmax(300px, 39%); }
  .outline { min-height: 0; overflow-y: auto; border-right: 1px solid var(--line); padding: .8rem; }
  .block-section { margin-bottom: .75rem; border: 1px solid var(--line); border-radius: 18px; overflow: hidden; background: color-mix(in srgb, var(--panel) 82%, var(--bg)); }
  .block-section.selected { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); }
  .block-row, .occurrence-row { width: 100%; display: grid; align-items: center; gap: .75rem; border: 0; border-radius: 0; text-align: left; }
  .block-row { grid-template-columns: auto minmax(0, 1fr) auto; min-height: 68px; background: var(--raised); padding: .55rem .75rem; }
  .block-row > span:nth-child(2), .occurrence-row > span:nth-child(2) { min-width: 0; display: grid; gap: .2rem; }
  .block-row small, .occurrence-row small { overflow: hidden; color: var(--muted); text-overflow: ellipsis; white-space: nowrap; }
  .index { color: var(--accent); font-size: .75rem; font-weight: 900; letter-spacing: .1em; }
  .reorder { display: flex; gap: .15rem; }
  .reorder .icon { width: 38px; min-height: 38px; height: 38px; }
  .occurrences { padding: .35rem; }
  .occurrence-row { grid-template-columns: 32px minmax(0, 1fr) auto; min-height: 58px; background: transparent; padding: .35rem .45rem; }
  .occurrence-row.selected-exercise { background: var(--selected); box-shadow: inset 3px 0 var(--accent); }
  .occurrence-row.note-row { background: color-mix(in srgb, var(--extra-cue) 5%, transparent); }
  .occurrence-row.note-row .drag-number { border-color: color-mix(in srgb, var(--extra-cue) 55%, var(--line)); color: var(--extra-cue); font-weight: 900; }
  .occurrence-row.note-row strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--extra-cue); }
  .drag-number { width: 28px; height: 28px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 9px; color: var(--muted); font-size: .75rem; }
  .quick-add { display: flex; align-items: center; gap: .7rem; padding: .55rem; border-top: 1px dashed var(--line); }
  .quick-add > span { color: var(--muted); font-size: .78rem; }
  .quick-add > .quick-add-warning { color: var(--danger); font-size: .78rem; }
  .add-block-inline { width: 100%; background: transparent; border-style: dashed; color: var(--muted); }
  .inspector { min-width: 0; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; background: radial-gradient(circle at 80% 0, color-mix(in srgb, var(--accent) 7%, transparent), transparent 38%); }
  .inspector-head { display: flex; justify-content: space-between; align-items: center; gap: .8rem; border-bottom: 1px solid var(--line); padding: 1.2rem; }
  .inspector-head h2, .inspector-head p { margin: 0; }
  .inspector-body { min-height: 0; overflow-y: auto; display: grid; align-content: start; gap: 1.2rem; padding: 1.2rem; }
  .timing-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .7rem; }
  .timing-grid label { display: grid; gap: .35rem; border: 1px solid var(--line); border-radius: 14px; background: var(--raised); padding: .8rem; }
  .timing-grid span, .cue span { color: var(--muted); font-size: .72rem; font-weight: 800; text-transform: uppercase; letter-spacing: .1em; }
  .timing-grid input { min-height: 46px; font-size: 1.15rem; font-weight: 850; font-variant-numeric: tabular-nums; }
  .cue { border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); padding: 1rem 0; }
  .cue p { margin: .6rem 0 0; color: var(--text); font-size: 1.05rem; line-height: 1.55; }
  .hint { color: var(--muted); line-height: 1.5; }
  .note-inspector textarea { min-height: 240px; color: var(--extra-cue); font-family: ui-serif, Georgia, serif; font-size: 1.05rem; line-height: 1.55; }
  .autosave { justify-self: end; color: var(--muted); font-size: .75rem; }
  .inspector-actions { display: flex; justify-content: flex-end; gap: .6rem; border-top: 1px solid var(--line); padding: .8rem 1.2rem; }
  .editor-footer { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: .7rem; border-top: 1px solid var(--line); padding: .8rem 1.2rem; }
  .save-error, .form-error { color: var(--danger); font-size: .8rem; }
  .state, .empty { min-height: 100%; display: grid; place-content: center; justify-items: center; gap: .8rem; padding: 2rem; color: var(--muted); text-align: center; }
  .dialog-actions { display: flex; justify-content: flex-end; gap: .7rem; }
  :global(dialog.exercise-dialog) { width: min(680px, calc(100vw - 2rem)); }

  @media (max-width: 700px), (orientation: portrait) {
    .routine-editor { height: auto; overflow: visible; }
    .editor-head { grid-template-columns: auto 1fr auto; }
    .identity { justify-items: start; }
    .name-input { text-align: left; }
    .meta span { display: none; }
    .workspace { grid-template-columns: 1fr; }
    .outline { overflow: visible; border-right: 0; border-bottom: 1px solid var(--line); }
    .inspector { min-height: 50dvh; }
    .inspector-body { overflow: visible; }
    .quick-add { align-items: flex-start; flex-direction: column; }
    .editor-footer { position: sticky; bottom: 68px; z-index: 6; grid-template-columns: auto 1fr auto; background: var(--panel); }
    .editor-footer .save-error { display: none; }
  }
</style>
