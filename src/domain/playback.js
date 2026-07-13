export const PLAYBACK_PHASES = ['active', 'rest', 'complete'];

export function createSession({ routine, items, startIndex = 0, running = true, now = Date.now() }) {
  const safeIndex = Math.max(0, Math.min(startIndex, Math.max(0, items.length - 1)));
  const session = {
    key: 'active',
    routine: { id: routine.id, name: routine.name, routineType: routine.routineType },
    items: structuredClone(items),
    overallIndex: safeIndex,
    phase: items.length ? 'active' : 'complete',
    running: Boolean(running && items.length),
    phaseElapsedMs: 0,
    phaseStartedAt: running && items.length ? now : null
  };
  return catchUpSession(session, now);
}

export function phaseDurationMs(session) {
  if (session.phase === 'complete') return 0;
  const item = session.items[session.overallIndex];
  const seconds = session.phase === 'rest' ? item?.restSeconds : item?.activeSeconds;
  return Math.max(0, Number(seconds) || 0) * 1000;
}

export function elapsedAt(session, now = Date.now()) {
  if (!session.running || session.phaseStartedAt == null) return session.phaseElapsedMs;
  return session.phaseElapsedMs + Math.max(0, now - session.phaseStartedAt);
}

export function nextBoundary(session) {
  if (session.phase === 'complete') return { ...session, running: false, phaseStartedAt: null };
  const item = session.items[session.overallIndex];
  const hasNext = session.overallIndex < session.items.length - 1;
  if (session.phase === 'active' && item.restSeconds > 0 && hasNext) {
    return { ...session, phase: 'rest', phaseElapsedMs: 0 };
  }
  if (hasNext) {
    return { ...session, overallIndex: session.overallIndex + 1, phase: 'active', phaseElapsedMs: 0 };
  }
  return { ...session, phase: 'complete', running: false, phaseElapsedMs: 0, phaseStartedAt: null };
}

export function catchUpSession(input, now = Date.now()) {
  let session = { ...input };
  if (!session.running || session.phase === 'complete') return session;
  let elapsed = elapsedAt(session, now);
  let guard = session.items.length * 3 + 3;
  while (guard-- > 0 && session.phase !== 'complete') {
    const duration = phaseDurationMs(session);
    if (duration > elapsed && duration > 0) break;
    elapsed = duration > 0 ? elapsed - duration : elapsed;
    session = nextBoundary(session);
  }
  if (session.phase === 'complete') return session;
  return { ...session, phaseElapsedMs: elapsed, phaseStartedAt: now };
}

export function pauseSession(input, now = Date.now()) {
  const session = catchUpSession(input, now);
  if (!session.running) return session;
  return { ...session, running: false, phaseElapsedMs: elapsedAt(session, now), phaseStartedAt: null };
}

export function resumeSession(input, now = Date.now()) {
  if (input.running || input.phase === 'complete') return input;
  return catchUpSession({ ...input, running: true, phaseStartedAt: now }, now);
}

export function toggleSession(input, now = Date.now()) {
  return input.running ? pauseSession(input, now) : resumeSession(input, now);
}

export function navigateSession(input, direction, now = Date.now()) {
  if (input.phase === 'complete' && direction < 0 && input.items.length) {
    return { ...input, overallIndex: input.items.length - 1, phase: 'active', phaseElapsedMs: 0, phaseStartedAt: input.running ? now : null };
  }
  const target = input.overallIndex + direction;
  if (target < 0) return input;
  if (target >= input.items.length) return { ...input, phase: 'complete', running: false, phaseElapsedMs: 0, phaseStartedAt: null };
  return { ...input, overallIndex: target, phase: 'active', phaseElapsedMs: 0, phaseStartedAt: input.running ? now : null };
}

export function remainingSeconds(session, now = Date.now()) {
  return Math.max(0, Math.ceil((phaseDurationMs(session) - elapsedAt(session, now)) / 1000));
}

export function routineTotalSeconds(session) {
  return session.items.reduce((total, item, index) => total + item.activeSeconds + (index < session.items.length - 1 ? item.restSeconds : 0), 0);
}

export function routineElapsedSeconds(session, now = Date.now()) {
  if (session.phase === 'complete') return routineTotalSeconds(session);
  let total = 0;
  for (let index = 0; index < session.overallIndex; index += 1) {
    total += session.items[index].activeSeconds;
    if (index < session.items.length - 1) total += session.items[index].restSeconds;
  }
  const item = session.items[session.overallIndex];
  if (session.phase === 'rest') total += item.activeSeconds;
  total += Math.min(phaseDurationMs(session), elapsedAt(session, now)) / 1000;
  return total;
}

export function routineProgress(session, now = Date.now()) {
  const total = routineTotalSeconds(session);
  return total ? Math.min(1, routineElapsedSeconds(session, now) / total) : 1;
}
