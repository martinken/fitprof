<script>
  import { formatDuration } from '../domain/duration.js';
  import { formatTypeLabel, groupExercisesForBlock } from '../domain/types.js';

  export let exercises = [];
  export let blockType = '';
  export let selectedId = '';
  export let query = '';
  export let usedExerciseIds = [];

  $: groups = groupExercisesForBlock(exercises, blockType, query);
  $: visibleExercises = [...groups.matching, ...groups.other];
  $: usedIds = new Set(usedExerciseIds);
  $: if (selectedId && !visibleExercises.some((exercise) => exercise.id === selectedId)) selectedId = '';
</script>

<div class="exercise-picker">
  <label class="search">Filter exercises
    <input type="search" bind:value={query} placeholder="Search by name, cue, or type…" autocomplete="off" />
  </label>

  <div class="results" aria-live="polite">
    {#if visibleExercises.length === 0}
      <div class="empty"><strong>No matching exercises</strong><span>Try a different filter.</span></div>
    {:else}
      {#if groups.matching.length}
        <section aria-label={`${formatTypeLabel(blockType)} matches`}>
          <h3>{formatTypeLabel(blockType)} matches</h3>
          <div class="choices">
            {#each groups.matching as exercise (exercise.id)}
              <button type="button" class:chosen={selectedId === exercise.id} class:used={usedIds.has(exercise.id)} aria-pressed={selectedId === exercise.id} on:click={() => (selectedId = exercise.id)}>
                <span class="exercise-copy"><span class="name-line"><strong>{exercise.name}</strong>{#if usedIds.has(exercise.id)}<span class="used-badge"><span aria-hidden="true">✓</span> Already in routine</span>{/if}</span><small>{formatDuration(exercise.activeSeconds)} active · {formatDuration(exercise.restSeconds)} rest</small></span>
                <span class="type">{formatTypeLabel(exercise.type)}</span>
              </button>
            {/each}
          </div>
        </section>
      {/if}

      {#if groups.other.length}
        <section class="other" aria-label="Other exercise types">
          <h3>Other types</h3>
          <p>These exercises do not exactly match the {formatTypeLabel(blockType)} block type.</p>
          <div class="choices">
            {#each groups.other as exercise (exercise.id)}
              <button type="button" class="different-type" class:chosen={selectedId === exercise.id} class:used={usedIds.has(exercise.id)} aria-pressed={selectedId === exercise.id} on:click={() => (selectedId = exercise.id)}>
                <span class="exercise-copy"><span class="name-line"><strong>{exercise.name}</strong>{#if usedIds.has(exercise.id)}<span class="used-badge"><span aria-hidden="true">✓</span> Already in routine</span>{/if}</span><small>{formatDuration(exercise.activeSeconds)} active · {formatDuration(exercise.restSeconds)} rest</small></span>
                <span class="type">{formatTypeLabel(exercise.type)}</span>
              </button>
            {/each}
          </div>
        </section>
      {/if}
    {/if}
  </div>
</div>

<style>
  .exercise-picker { min-height: 0; display: grid; gap: .8rem; }
  .results { max-height: min(46dvh, 430px); overflow-y: auto; display: grid; gap: 1rem; border: 1px solid var(--line); border-radius: 14px; background: var(--bg); padding: .65rem; }
  section { display: grid; gap: .5rem; }
  section.other { border-top: 1px solid color-mix(in srgb, var(--extra-cue) 45%, var(--line)); padding-top: .9rem; }
  h3, p { margin: 0; }
  h3 { color: var(--text); font-size: .78rem; letter-spacing: .08em; text-transform: uppercase; }
  p { color: var(--muted); font-size: .78rem; line-height: 1.4; }
  .choices { display: grid; gap: .4rem; }
  .choices button { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: .7rem; background: var(--raised); padding: .65rem .75rem; text-align: left; }
  .exercise-copy { min-width: 0; display: grid; gap: .18rem; }
  .name-line { min-width: 0; display: flex; align-items: center; gap: .45rem; }
  .name-line strong { min-width: 0; }
  .choices button strong, .choices button small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .choices button small { color: var(--muted); font-weight: 500; }
  .choices button.chosen { border-color: var(--accent); box-shadow: inset 3px 0 var(--accent); }
  .choices button.used:not(.chosen) { background: color-mix(in srgb, var(--accent) 6%, var(--raised)); }
  .used-badge { flex: none; border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--line)); border-radius: 999px; background: color-mix(in srgb, var(--accent) 10%, transparent); padding: .12rem .38rem; color: var(--accent); font-size: .68rem; font-weight: 850; white-space: nowrap; }
  .choices button.different-type { border-color: color-mix(in srgb, var(--extra-cue) 34%, var(--line)); background: color-mix(in srgb, var(--extra-cue) 8%, var(--raised)); color: color-mix(in srgb, var(--text) 78%, var(--extra-cue)); }
  .choices button.different-type.used:not(.chosen) { background: linear-gradient(color-mix(in srgb, var(--accent) 5%, transparent), color-mix(in srgb, var(--accent) 5%, transparent)), color-mix(in srgb, var(--extra-cue) 8%, var(--raised)); }
  .choices button.different-type.chosen { border-color: var(--extra-cue); box-shadow: inset 3px 0 var(--extra-cue); }
  .type { color: var(--muted); font-size: .76rem; font-weight: 800; }
  .different-type .type { color: var(--extra-cue); }
  .empty { min-height: 120px; display: grid; place-content: center; justify-items: center; gap: .3rem; color: var(--muted); text-align: center; }

  @media (max-width: 520px) {
    .name-line { align-items: flex-start; flex-direction: column; gap: .2rem; }
  }
</style>
