<script>
  import { getContext, tick } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import { applySettings } from '../app/stores.js';
  import { FONT_LABELS, FONTS, THEME_LABELS, THEMES, UI_SIZES } from '../domain/constants.js';

  export let open = false;
  export let onImport = () => {};
  export let onExport = () => {};
  export let pwaState = {};
  export let onInstall = () => {};
  export let onCheckForUpdate = () => {};
  export let onApplyUpdate = () => {};

  const { stores } = getContext(APP_CONTEXT);
  const settingsStore = stores.settings;
  const appVersion = import.meta.env.APP_VERSION;
  let dialog;
  let form = {};
  let previewing = false;

  $: if (open && dialog && !dialog.open) {
    form = { ...$settingsStore.value };
    previewing = true;
    tick().then(() => dialog.showModal());
  }
  $: if (previewing && form.uiSize && form.theme && form.font) applySettings(form);
  $: if (!open && dialog?.open) dialog.close();

  function close() {
    previewing = false;
    applySettings($settingsStore.value);
    open = false;
  }

  async function save() {
    try {
      await stores.settings.save(form);
      stores.notify('Settings saved.');
      close();
    } catch (error) {
      stores.notify(error.message, 'error');
    }
  }

  $: updateMessage = pwaState.updateAvailable
    ? 'A new version is ready to install.'
    : pwaState.updateStatus === 'checking'
      ? 'Checking for an update…'
      : pwaState.updateStatus === 'current'
        ? `Version ${appVersion} is up to date.`
        : pwaState.updateStatus === 'offline'
          ? 'Connect to the internet to check for updates.'
          : pwaState.updateStatus === 'error'
            ? 'FitProf could not check for updates. Try again when online.'
            : `Current version: ${appVersion}`;
</script>

<dialog bind:this={dialog} on:close={close} on:cancel={close} aria-labelledby="settings-title">
  <form method="dialog" on:submit|preventDefault={save} class="stack">
    <div class="spread">
      <div><p class="eyebrow">Preferences</p><h2 id="settings-title">Settings</h2></div>
      <button type="button" class="icon ghost" on:click={close} aria-label="Close settings">×</button>
    </div>

    <label>Interface size
      <select bind:value={form.uiSize}>
        {#each UI_SIZES as size}<option value={size}>{size[0].toUpperCase() + size.slice(1)}</option>{/each}
      </select>
    </label>
    <label>Theme
      <select bind:value={form.theme}>
        {#each THEMES as theme}<option value={theme}>{THEME_LABELS[theme]}</option>{/each}
      </select>
    </label>
    <label>Font
      <select bind:value={form.font}>
        {#each FONTS as font}<option value={font}>{FONT_LABELS[font]}</option>{/each}
      </select>
    </label>

    <section class="data-panel">
      <h3>Your data</h3>
      <p>FitProf stores data on this device. Export a backup before clearing browser data.</p>
      <div class="row">
        <button type="button" on:click={() => { close(); onExport(); }}>Export backup</button>
        <button type="button" on:click={() => { close(); onImport(); }}>Import data</button>
      </div>
    </section>

    <section class="app-panel">
      <h3>Install &amp; updates</h3>
      <p>{updateMessage}</p>
      <div class="row">
        {#if !pwaState.installed}<button type="button" on:click={() => { close(); onInstall(); }}>Install FitProf</button>{/if}
        {#if pwaState.updateAvailable}
          <button type="button" class="primary" on:click={onApplyUpdate}>Update now</button>
        {:else}
          <button type="button" disabled={pwaState.updateStatus === 'checking'} on:click={onCheckForUpdate}>{pwaState.updateStatus === 'checking' ? 'Checking…' : 'Check for updates'}</button>
        {/if}
      </div>
      {#if pwaState.installed}<small>Installed app</small>{/if}
    </section>

    <div class="actions">
      <button type="button" class="ghost" on:click={close}>Cancel</button>
      <button type="submit" class="primary">Save settings</button>
    </div>
  </form>
</dialog>

<style>
  h2, h3, p { margin-bottom: 0; }
  .data-panel, .app-panel { display: grid; gap: .75rem; border-top: 1px solid var(--line); padding-top: 1rem; }
  .data-panel p, .app-panel p { color: var(--muted); line-height: 1.5; }
  .app-panel small { color: var(--muted); font-weight: 700; }
  .row { flex-wrap: wrap; }
  .actions { display: flex; justify-content: flex-end; gap: .7rem; }
</style>
