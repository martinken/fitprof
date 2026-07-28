<script>
  import { onMount, setContext } from 'svelte';
  import { registerSW } from 'virtual:pwa-register';
  import { APP_CONTEXT } from './app/context.js';
  import { createRouter } from './app/router.js';
  import { applySettings, createAppStores } from './app/stores.js';
  import { db } from './data/database.js';
  import { createRepositories } from './data/repositories.js';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import DataDialog from './components/DataDialog.svelte';
  import PlaceholderView from './views/PlaceholderView.svelte';
  import ExerciseListView from './views/ExerciseListView.svelte';
  import ExerciseEditorView from './views/ExerciseEditorView.svelte';
  import RoutineListView from './views/RoutineListView.svelte';
  import RoutineEditorView from './views/RoutineEditorView.svelte';
  import RoutinePrintView from './views/RoutinePrintView.svelte';
  import PlaybackView from './views/PlaybackView.svelte';

  const repositories = createRepositories(db);
  const router = createRouter();
  const stores = createAppStores(repositories);
  const sessionStore = stores.session;
  let settingsOpen = false;
  let initialized = false;
  let fatalError = null;
  let updateAvailable = false;
  let applyUpdate = null;
  let dataDialogOpen = false;
  let dataDialogMode = 'import';

  const appContext = {
    repositories,
    router,
    stores,
    openSettings: () => (settingsOpen = true)
  };
  setContext(APP_CONTEXT, appContext);

  onMount(async () => {
    try {
      const [settings] = await Promise.all([stores.settings.load(), stores.session.load(), db.open()]);
      applySettings(settings);
      navigator.storage?.persist?.().catch(() => false);
      applyUpdate = registerSW({
        onNeedRefresh() { updateAvailable = true; },
        onOfflineReady() { stores.notify('FitProf is ready to work offline.'); }
      });
    } catch (error) {
      fatalError = error;
    } finally {
      initialized = true;
    }
  });

  function requestExport() { dataDialogMode = 'export'; dataDialogOpen = true; }
  function requestImport() { dataDialogMode = 'import'; dataDialogOpen = true; }
  async function updateApp() {
    if ($sessionStore.value && $sessionStore.value.phase !== 'complete') {
      stores.notify('Finish or end the active session before updating.', 'error');
      return;
    }
    await applyUpdate?.(true);
  }
</script>

{#if !initialized}
  <main class="loading-shell" aria-busy="true"><div class="mark">F</div><div><p class="eyebrow">FitProf</p><h1>Preparing your routines…</h1></div></main>
{:else if fatalError}
  <main class="fatal"><section class="panel"><p class="eyebrow">Storage unavailable</p><h1>FitProf could not open its database.</h1><p>{fatalError.message}</p><button on:click={() => location.reload()}>Try again</button></section></main>
{:else}
  {#key $router.pathname}
    {#if $router.name === 'routine-list'}
      <RoutineListView />
    {:else if $router.name === 'routine-editor'}
      <RoutineEditorView routineId={$router.params.routineId} />
    {:else if $router.name === 'routine-print'}
      <RoutinePrintView routineId={$router.params.routineId} mode={$router.params.mode} />
    {:else if $router.name === 'exercise-list'}
      <ExerciseListView />
    {:else if $router.name === 'exercise-new'}
      <ExerciseEditorView />
    {:else if $router.name === 'exercise-editor'}
      <ExerciseEditorView exerciseId={$router.params.exerciseId} />
    {:else if $router.name === 'playback'}
      <PlaybackView />
    {:else}
      <PlaceholderView title="Page not found" description="Use the navigation to return to FitProf." />
    {/if}
  {/key}

  <SettingsDialog bind:open={settingsOpen} onExport={requestExport} onImport={requestImport} />
  <DataDialog bind:open={dataDialogOpen} mode={dataDialogMode} />

  {#if updateAvailable}
    <aside class="update" role="status"><span>An update is ready.</span><button class="primary" on:click={updateApp}>Update FitProf</button><button class="ghost" on:click={() => (updateAvailable = false)}>Later</button></aside>
  {/if}
{/if}

<style>
  .loading-shell, .fatal { min-height: 100dvh; display: grid; place-content: center; padding: 2rem; }
  .loading-shell { grid-template-columns: auto auto; align-items: center; gap: 1.2rem; }
  .mark { width: 76px; aspect-ratio: 1; display: grid; place-items: center; border: 2px solid var(--accent); border-radius: 24px; color: var(--accent); font-size: 2.6rem; font-weight: 950; }
  .loading-shell p, .loading-shell h1 { margin: 0; }
  .fatal section { max-width: 40rem; padding: 2rem; }
  .fatal p { color: var(--muted); }
  .update { position: fixed; z-index: 40; right: 1rem; bottom: 1rem; display: flex; align-items: center; gap: .7rem; border: 1px solid var(--accent); border-radius: 16px; background: var(--panel); padding: .7rem; box-shadow: var(--shadow); }
  @media (max-width: 600px) { .update { left: 1rem; flex-wrap: wrap; } .update span { flex: 1 0 100%; } }
</style>
