<script>
  import { getContext, onDestroy, onMount } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import { ROUTINE_TYPE_LABELS } from '../domain/constants.js';
  import { formatDuration } from '../domain/duration.js';
  import { buildPrintableRoutine } from '../domain/printable-routine.js';
  import { formatTypeLabel } from '../domain/types.js';

  export let routineId;
  export let mode = 'summary';

  const { repositories, router } = getContext(APP_CONTEXT);
  const query = new URLSearchParams(window.location.search);
  const includeTotals = query.get('totals') !== '0';
  const pageBreaks = query.get('pageBreaks') === '1';
  const preparedDate = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date());
  let status = 'loading';
  let documentModel = null;
  let error = null;

  function routineTypeLabel(value) { return ROUTINE_TYPE_LABELS[value] ?? formatTypeLabel(value); }

  onMount(async () => {
    document.body.classList.add('routine-print-preview');
    try {
      const graph = await repositories.routines.graph(routineId);
      if (!graph) { status = 'not-found'; return; }
      documentModel = buildPrintableRoutine(graph, { mode, includeTotals });
      status = 'ready';
    } catch (caught) {
      error = caught;
      status = 'error';
    }
  });

  onDestroy(() => document.body.classList.remove('routine-print-preview'));

  function backToRoutine() { router.navigate(`/routines/${encodeURIComponent(routineId)}`); }
  function printRoutine() { window.print(); }
</script>

<svelte:head><title>{documentModel ? `${documentModel.routine.name} — FitProf print preview` : 'FitProf print preview'}</title></svelte:head>

<main class="print-screen">
  <header class="preview-toolbar screen-only">
    <button class="ghost" on:click={backToRoutine}>← Back to routine</button>
    <div><strong>Print preview</strong><span>{mode === 'detailed' ? 'Detailed coaching plan' : 'Summary outline'}</span></div>
    <button class="primary" on:click={printRoutine} disabled={status !== 'ready'}>Print / Save PDF</button>
  </header>

  {#if status === 'loading'}
    <section class="preview-state"><p>Preparing printable routine…</p></section>
  {:else if status === 'not-found'}
    <section class="preview-state"><h1>Routine not found</h1><button on:click={() => router.navigate('/routines')}>Back to routines</button></section>
  {:else if status === 'error'}
    <section class="preview-state"><h1>Unable to prepare routine</h1><p>{error?.message}</p><button on:click={backToRoutine}>Back to routine</button></section>
  {:else}
    <article class="print-page">
      <header class="document-header">
        <div class="document-brand"><span aria-hidden="true">F<span class="brand-letter">p</span></span><strong>FitProf</strong></div>
        <p class="document-kind">{documentModel.mode === 'detailed' ? 'Detailed coaching plan' : 'Summary outline'}</p>
        <h1>{documentModel.routine.name}</h1>
        <div class="routine-meta">
        <span>{routineTypeLabel(documentModel.routine.routineType)}</span>
          <span>{documentModel.blockCount} {documentModel.blockCount === 1 ? 'block' : 'blocks'}</span>
          <span>{documentModel.exerciseCount} {documentModel.exerciseCount === 1 ? 'exercise' : 'exercises'}</span>
          {#if documentModel.noteCount}<span>{documentModel.noteCount} {documentModel.noteCount === 1 ? 'note' : 'notes'}</span>{/if}
          {#if documentModel.includeTotals}<span class="total-time">{formatDuration(documentModel.durationSeconds)} total</span>{/if}
        </div>
      </header>

      <div class="blocks">
        {#each documentModel.blocks as block, blockIndex (block.id)}
          <section class:new-print-page={pageBreaks && blockIndex > 0} class="print-block">
            <header class="block-header">
              <span class="block-number">{String(block.number).padStart(2, '0')}</span>
              <div><h2>{block.name}</h2><p>{formatTypeLabel(block.type)} · {block.exerciseCount} {block.exerciseCount === 1 ? 'exercise' : 'exercises'}{block.noteCount ? ` · ${block.noteCount} ${block.noteCount === 1 ? 'note' : 'notes'}` : ''}</p></div>
              {#if documentModel.includeTotals}<strong>{formatDuration(block.durationSeconds)}</strong>{/if}
            </header>

            <div class="block-items">
              {#each block.items as item (item.id)}
                {#if item.kind === 'note'}
                  <article class="note-item"><span>Note</span><p>{item.text || 'Empty note'}</p></article>
                {:else}
                  <article class:detailed={documentModel.mode === 'detailed'} class="exercise-item">
                    <div class="exercise-number">{item.blockNumber}</div>
                    <div class="exercise-main">
                      <div class="exercise-title"><h3>{item.name}</h3>{#if documentModel.mode === 'detailed'}<span>{formatTypeLabel(item.type)}</span>{/if}</div>
                      {#if documentModel.mode === 'detailed' && (item.cues || item.extraCues)}
                        <div class="coaching-cues">
                          {#if item.cues}<div class="general-cue"><strong>Exercise cue</strong><p>{item.cues}</p></div>{/if}
                          {#if item.extraCues}<div class="extra-cue"><strong>Routine cue</strong><p>{item.extraCues}</p></div>{/if}
                        </div>
                      {/if}
                    </div>
                    <div class="exercise-time"><span><b>{formatDuration(item.activeSeconds)}</b> active</span><span><b>{formatDuration(item.restSeconds)}</b> rest</span></div>
                  </article>
                {/if}
              {:else}
                <p class="empty-block">No exercises or notes</p>
              {/each}
            </div>
          </section>
        {/each}
      </div>

      <footer class="document-footer"><span>Prepared {preparedDate}</span><span>FitProf · Local coaching plan</span></footer>
    </article>
  {/if}
</main>

<style>
  :global(body.routine-print-preview) { overflow: auto; background: #e9ece9; }
  .print-screen { min-height: 100dvh; background: #e9ece9; color: #1c2420; font-family: Arial, Helvetica, sans-serif; }
  .preview-toolbar { position: sticky; z-index: 5; top: 0; min-height: 72px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 1rem; border-bottom: 1px solid #c8ceca; background: rgb(247 249 247 / 94%); padding: .75rem clamp(1rem, 3vw, 2rem); box-shadow: 0 5px 18px rgb(19 29 23 / 8%); backdrop-filter: blur(12px); }
  .preview-toolbar > div { display: grid; justify-items: center; gap: .15rem; }
  .preview-toolbar > div span { color: #667069; font-size: .76rem; }
  .preview-toolbar .ghost { border-color: #98a29b; background: transparent; color: #263129; }
  .preview-toolbar > button:last-child { justify-self: end; }
  .preview-state { min-height: calc(100dvh - 72px); display: grid; place-content: center; justify-items: center; gap: .8rem; padding: 2rem; color: #59645d; text-align: center; }
  .print-page { width: min(215.9mm, calc(100vw - 2rem)); min-height: 279.4mm; margin: 1.25rem auto 3rem; background: #fff; padding: 15mm 16mm 13mm; box-shadow: 0 10px 35px rgb(24 34 28 / 16%); color: #17201b; }
  .document-header { border-bottom: 2px solid #1f3328; padding-bottom: 8mm; }
  .document-brand { display: flex; align-items: center; gap: 7px; color: #294a37; font-size: 10pt; letter-spacing: .02em; }
  .document-brand > span { width: 25px; height: 25px; display: flex; align-items: center; justify-content: center; gap: .02em; border: 1.5px solid #3d704f; border-radius: 7px; font-weight: 900; line-height: 1; }
  .document-brand .brand-letter { font-size: .55em; line-height: 1; margin-left: -.04em; }
  .document-kind { margin: 8mm 0 1.5mm; color: #66736b; font-size: 8.5pt; font-weight: 800; letter-spacing: .13em; text-transform: uppercase; }
  .document-header h1 { margin: 0; color: #17201b; font-size: 27pt; line-height: 1.05; letter-spacing: -.035em; }
  .routine-meta { display: flex; flex-wrap: wrap; gap: 4mm 7mm; margin-top: 4mm; color: #566159; font-size: 9pt; }
  .routine-meta .total-time { color: #244d34; font-weight: 800; }
  .blocks { display: grid; gap: 9mm; padding-top: 9mm; }
  .print-block { break-inside: auto; }
  .print-block.new-print-page { break-before: page; page-break-before: always; }
  .block-header { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 4mm; border-bottom: 1px solid #9ca9a1; padding-bottom: 3mm; break-after: avoid-page; page-break-after: avoid; }
  .block-number { color: #39714e; font-size: 9pt; font-weight: 900; letter-spacing: .13em; }
  .block-header h2 { margin: 0; color: #17201b; font-size: 16pt; line-height: 1.1; }
  .block-header p { margin: 1mm 0 0; color: #68736c; font-size: 8.5pt; }
  .block-header > strong { color: #315c40; font-size: 10.5pt; font-variant-numeric: tabular-nums; }
  .block-items { display: grid; }
  .exercise-item { display: grid; grid-template-columns: 8mm minmax(0, 1fr) auto; gap: 3mm; border-bottom: 1px solid #dde2df; padding: 3.2mm 1mm; break-inside: avoid-page; page-break-inside: avoid; }
  .exercise-item.detailed { padding-top: 4mm; padding-bottom: 4mm; }
  .exercise-number { width: 6mm; height: 6mm; display: grid; place-items: center; border-radius: 50%; background: #e4eee7; color: #2e6543; font-size: 8pt; font-weight: 900; }
  .exercise-main { min-width: 0; }
  .exercise-title { display: flex; align-items: baseline; gap: 3mm; }
  .exercise-title h3 { margin: 0; color: #1a241e; font-size: 10.5pt; line-height: 1.25; }
  .exercise-title > span { color: #707a73; font-size: 7.5pt; text-transform: uppercase; }
  .exercise-time { display: grid; grid-template-columns: repeat(2, auto); align-content: start; gap: 4mm; color: #626d65; font-size: 7.8pt; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .exercise-time b { display: block; color: #23372b; font-size: 9.5pt; }
  .coaching-cues { display: grid; gap: 2.5mm; margin-top: 3mm; color: #313b35; font-size: 8.7pt; line-height: 1.45; }
  .coaching-cues strong { display: block; margin-bottom: .6mm; color: #667169; font-size: 6.8pt; letter-spacing: .09em; text-transform: uppercase; }
  .coaching-cues p { margin: 0; white-space: pre-wrap; }
  .extra-cue { border-left: 2px solid #a47c2d; padding-left: 3mm; color: #694f20; font-family: Georgia, 'Times New Roman', serif; font-style: italic; }
  .note-item { display: grid; grid-template-columns: 14mm minmax(0, 1fr); gap: 3mm; margin: 2.5mm 0; border: 1px solid #b8c0bb; border-radius: 2mm; background: #f1f3f1; padding: 3mm; break-inside: avoid-page; page-break-inside: avoid; }
  .note-item span { color: #5c675f; font-size: 7pt; font-weight: 900; letter-spacing: .11em; text-transform: uppercase; }
  .note-item p { margin: 0; font-size: 9pt; line-height: 1.4; white-space: pre-wrap; }
  .empty-block { margin: 3mm 0; color: #7b847e; font-size: 9pt; font-style: italic; }
  .document-footer { display: flex; justify-content: space-between; gap: 1rem; margin-top: 10mm; border-top: 1px solid #cdd3cf; padding-top: 3mm; color: #768079; font-size: 7pt; break-inside: avoid-page; page-break-inside: avoid; }

  @media (max-width: 700px), (orientation: portrait) {
    .preview-toolbar { grid-template-columns: auto minmax(0, 1fr) auto; padding: .65rem; }
    .preview-toolbar > div { display: none; }
    .print-page { width: 100%; min-height: calc(100dvh - 72px); margin: 0; padding: 8mm 6mm; box-shadow: none; }
    .exercise-time { gap: 2mm; }
  }

  @page { size: auto; margin: 0; background: #fff; }
  @media print {
    :global(html), :global(body.routine-print-preview) { min-height: auto; margin: 0; overflow: visible; background: #fff !important; }
    .screen-only { display: none !important; }
    .print-screen { min-height: auto; background: #fff; }
    .print-page {
      width: auto;
      min-height: auto;
      margin: 0;
      padding: 14mm 16mm;
      box-shadow: none;
      -webkit-box-decoration-break: clone;
      box-decoration-break: clone;
    }
    .document-header, .block-header, .exercise-item, .note-item, .extra-cue { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    /* Grid fragmentation is inconsistent in browser print engines. Normal
       block flow keeps items intact and makes forced block breaks reliable. */
    .blocks, .block-items { display: block; }
    .print-block + .print-block { margin-top: 7mm; }
    .print-block.new-print-page {
      margin-top: 0;
      page-break-before: always !important;
      break-before: page !important;
    }
    .coaching-cues p, .note-item p { widows: 3; orphans: 3; }
  }
</style>
