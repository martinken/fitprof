<script>
  import AppShell from '../components/AppShell.svelte';
  export let title;
  export let description;
</script>

<AppShell {title}>
  <section class="panel placeholder">
    <p class="eyebrow">FitProf</p>
    <h1>{title}</h1>
    <p>{description}</p>
  </section>
</AppShell>

<style>
  .placeholder { height: 100%; display: grid; place-content: center; justify-items: center; text-align: center; padding: 2rem; }
  .placeholder p:last-child { max-width: 40rem; color: var(--muted); line-height: 1.6; }
</style>
