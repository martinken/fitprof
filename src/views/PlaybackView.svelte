<script>
  import { getContext, onMount } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import AppShell from '../components/AppShell.svelte';
  import { catchUpSession, continueNoteSession, elapsedAt, navigateSession, pauseSession, phaseDurationMs, remainingSeconds, restartSession, resumeSession, routineProgress, routineTotalSeconds } from '../domain/playback.js';
  import { formatDuration } from '../domain/duration.js';
  import { createWakeLock } from '../services/wake-lock.js';
  import { assessSessionEnd } from '../services/session-service.js';
  import { formatBlockTypeTransition, formatTypeLabel } from '../domain/types.js';

  const { router, stores } = getContext(APP_CONTEXT);
  const sessionStore = stores.session;
  const wakeLock = createWakeLock();
  let session = $sessionStore.value;
  let now = Date.now();
  let timer;
  let completionError = '';

  $: item = session?.items[session.overallIndex] ?? null;
  $: nextItem = session?.items[session.overallIndex + 1] ?? null;
  $: blockTypeTransition = formatBlockTypeTransition(item?.blockType, nextItem?.blockType);
  $: secondsRemaining = session ? remainingSeconds(session, now) : 0;
  $: progress = session ? (phaseDurationMs(session) ? Math.min(1, elapsedAt(session, now) / phaseDurationMs(session)) : 1) : 0;
  $: overallProgress = session ? routineProgress(session, now) : 0;
  $: phaseLabel = session?.phase === 'rest' ? 'Rest' : session?.phase === 'note' ? 'Note' : session?.phase === 'complete' ? 'Complete' : 'Active';
  $: exerciseCount = session?.items.filter((candidate) => candidate.kind !== 'note').length ?? 0;
  $: nextItemLabel = nextItem?.kind === 'note' ? (nextItem.noteText || 'Note') : nextItem?.exerciseName ?? 'Routine complete';

  onMount(() => {
    if (!session) return;
    reconcile(true);
    timer = setInterval(() => { now = Date.now(); reconcile(); }, 200);
    const onVisibility = () => { now = Date.now(); reconcile(true); if (session?.running) wakeLock.acquire(); };
    const onKey = (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      if (event.code === 'Space') { event.preventDefault(); toggle(); }
      if (event.key === 'ArrowLeft') previous();
      if (event.key === 'ArrowRight') next();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onKey);
    if (session.running) wakeLock.acquire();
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKey);
      if (session?.running) {
        session = pauseSession(session, Date.now());
        stores.session.save(session).catch((error) => stores.notify(`Session checkpoint could not be saved: ${error.message}`, 'error'));
      }
      wakeLock.release();
    };
  });

  async function reconcile(forcePersist = false) {
    if (!session?.running) return;
    const before = `${session.overallIndex}:${session.phase}:${session.running}`;
    const caught = catchUpSession(session, now);
    const after = `${caught.overallIndex}:${caught.phase}:${caught.running}`;
    session = caught;
    if (!session.running) wakeLock.release();
    if (forcePersist || before !== after) await persistWithNotice();
  }

  async function persist() {
    if (!session) return;
    if (session.phase === 'complete' && session.mode === 'routine') {
      const completionReachedAt = session.completionReachedAt ?? new Date(now).toISOString();
      session = { ...session, completionReachedAt };
      try {
        const result = await stores.session.complete(session, completionReachedAt);
        session = result.session;
        completionError = '';
      } catch (error) {
        completionError = error.message || 'Run history could not be saved.';
        stores.notify('Routine completed, but run history could not be saved. Try again.', 'error');
      }
    } else {
      await stores.session.save(session);
    }
  }

  async function persistWithNotice() {
    try {
      await persist();
      return true;
    } catch (error) {
      stores.notify(`Session checkpoint could not be saved: ${error.message}`, 'error');
      return false;
    }
  }

  async function toggle() {
    if (!session || session.phase === 'complete') return;
    now = Date.now();
    session = session.phase === 'note'
      ? continueNoteSession(session, now)
      : session.running ? pauseSession(session, now) : resumeSession(session, now);
    if (session.running) wakeLock.acquire(); else wakeLock.release();
    await persistWithNotice();
  }

  async function previous() {
    if (!session || session.overallIndex === 0) return;
    session = navigateSession(session, -1); now = Date.now();
    if (session.running) wakeLock.acquire(); else wakeLock.release();
    await persistWithNotice();
  }

  async function next() {
    if (!session || session.phase === 'complete') return;
    now = Date.now(); session = navigateSession(session, 1, now);
    if (!session.running) wakeLock.release();
    await persistWithNotice();
  }

  async function back() {
    if (session?.running) session = pauseSession(session, Date.now());
    if (session && !(await persistWithNotice())) return;
    wakeLock.release();
    router.navigate(session?.routine.id ? `/routines/${encodeURIComponent(session.routine.id)}` : '/routines');
  }

  async function end() {
    const assessment = assessSessionEnd(session, Date.now());
    if (session?.phase !== 'complete') {
      const trackingMessage = session?.mode !== 'routine'
        ? 'This preview will not be added to run history.'
        : assessment.shouldRecord
          ? `You reached ${assessment.percentage}% of the routine, so this will count as a completed run.`
          : `You reached ${assessment.percentage}% of the routine. Runs count after 80%, so this will not be added to run history.`;
      if (!confirm(`End this session? ${trackingMessage}`)) return;
    }
    if (assessment.shouldRecord && !session.completionRecordedAt) {
      session = assessment.completedSession;
      now = Date.now();
      await persist();
      if (!session.completionRecordedAt) return;
    }
    await wakeLock.release();
    try {
      await stores.session.clear();
      router.navigate('/routines');
    } catch (error) { stores.notify(`Session could not be ended: ${error.message}`, 'error'); }
  }

  async function restart() {
    if (!session?.items.length) return;
    session = restartSession(session, Date.now());
    await persistWithNotice();
  }

  async function retryCompletion() {
    now = Date.now();
    await persist();
  }
</script>

<AppShell hideChrome fullBleed>
  {#if !session}
    <section class="no-session"><div class="orb">F</div><h1>No active session</h1><p>Choose a routine to start coaching.</p><button class="primary" on:click={() => router.navigate('/routines')}>Browse routines</button></section>
  {:else if session.phase === 'complete'}
    <section class="complete-view">
      <div class="complete-orbit"><span>✓</span></div>
      <p class="eyebrow">End of Routine</p><h1>{session.routine.name}</h1><p>You completed {exerciseCount} {exerciseCount === 1 ? 'exercise' : 'exercises'}.</p>
      {#if session.mode === 'routine' && session.runRecordId && !session.completionRecordedAt}
        <p class:error-text={Boolean(completionError)} class="save-status">{completionError || 'Saving run history…'}</p>
        {#if completionError}<button on:click={retryCompletion}>Retry saving run</button>{/if}
      {/if}
      <div class="row"><button disabled={session.mode === 'routine' && session.runRecordId && !session.completionRecordedAt} on:click={restart}>Review from start</button><button class="primary" disabled={session.mode === 'routine' && session.runRecordId && !session.completionRecordedAt} on:click={end}>Done</button></div>
    </section>
  {:else}
    <section class:resting={session.phase === 'rest'} class:noting={session.phase === 'note'} class="playback">
      <aside class="timer-panel">
        <header class="routine-banner">
          <button class="ghost back" on:click={back}>← Routine</button>
          <div><strong>{session.routine.name}</strong><span>{item.blockName}</span></div>
          <button class="icon ghost" aria-label="End session" on:click={end}>×</button>
        </header>

        <div class="timer-center">
          <div class="phase-status" aria-live="polite"><span class="status-dot"></span>{phaseLabel}{session.phase === 'note' ? ' · Timer paused' : session.running ? '' : ' · Paused'}</div>
          {#if session.phase === 'note'}
            <div class="note-pause"><strong>Note</strong><span>Timer paused</span></div>
          {:else}
            <div class="timer-ring" style={`--progress:${progress * 360}deg`}>
              <div class="timer-face"><strong>{formatDuration(secondsRemaining)}</strong><span>{session.phase === 'rest' ? 'until next exercise' : session.running ? 'remaining' : 'paused'}</span></div>
            </div>
          {/if}
          <div class="routine-progress"><div><span style={`width:${overallProgress * 100}%`}></span></div><small>{formatDuration(routineTotalSeconds(session))} routine</small></div>
        </div>
      </aside>

      <article class="coaching-panel">
        <div class="coaching-scroll">
          {#if item.kind === 'note'}
            <header class="exercise-head note-head"><p class="eyebrow">Block note</p><h1>Reminder</h1></header>
            <section class="cues" aria-label="Routine note"><p class="general-cue note-text">{item.noteText || 'This note is empty.'}</p></section>
          {:else}
            <header class="exercise-head"><p class="eyebrow">{formatTypeLabel(item.exerciseType)} · {session.phase === 'rest' ? 'recover' : 'exercise'}</p><h1>{item.exerciseName}</h1></header>
            <section class="cues" aria-label="Coaching cues">
              <p class="general-cue">{item.cues || 'Move with control and breathe steadily.'}</p>
              {#if item.extraCues}<p class="extra-cue">{item.extraCues}</p>{/if}
            </section>
          {/if}
        </div>
      </article>

      <footer class="controls-bar">
        <div class="up-next">{#if blockTypeTransition}<small>{blockTypeTransition}</small>{/if}<strong>{nextItemLabel}</strong></div>
        <div class="transport">
          <button class="round" disabled={session.overallIndex === 0} on:click={previous} aria-label="Previous item">‹</button>
          <button class:continue={session.phase === 'note'} class="pause" on:click={toggle} aria-label={session.phase === 'note' ? 'Continue after note' : session.running ? 'Pause session' : 'Resume session'}>{session.phase === 'note' ? 'Continue' : session.running ? 'Ⅱ' : '▶'}</button>
          <button class="round" on:click={next} aria-label="Next item">›</button>
        </div>
        <div class="bottom-meta">{#if item.kind === 'note'}<strong>Timer paused</strong>{:else}<strong>{formatDuration(item.activeSeconds)} <span>active</span> · {formatDuration(item.restSeconds)} <span>rest</span></strong>{/if}<small>{session.overallIndex + 1} / {session.items.length} items</small></div>
      </footer>
    </section>
  {/if}
</AppShell>

<style>
  :global(.app-frame.full-bleed .content) { height: 100dvh; }
  .no-session, .complete-view { min-height: 100dvh; display: grid; place-content: center; justify-items: center; gap: 1rem; padding: 2rem; text-align: center; }
  .no-session p, .complete-view p { margin: 0; color: var(--muted); }
  .complete-view .save-status.error-text { color: var(--danger); }
  .complete-view .eyebrow { font-size: 1.4rem; }
  .orb { width: 72px; height: 72px; display: grid; place-items: center; border: 2px solid var(--accent); border-radius: 24px; color: var(--accent); font-size: 2rem; font-weight: 900; }
  .complete-orbit { width: 150px; height: 150px; display: grid; place-items: center; border: 2px solid var(--accent); border-radius: 50%; box-shadow: 0 0 0 20px color-mix(in srgb, var(--accent) 8%, transparent); }
  .complete-orbit span { width: 82px; height: 82px; display: grid; place-items: center; border-radius: 50%; background: var(--accent); color: var(--accent-ink); font-size: 2rem; }
  .playback { --phase-color: var(--accent); width: 100%; height: 100dvh; display: grid; grid-template-columns: minmax(280px, 32%) minmax(0, 68%); grid-template-rows: minmax(0, 1fr) auto; background: radial-gradient(circle at 71% 10%, color-mix(in srgb, var(--phase-color) 9%, transparent), transparent 42%), var(--bg); overflow: hidden; }
  .playback.resting { --phase-color: var(--rest); }
  .playback.noting { --phase-color: var(--extra-cue); }
  .timer-panel, .coaching-panel { grid-row: 1; }
  .timer-panel { min-width: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); border-right: 1px solid var(--line); background: color-mix(in srgb, var(--panel) 90%, transparent); }
  .routine-banner { min-height: 82px; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .65rem; border-bottom: 1px solid var(--line); padding: .65rem .8rem; }
  .routine-banner .back { padding-inline: .7rem; }
  .routine-banner div { min-width: 0; display: grid; gap: .2rem; text-align: center; }
  .routine-banner strong, .routine-banner span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .routine-banner span { color: var(--muted); font-size: 1.4rem; }
  .timer-center { min-height: 0; display: grid; align-content: center; justify-items: center; gap: clamp(.6rem, 2vh, 1.2rem); padding: 1rem; }
  .phase-status { display: flex; align-items: center; gap: .45rem; color: var(--phase-color); font-size: 1.4rem; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; }
  .status-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--phase-color); box-shadow: 0 0 0 6px color-mix(in srgb, var(--phase-color) 12%, transparent); }
  .timer-ring { width: min(22vw, 250px); min-width: 190px; aspect-ratio: 1; display: grid; place-items: center; border-radius: 50%; background: conic-gradient(var(--phase-color) var(--progress), var(--line) 0); padding: 9px; box-shadow: 0 0 50px color-mix(in srgb, var(--phase-color) 9%, transparent); }
  .timer-face { width: 100%; height: 100%; display: grid; place-content: center; justify-items: center; border-radius: 50%; background: var(--panel); }
  .timer-face strong { color: var(--text); font-size: clamp(2.8rem, 6vw, 5.8rem); font-weight: 900; letter-spacing: -.07em; font-variant-numeric: tabular-nums; }
  .timer-face span { color: var(--muted); font-size: 1.4rem; text-transform: uppercase; letter-spacing: .08em; }
  .note-pause { width: min(22vw, 250px); min-width: 190px; aspect-ratio: 1; display: grid; place-content: center; justify-items: center; border: 2px solid var(--phase-color); border-radius: 50%; background: var(--panel); box-shadow: 0 0 50px color-mix(in srgb, var(--phase-color) 9%, transparent); }
  .note-pause strong { color: var(--phase-color); font-size: clamp(2.2rem, 4vw, 4rem); }
  .note-pause span { color: var(--muted); text-transform: uppercase; letter-spacing: .08em; }
  .routine-progress { width: min(250px, 84%); display: grid; grid-template-columns: 1fr auto; align-items: center; gap: .55rem; }
  .routine-progress > div { height: 4px; overflow: hidden; border-radius: 99px; background: var(--line); }
  .routine-progress > div span { display: block; height: 100%; background: var(--phase-color); }
  .routine-progress small { color: var(--muted); font-size: 1.4rem; white-space: nowrap; }
  .coaching-panel { min-width: 0; min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr); }
  .coaching-scroll { min-height: 0; overflow-y: auto; display: grid; align-content: start; padding: clamp(2rem, 5vw, 5rem) clamp(2rem, 5vw, 5rem) 2rem; }
  .exercise-head .eyebrow { color: var(--phase-color); font-size: 1.4rem; }
  .exercise-head h1 { max-width: 16ch; margin: .4rem 0 clamp(1.4rem, 4vh, 3rem); font-size: clamp(3rem, 7vw, 7.7rem); line-height: .94; letter-spacing: -.065em; }
  .cues { max-width: 52rem; }
  .general-cue { margin: 0; color: var(--text); font-size: clamp(1.35rem, 2.7vw, 2.6rem); line-height: 1.35; letter-spacing: -.025em; }
  .extra-cue { margin: clamp(1.5rem, 4vh, 3rem) 0 0; border-top: 1px solid var(--line); padding-top: clamp(1.2rem, 3vh, 2rem); color: var(--extra-cue); font-family: ui-serif, Georgia, serif; font-size: clamp(1.15rem, 2.1vw, 2rem); font-style: italic; line-height: 1.45; }
  .note-head .eyebrow, .note-text { color: var(--extra-cue); }
  .note-text { white-space: pre-wrap; font-family: ui-serif, Georgia, serif; font-size: clamp(1.5rem, 3vw, 3rem); }
  .controls-bar { grid-column: 1 / -1; grid-row: 2; min-height: 112px; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 1rem; border-top: 1px solid var(--line); background: color-mix(in srgb, var(--panel) 94%, transparent); padding: .8rem clamp(1rem, 2vw, 1.6rem) max(.8rem, env(safe-area-inset-bottom)); }
  .up-next, .bottom-meta { min-width: 0; display: grid; gap: .2rem; }
  .up-next small, .bottom-meta small, .bottom-meta span { color: var(--muted); font-size: 1.4rem; }
  .up-next strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 1.4rem }
  .transport { display: flex; align-items: center; gap: .7rem; }
  .round, .pause { display: grid; place-items: center; border-radius: 50%; padding: 0; }
  .round { width: 52px; height: 52px; font-size: 2rem; }
  .pause { width: 66px; height: 66px; border-color: var(--phase-color); background: var(--phase-color); color: var(--accent-ink); font-size: 1.45rem; }
  .pause.continue { width: auto; min-width: 116px; border-radius: 999px; padding: 0 1.1rem; font-size: 1rem; }
  .resting .pause { color: #250503; }
  .bottom-meta { justify-items: end; text-align: right; }
  .bottom-meta strong { white-space: nowrap; }

  @media (max-width: 700px), (orientation: portrait) {
    :global(.app-frame.full-bleed .content) { height: auto; }
    .playback { min-height: 100dvh; height: auto; grid-template-columns: 1fr; grid-template-rows: auto auto auto; overflow: visible; }
    .timer-panel, .coaching-panel, .controls-bar { grid-row: auto; }
    .timer-panel { min-height: 46dvh; border-right: 0; border-bottom: 1px solid var(--line); }
    .timer-ring { width: min(48vw, 220px); min-width: 160px; }
    .coaching-panel { min-height: 60dvh; }
    .coaching-scroll { overflow: visible; padding: 2rem 1.3rem; }
    .exercise-head h1 { font-size: clamp(2.8rem, 13vw, 5rem); }
    .controls-bar { position: sticky; bottom: 0; z-index: 10; grid-template-columns: 1fr auto; }
    .up-next { grid-column: 1 / -1; }
    .transport { order: 3; }
    .bottom-meta { justify-items: start; text-align: left; }
  }
</style>
