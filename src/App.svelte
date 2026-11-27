<script>
  import { onDestroy, onMount, setContext } from 'svelte';
  import { registerSW } from 'virtual:pwa-register';
  import { APP_CONTEXT } from './app/context.js';
  import { createRouter } from './app/router.js';
  import { applySettings, createAppStores } from './app/stores.js';
  import { db } from './data/database.js';
  import { createRepositories } from './data/repositories.js';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import DataDialog from './components/DataDialog.svelte';
  import PwaInstallDialog from './components/PwaInstallDialog.svelte';
  import PlaceholderView from './views/PlaceholderView.svelte';
  import ExerciseListView from './views/ExerciseListView.svelte';
  import ExerciseEditorView from './views/ExerciseEditorView.svelte';
  import RoutineListView from './views/RoutineListView.svelte';
  import RoutineEditorView from './views/RoutineEditorView.svelte';
  import RoutinePrintView from './views/RoutinePrintView.svelte';
  import PlaybackView from './views/PlaybackView.svelte';
  import ScheduleView from './views/ScheduleView.svelte';
  import { createPwaService } from './services/pwa-service.js';

  const repositories = createRepositories(db);
  const router = createRouter();
  const stores = createAppStores(repositories);
  const sessionStore = stores.session;
  const pwaService = createPwaService({
    registerSW,
    appName: 'FitProf',
    appVersion: import.meta.env.APP_VERSION,
    appBuildId: import.meta.env.APP_BUILD_ID
  });
  let settingsOpen = false;
  let initialized = false;
  let fatalError = null;
  let updatePromptDismissed = false;
  let installPromptDismissed = false;
  let installInstructionsOpen = false;
  let installInstructionPlatform = 'other';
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
      pwaService.start({
        onOfflineReady() { stores.notify('FitProf is ready to work offline.'); },
        onUpdateReady() { updatePromptDismissed = false; }
      });
    } catch (error) {
      fatalError = error;
    } finally {
      initialized = true;
    }
  });

  onDestroy(() => pwaService.stop());

  function requestExport() { dataDialogMode = 'export'; dataDialogOpen = true; }
  function requestImport() { dataDialogMode = 'import'; dataDialogOpen = true; }
  async function updateApp() {
    if ($sessionStore.value && $sessionStore.value.phase !== 'complete') {
      stores.notify('Finish or end the active session before updating.', 'error');
      return;
    }
    const applied = await pwaService.applyUpdate();
    if (!applied) stores.notify('The update could not be activated. Open update diagnostics for details.', 'error');
  }
  async function checkForUpdates() {
    const result = await pwaService.checkForUpdate({ force: true });
    if (result === 'ready') stores.notify('A FitProf update is ready to install.');
    else if (result === 'current') stores.notify('FitProf is up to date.');
    else if (result === 'offline') stores.notify('Connect to the internet to check for updates.', 'error');
    else if (result === 'skipped') stores.notify('FitProf checked recently.');
    else stores.notify('The update check failed. Open update diagnostics for the reason.', 'error');
  }
  async function installApp() {
    const result = await pwaService.install();
    if (result.status === 'instructions') {
      installInstructionPlatform = result.platform;
      installInstructionsOpen = true;
    } else if (result.status === 'dismissed') {
      installPromptDismissed = true;
    }
  }
</script>

{#if !initialized}
  <main class="loading-shell" aria-busy="true"><div class="mark" aria-hidden="true">F<span class="mark-letter">p</span></div><div><p class="eyebrow">FitProf</p><h1>Preparing your routines…</h1></div></main>
{:else if fatalError}
  <main class="fatal"><section class="panel"><p class="eyebrow">Storage unavailable</p><h1>FitProf could not open its database.</h1><p>{fatalError.message}</p><button on:click={() => location.reload()}>Try again</button></section></main>
{:else}
  {#key $router.pathname}
    {#if $router.name === 'schedule'}
      <ScheduleView />
    {:else if $router.name === 'schedule-month'}
      <ScheduleView monthKey={$router.params.monthKey} />
    {:else if $router.name === 'schedule-day'}
      <ScheduleView monthKey={$router.params.dateKey.slice(0, 7)} dateKey={$router.params.dateKey} />
    {:else if $router.name === 'routine-list'}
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

  <SettingsDialog bind:open={settingsOpen} onExport={requestExport} onImport={requestImport} pwaState={$pwaService} onInstall={installApp} onCheckForUpdate={checkForUpdates} onApplyUpdate={updateApp} />
  <DataDialog bind:open={dataDialogOpen} mode={dataDialogMode} />
  <PwaInstallDialog bind:open={installInstructionsOpen} platform={installInstructionPlatform} />

  {#if $pwaService.updateAvailable && !updatePromptDismissed}
    <aside class="pwa-prompt" role="status"><span>A FitProf update is ready.</span><button class="primary" on:click={updateApp}>Update now</button><button class="ghost" on:click={() => (updatePromptDismissed = true)}>Later</button></aside>
  {:else if !$pwaService.installed && !installPromptDismissed}
    <aside class="pwa-prompt" role="status"><span>Install FitProf for quick access and offline use.</span><button class="primary" on:click={installApp}>Install FitProf</button><button class="ghost" on:click={() => (installPromptDismissed = true)}>Not now</button></aside>
  {/if}
{/if}

<style>
  .loading-shell, .fatal { min-height: 100dvh; display: grid; place-content: center; padding: 2rem; }
  .loading-shell { grid-template-columns: auto auto; align-items: center; gap: 1.2rem; }
  .mark { width: 76px; aspect-ratio: 1; display: flex; align-items: center; justify-content: center; gap: .02em; border: 2px solid var(--accent); border-radius: 24px; color: var(--accent); font-size: 2.6rem; line-height: 1; font-weight: 950; }
  .mark-letter { font-size: .55em; line-height: 1; margin-left: -.04em; }
  .loading-shell p, .loading-shell h1 { margin: 0; }
  .fatal section { max-width: 40rem; padding: 2rem; }
  .fatal p { color: var(--muted); }
  .pwa-prompt { position: fixed; z-index: 40; right: 1rem; bottom: 1rem; display: flex; align-items: center; gap: .7rem; border: 1px solid var(--accent); border-radius: 16px; background: var(--panel); padding: .7rem; box-shadow: var(--shadow); }
  @media (max-width: 600px) { .pwa-prompt { left: 1rem; flex-wrap: wrap; } .pwa-prompt span { flex: 1 0 100%; } }
</style>
