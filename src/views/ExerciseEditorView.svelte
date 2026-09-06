<script>
  import { getContext, onDestroy, onMount } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import AppShell from '../components/AppShell.svelte';
  import TypePicker from '../components/TypePicker.svelte';
  import { DEFAULT_EXERCISE } from '../domain/constants.js';
  import { validateExercise } from '../domain/validation.js';

  export let exerciseId = null;
  const { repositories, router, stores } = getContext(APP_CONTEXT);
  let status = exerciseId ? 'loading' : 'ready';
  let form = { ...DEFAULT_EXERCISE };
  let errors = {};
  let saving = false;
  let copying = false;
  let notFound = false;
  let references = [];
  let typeOptions = [];
  let autosaveReady = false;
  let autosaveTimer;
  let autosavePromise = null;
  let lastSavedSnapshot = '';
  let autosaveStatus = '';
  const removeNavigationGuard = router.beforeNavigate(() => flushAutosave());

  onMount(async () => {
    try {
      typeOptions = await repositories.types.list();
      if (!exerciseId) return;
      const exercise = await repositories.exercises.get(exerciseId);
      if (!exercise) { notFound = true; return; }
      form = { ...exercise };
      references = await repositories.exercises.references(exerciseId);
      lastSavedSnapshot = JSON.stringify(form);
      autosaveReady = true;
    } catch (error) {
      stores.notify(error.message, 'error');
    } finally { status = 'ready'; }
  });

  $: autosaveSnapshot = JSON.stringify(form);
  $: if (exerciseId && autosaveReady && autosaveSnapshot !== lastSavedSnapshot) queueAutosave(autosaveSnapshot);
  onDestroy(() => {
    removeNavigationGuard();
    if (exerciseId && autosaveReady && autosaveSnapshot !== lastSavedSnapshot) void flushAutosave();
  });

  async function persistAutosave(draft, snapshot) {
    const draftErrors = validateExercise(draft);
    if (Object.keys(draftErrors).length) {
      errors = draftErrors;
      autosaveStatus = 'Fix validation errors to save';
      return false;
    }
    try {
      await repositories.exercises.save(draft);
      lastSavedSnapshot = snapshot;
      errors = {};
      autosaveStatus = 'Changes saved';
      return true;
    } catch (error) {
      errors = error.errors ?? { form: error.message };
      autosaveStatus = 'Unable to save';
      return false;
    }
  }

  function queueAutosave(snapshot) {
    clearTimeout(autosaveTimer);
    autosaveStatus = 'Unsaved changes';
    const draft = { ...form, id: exerciseId };
    autosaveTimer = setTimeout(async () => {
      autosavePromise = persistAutosave(draft, snapshot);
      await autosavePromise;
      autosavePromise = null;
    }, 700);
  }

  async function flushAutosave() {
    clearTimeout(autosaveTimer);
    if (autosavePromise) await autosavePromise;
    const snapshot = JSON.stringify(form);
    if (!exerciseId || !autosaveReady || snapshot === lastSavedSnapshot) return true;
    autosavePromise = persistAutosave({ ...form, id: exerciseId }, snapshot);
    const saved = await autosavePromise;
    autosavePromise = null;
    return saved;
  }

  function discardAutosave() {
    autosaveReady = false;
    clearTimeout(autosaveTimer);
  }

  async function leaveEditor({ discard = false } = {}) {
    if (discard) discardAutosave();
    else if (!(await flushAutosave())) return;
    router.navigate('/exercises');
  }

  async function save() {
    errors = validateExercise(form);
    if (Object.keys(errors).length) return;
    saving = true;
    try {
      clearTimeout(autosaveTimer);
      if (autosavePromise) await autosavePromise;
      const saved = await repositories.exercises.save({ ...form, ...(exerciseId ? { id: exerciseId } : {}) });
      lastSavedSnapshot = JSON.stringify(form);
      stores.notify(exerciseId ? 'Exercise saved.' : 'Exercise created.');
      router.navigate(`/exercises/${encodeURIComponent(saved.id)}`, { replace: !exerciseId });
    } catch (error) {
      errors = error.errors ?? { form: error.message };
    } finally { saving = false; }
  }

  async function copyExercise() {
    if (!(await flushAutosave())) return;
    const name = prompt('Name for the copied exercise:', `${form.name} copy`);
    if (name === null) return;
    copying = true; errors = {};
    try {
      const copied = await repositories.exercises.copy(exerciseId, name);
      stores.notify(`Copied exercise as “${copied.name}”.`);
      router.navigate(`/exercises/${encodeURIComponent(copied.id)}`);
    } catch (error) {
      errors = error.errors ?? { form: error.message };
      stores.notify(Object.values(errors)[0] ?? error.message, 'error');
    } finally { copying = false; }
  }

  async function remove() {
    if (references.length) { errors = { references: `This exercise is used by: ${references.map((routine) => routine.name).join(', ')}.` }; return; }
    if (!confirm(`Delete “${form.name}”? This cannot be undone.`)) return;
    discardAutosave();
    try {
      if (autosavePromise) await autosavePromise;
      await repositories.exercises.remove(exerciseId);
      stores.notify('Exercise deleted.');
      router.navigate('/exercises');
    } catch (error) {
      errors = error.errors ?? { form: error.message };
      autosaveReady = true;
    }
  }
</script>

<AppShell title={exerciseId ? 'Edit exercise' : 'New exercise'} subtitle={form.name || 'Reusable coaching item'}>
  <section class="editor panel">
    {#if status === 'loading'}
      <div class="state">Loading exercise…</div>
    {:else if notFound}
      <div class="state"><h1>Exercise not found</h1><button on:click={() => router.navigate('/exercises')}>Back to library</button></div>
    {:else}
      <header class="editor-head">
        <button class="ghost" on:click={() => leaveEditor()}>← Library</button>
        <div><p class="eyebrow">{exerciseId ? 'Exercise details' : 'Create once, reuse anywhere'}</p><h1>{form.name || 'Untitled exercise'}</h1></div>
        {#if exerciseId}<div class="editor-head-actions"><button class="ghost" on:click={copyExercise} disabled={copying}>{copying ? 'Copying…' : 'Copy exercise'}</button><button class="danger ghost" on:click={remove}>Delete</button></div>{/if}
      </header>

      <form on:submit|preventDefault={save} novalidate>
        <section class="fields">
          <label class="wide">Exercise name
            <input bind:value={form.name} maxlength="100" autocomplete="off" aria-invalid={errors.name ? 'true' : undefined} />
            {#if errors.name}<span class="field-error">{errors.name}</span>{/if}
          </label>

          <div class="wide"><TypePicker bind:value={form.type} options={typeOptions} label="Exercise type" error={errors.type} /></div>

          <label>Active seconds
            <input type="number" bind:value={form.activeSeconds} min="0" max="3599" step="1" inputmode="numeric" aria-invalid={errors.activeSeconds ? 'true' : undefined} />
            {#if errors.activeSeconds}<span class="field-error">{errors.activeSeconds}</span>{/if}
          </label>
          <label>Rest seconds
            <input type="number" bind:value={form.restSeconds} min="0" max="3599" step="1" inputmode="numeric" aria-invalid={errors.restSeconds ? 'true' : undefined} />
            {#if errors.restSeconds}<span class="field-error">{errors.restSeconds}</span>{/if}
          </label>

          <label class="wide">General coaching cue
            <textarea bind:value={form.cues} maxlength="4000" placeholder="Describe form, breathing, pace, or safety cues that apply every time this exercise is used."></textarea>
            <span class="counter">{form.cues.length} / 4000</span>
            {#if errors.cues}<span class="field-error">{errors.cues}</span>{/if}
          </label>

          {#if references.length}
            <aside class="usage wide"><strong>Used in {references.length} {references.length === 1 ? 'routine' : 'routines'}</strong><span>{references.map((routine) => routine.name).join(' · ')}</span></aside>
          {/if}
          {#if errors.references}<p class="field-error wide">{errors.references}</p>{/if}
          {#if errors.form}<p class="field-error wide">{errors.form}</p>{/if}
        </section>

        <footer class="editor-actions">{#if exerciseId}<span class="autosave" role="status">{autosaveStatus}</span>{/if}<button type="button" class="ghost" on:click={() => leaveEditor({ discard: true })}>Cancel</button><button class="primary" disabled={saving}>{saving ? 'Saving…' : 'Save exercise'}</button></footer>
      </form>
    {/if}
  </section>
</AppShell>

<style>
  .editor { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr); overflow: hidden; }
  .editor-head { display: grid; grid-template-columns: 1fr minmax(0, 2fr) 1fr; align-items: center; gap: 1rem; border-bottom: 1px solid var(--line); padding: 1.2rem clamp(1rem, 2.4vw, 2rem); }
  .editor-head > div { text-align: center; }
  .editor-head-actions { justify-self: end; display: flex; gap: .6rem; }
  h1, p { margin-bottom: 0; }
  form { min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr) auto; }
  .fields { min-height: 0; overflow-y: auto; width: min(800px, 100%); margin: 0 auto; display: grid; grid-template-columns: 1fr 1fr; align-content: start; gap: 1.2rem; padding: clamp(1.3rem, 3vw, 2.4rem); }
  .wide { grid-column: 1 / -1; }
  .field-error { color: var(--danger); font-size: .82rem; font-weight: 700; }
  .counter { justify-self: end; color: var(--muted); font-size: .75rem; }
  .usage { display: grid; gap: .25rem; border: 1px solid var(--line); border-radius: 14px; background: var(--raised); padding: 1rem; }
  .usage span { color: var(--muted); }
  .editor-actions { display: flex; justify-content: flex-end; gap: .7rem; border-top: 1px solid var(--line); padding: 1rem clamp(1rem, 2.4vw, 2rem); }
  .autosave { margin-right: auto; align-self: center; color: var(--muted); font-size: .78rem; }
  .state { height: 100%; display: grid; place-content: center; justify-items: center; gap: 1rem; }

  @media (max-width: 700px), (orientation: portrait) {
    .editor { height: auto; min-height: calc(100dvh - 160px); overflow: visible; }
    .editor-head { grid-template-columns: auto 1fr auto; }
    .editor-head > div { text-align: left; }
    .editor-head h1 { font-size: 1.2rem; }
    form { display: block; }
    .fields { overflow: visible; grid-template-columns: 1fr; }
    .wide { grid-column: auto; }
    .editor-actions { position: sticky; bottom: 68px; z-index: 4; background: var(--panel); }
  }
</style>
