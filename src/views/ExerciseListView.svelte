<script>
  import { getContext, onMount } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import AppShell from '../components/AppShell.svelte';
  import { formatDuration } from '../domain/duration.js';
  import { formatTypeLabel, normalizeType } from '../domain/types.js';

  const { repositories, router } = getContext(APP_CONTEXT);
  let status = 'loading';
  let error = null;
  let exercises = [];
  let query = '';
  let type = '';
  let typeOptions = [];

  onMount(load);
  async function load() {
    status = 'loading';
    try { [exercises, typeOptions] = await Promise.all([repositories.exercises.list(), repositories.types.list()]); status = 'ready'; }
    catch (caught) { error = caught; status = 'error'; }
  }

  $: normalizedQuery = query.trim().toLocaleLowerCase('en-US');
  $: filtered = exercises.filter((exercise) =>
    (!type || normalizeType(exercise.type) === type) &&
    (!normalizedQuery || exercise.normalizedName.includes(normalizedQuery) || exercise.cues.toLocaleLowerCase('en-US').includes(normalizedQuery))
  );
</script>

<AppShell title="Exercise library" subtitle={`${exercises.length} reusable exercises`}>
  <section class="library panel">
    <header class="library-head">
      <div><p class="eyebrow">Reusable coaching</p><h1>Exercise library</h1></div>
      <button class="primary" on:click={() => router.navigate('/exercises/new')}>+ New exercise</button>
    </header>

    <div class="filters">
      <label class="search"><span class="sr-only">Search exercises</span><input type="search" bind:value={query} placeholder="Search exercises or cues…" /></label>
      <label class="type-filter"><span class="sr-only">Filter by type</span><select bind:value={type}><option value="">All types</option>{#each typeOptions as option}<option value={option}>{formatTypeLabel(option)}</option>{/each}</select></label>
    </div>

    <div class="list" aria-live="polite">
      {#if status === 'loading'}
        <div class="state">Loading exercises…</div>
      {:else if status === 'error'}
        <div class="state error"><p>{error.message}</p><button on:click={load}>Try again</button></div>
      {:else if exercises.length === 0}
        <div class="state"><h2>Build your exercise library</h2><p>Create exercises once, then reuse them across routine blocks.</p><button class="primary" on:click={() => router.navigate('/exercises/new')}>Create first exercise</button></div>
      {:else if filtered.length === 0}
        <div class="state"><h2>No matching exercises</h2><p>Try a different search or type.</p><button on:click={() => { query = ''; type = ''; }}>Clear filters</button></div>
      {:else}
        {#each filtered as exercise (exercise.id)}
          <button class="exercise-card" on:click={() => router.navigate(`/exercises/${encodeURIComponent(exercise.id)}`)}>
            <span class="type-dot" aria-hidden="true"></span>
            <span class="exercise-copy"><strong>{exercise.name}</strong><small>{formatTypeLabel(exercise.type)} · Used {exercise.usageCount} {exercise.usageCount === 1 ? 'time' : 'times'} · {exercise.cues || 'No coaching cue'}</small></span>
            <span class="timing"><strong>{formatDuration(exercise.activeSeconds)}</strong><small>+ {formatDuration(exercise.restSeconds)} rest</small></span>
            <span class="chevron" aria-hidden="true">›</span>
          </button>
        {/each}
      {/if}
    </div>
  </section>
</AppShell>

<style>
  .library { height: 100%; display: grid; grid-template-rows: auto auto minmax(0, 1fr); overflow: hidden; }
  .library-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: clamp(1.2rem, 2.5vw, 2rem); border-bottom: 1px solid var(--line); }
  h1, p { margin-bottom: 0; }
  .filters { display: grid; grid-template-columns: minmax(0, 1fr) minmax(160px, 230px); gap: .8rem; padding: 1rem clamp(1.2rem, 2.5vw, 2rem); border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--panel) 75%, var(--bg)); }
  .list { min-height: 0; overflow-y: auto; padding: .7rem clamp(.7rem, 1.4vw, 1.2rem) 1.2rem; }
  .exercise-card { width: 100%; min-height: 76px; display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: 1rem; border-width: 0 0 1px; border-radius: 0; background: transparent; padding: .8rem; text-align: left; }
  .exercise-card:hover { background: var(--raised); border-color: var(--line); border-radius: 14px; }
  .type-dot { width: 12px; height: 12px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent) 13%, transparent); }
  .exercise-copy { min-width: 0; display: grid; gap: .28rem; }
  .exercise-copy strong { font-size: 1.05rem; }
  small { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .timing { display: grid; justify-items: end; gap: .2rem; }
  .chevron { color: var(--muted); font-size: 1.8rem; }
  .state { min-height: 100%; display: grid; place-content: center; justify-items: center; gap: .7rem; padding: 2rem; color: var(--muted); text-align: center; }
  .state h2, .state p { margin: 0; }
  .state.error { color: var(--danger); }

  @media (max-width: 700px), (orientation: portrait) {
    .library { height: auto; min-height: calc(100dvh - 160px); overflow: visible; }
    .library-head { align-items: flex-start; }
    .filters { grid-template-columns: 1fr; }
    .list { overflow: visible; }
    .exercise-card { grid-template-columns: auto minmax(0, 1fr) auto; }
    .timing { display: none; }
  }
</style>
