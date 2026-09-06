<script>
  import { getContext } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';

  export let title = '';
  export let subtitle = '';
  export let fullBleed = false;
  export let hideChrome = false;

  const { router, openSettings, stores } = getContext(APP_CONTEXT);
  const toastStore = stores.toast;
  $: activePath = $router.pathname;
</script>

<div class:full-bleed={fullBleed} class="app-frame">
  {#if !hideChrome}
    <header class="topbar">
      <a use:router.link class="brand" href="/routines" aria-label="FitProf routines">
        <span class="brand-mark" aria-hidden="true">F<span class="brand-letter">p</span></span><span>FitProf</span>
      </a>
      {#if title}
        <div class="page-heading">
          <strong>{title}</strong>
          {#if subtitle}<span>{subtitle}</span>{/if}
        </div>
      {/if}
      <nav aria-label="Primary navigation">
        <a use:router.link class:active={activePath.startsWith('/routines')} href="/routines">Routines</a>
        <a use:router.link class:active={activePath.startsWith('/schedule')} href="/schedule">Schedule</a>
        <a use:router.link class:active={activePath.startsWith('/exercises')} href="/exercises">Exercises</a>
        <button class="ghost settings-button" on:click={openSettings} aria-label="Open settings">Settings</button>
      </nav>
    </header>
  {/if}

  <main class="content"><slot /></main>

  {#if !hideChrome}
    <footer class="mobile-nav" aria-label="Mobile navigation">
      <a use:router.link class:active={activePath.startsWith('/routines')} href="/routines">Routines</a>
      <a use:router.link class:active={activePath.startsWith('/schedule')} href="/schedule">Schedule</a>
      <a use:router.link class:active={activePath.startsWith('/exercises')} href="/exercises">Exercises</a>
      <button class="ghost" on:click={openSettings}>Settings</button>
    </footer>
  {/if}

  {#if $toastStore}
    <div class:error={$toastStore.tone === 'error'} class="toast" role="status">{$toastStore.message}</div>
  {/if}
</div>

<style>
  .app-frame { height: 100dvh; display: grid; grid-template-rows: auto minmax(0, 1fr); padding: clamp(.7rem, 1.8vw, 1.25rem); gap: 1rem; }
  .app-frame.full-bleed { padding: 0; gap: 0; }
  .topbar { min-height: 58px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 1rem; }
  .brand { justify-self: start; display: flex; align-items: center; gap: .7rem; text-decoration: none; font-size: 1.08rem; font-weight: 900; letter-spacing: -.02em; }
  .brand-mark { width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; gap: .02em; border: 1px solid var(--accent); border-radius: 11px; color: var(--accent); line-height: 1; }
  .brand-letter { font-size: .55em; line-height: 1; margin-left: -.04em; }
  .page-heading { min-width: 0; display: grid; justify-items: center; gap: .1rem; }
  .page-heading strong { max-width: 42vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .page-heading span { color: var(--muted); font-size: .75rem; }
  nav { justify-self: end; display: flex; align-items: center; gap: .2rem; }
  nav a { min-height: 44px; display: grid; place-items: center; padding: 0 .8rem; border-radius: 12px; color: var(--muted); text-decoration: none; font-weight: 750; }
  nav a.active { background: var(--selected); color: var(--text); }
  .settings-button { border-color: transparent; color: var(--muted); }
  .content { min-height: 0; }
  .mobile-nav { display: none; }
  .toast { position: fixed; z-index: 50; left: 50%; bottom: 1.25rem; transform: translateX(-50%); max-width: calc(100vw - 2rem); border: 1px solid var(--accent); border-radius: 14px; background: var(--raised); padding: .8rem 1rem; color: var(--text); box-shadow: var(--shadow); font-weight: 700; }
  .toast.error { border-color: var(--danger); }

  @media (max-width: 700px), (orientation: portrait) {
    .app-frame { min-height: 100dvh; height: auto; grid-template-rows: auto minmax(calc(100dvh - 150px), auto) auto; padding: .8rem .8rem 0; }
    .topbar { grid-template-columns: 1fr auto; position: sticky; top: 0; z-index: 10; background: var(--bg); }
    .page-heading { justify-items: end; }
    nav { display: none; }
    .content { min-height: 0; }
    .mobile-nav { position: sticky; bottom: 0; z-index: 20; display: grid; grid-template-columns: repeat(4, 1fr); gap: .4rem; border-top: 1px solid var(--line); background: color-mix(in srgb, var(--bg) 94%, transparent); padding: .55rem max(.4rem, env(safe-area-inset-right)) calc(.55rem + env(safe-area-inset-bottom)) max(.4rem, env(safe-area-inset-left)); backdrop-filter: blur(12px); }
    .mobile-nav a, .mobile-nav button { min-height: 48px; display: grid; place-items: center; border: 0; border-radius: 12px; background: transparent; color: var(--muted); text-decoration: none; font-weight: 750; }
    .mobile-nav .active { background: var(--selected); color: var(--text); }
    .toast { bottom: 5rem; }
  }
</style>
