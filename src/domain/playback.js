import { createId } from './names.js';
import { dateKeyFromDate } from './calendar.js';

export const PLAYBACK_PHASES = ['active', 'rest', 'note', 'complete'];

function isNote(item) {
  return item?.kind === 'note';
}

function phaseForItem(item) {
  return isNote(item) ? 'note' : 'active';
}

function hasLaterExercise(items, index) {
  return items.slice(index + 1).some((item) => !isNote(item));
}

export function createSession({ routine, items, startIndex = 0, running = true, now = Date.now(), mode = 'routine', scheduleEntryId = null, idFactory = createId }) {
  const safeIndex = Math.max(0, Math.min(startIndex, Math.max(0, items.length - 1)));
  const startedAt = new Date(now);
  const tracked = mode === 'routine';
  const session = {
    key: 'active',
    id: idFactory(),
    mode: tracked ? 'routine' : 'preview',
    startedAt: startedAt.toISOString(),
    dateKey: dateKeyFromDate(startedAt),
    runRecordId: tracked ? idFactory() : null,
    scheduleEntryId: tracked ? scheduleEntryId : null,
    routine: { id: routine.id, name: routine.name, routineType: routine.routineType },
    items: structuredClone(items),
    overallIndex: safeIndex,
    phase: items.length ? phaseForItem(items[safeIndex]) : 'complete',
    running: Boolean(running && items.length && !isNote(items[safeIndex])),
    phaseElapsedMs: 0,
    phaseStartedAt: running && items.length && !isNote(items[safeIndex]) ? now : null
  };
  return catchUpSession(session, now);
}

export function phaseDurationMs(session) {
  if (session.phase === 'complete' || session.phase === 'note') return 0;
  const item = session.items[session.overallIndex];
  const seconds = session.phase === 'rest' ? item?.restSeconds : item?.activeSeconds;
  return Math.max(0, Number(seconds) || 0) * 1000;
}

export function elapsedAt(session, now = Date.now()) {
  if (!session.running || session.phaseStartedAt == null) return session.phaseElapsedMs;
  return session.phaseElapsedMs + Math.max(0, now - session.phaseStartedAt);
}

export function nextBoundary(session) {
  if (session.phase === 'complete' || session.phase === 'note') return { ...session, running: false, phaseStartedAt: null };
  const item = session.items[session.overallIndex];
  const hasNextItem = session.overallIndex < session.items.length - 1;
  if (session.phase === 'active' && item.restSeconds > 0 && hasLaterExercise(session.items, session.overallIndex)) {
    return { ...session, phase: 'rest', phaseElapsedMs: 0 };
  }
  if (hasNextItem) {
    const overallIndex = session.overallIndex + 1;
    const phase = phaseForItem(session.items[overallIndex]);
    return {
      ...session,
      overallIndex,
      phase,
      running: phase === 'note' ? false : session.running,
      phaseElapsedMs: 0,
      phaseStartedAt: phase === 'note' ? null : session.phaseStartedAt
    };
  }
  return { ...session, phase: 'complete', running: false, phaseElapsedMs: 0, phaseStartedAt: null };
}

export function catchUpSession(input, now = Date.now()) {
  let session = { ...input };
  if (!session.running || session.phase === 'complete') return session;
  let elapsed = elapsedAt(session, now);
  let guard = session.items.length * 3 + 3;
  while (guard-- > 0 && session.running && session.phase !== 'complete') {
    const duration = phaseDurationMs(session);
    if (duration > elapsed && duration > 0) break;
    elapsed = duration > 0 ? elapsed - duration : elapsed;
    session = nextBoundary(session);
  }
  if (session.phase === 'complete') {
    return {
      ...session,
      completionReachedAt: session.completionReachedAt ?? new Date(now - elapsed).toISOString()
    };
  }
  if (!session.running) return session;
  return { ...session, phaseElapsedMs: elapsed, phaseStartedAt: now };
}

export function pauseSession(input, now = Date.now()) {
  const session = catchUpSession(input, now);
  if (!session.running) return session;
  return { ...session, running: false, phaseElapsedMs: elapsedAt(session, now), phaseStartedAt: null };
}

export function resumeSession(input, now = Date.now()) {
  if (input.running || input.phase === 'complete' || input.phase === 'note') return input;
  return catchUpSession({ ...input, running: true, phaseStartedAt: now }, now);
}

export function restartSession(input, now = Date.now(), idFactory = createId) {
  if (!input?.items?.length) return input;
  const startedAt = new Date(now);
  const firstPhase = phaseForItem(input.items[0]);
  const tracked = input.mode === 'routine';
  const { completionReachedAt, completionRecordedAt, ...rest } = input;
  return {
    ...rest,
    id: idFactory(),
    startedAt: startedAt.toISOString(),
    dateKey: dateKeyFromDate(startedAt),
    runRecordId: tracked ? idFactory() : null,
    overallIndex: 0,
    phase: firstPhase,
    running: false,
    phaseElapsedMs: 0,
    phaseStartedAt: null
  };
}

export function toggleSession(input, now = Date.now()) {
  if (input.phase === 'note') return continueNoteSession(input, now);
  return input.running ? pauseSession(input, now) : resumeSession(input, now);
}

export function navigateSession(input, direction, now = Date.now()) {
  if (input.phase === 'complete' && direction < 0 && input.items.length) {
    const overallIndex = input.items.length - 1;
    const phase = phaseForItem(input.items[overallIndex]);
    return { ...input, overallIndex, phase, running: false, phaseElapsedMs: 0, phaseStartedAt: null };
  }
  const target = input.overallIndex + direction;
  if (target < 0) return input;
  if (target >= input.items.length) return { ...input, phase: 'complete', running: false, phaseElapsedMs: 0, phaseStartedAt: null };
  const phase = phaseForItem(input.items[target]);
  const running = phase === 'note' ? false : input.running;
  return { ...input, overallIndex: target, phase, running, phaseElapsedMs: 0, phaseStartedAt: running ? now : null };
}

export function continueNoteSession(input, now = Date.now()) {
  if (input.phase !== 'note') return input;
  const target = input.overallIndex + 1;
  if (target >= input.items.length) return { ...input, phase: 'complete', running: false, phaseElapsedMs: 0, phaseStartedAt: null };
  const phase = phaseForItem(input.items[target]);
  const running = phase !== 'note';
  return { ...input, overallIndex: target, phase, running, phaseElapsedMs: 0, phaseStartedAt: running ? now : null };
}

export function remainingSeconds(session, now = Date.now()) {
  return Math.max(0, Math.ceil((phaseDurationMs(session) - elapsedAt(session, now)) / 1000));
}

export function routineTotalSeconds(session) {
  return session.items.reduce((total, item, index) => {
    if (isNote(item)) return total;
    return total + item.activeSeconds + (hasLaterExercise(session.items, index) ? item.restSeconds : 0);
  }, 0);
}

export function routineElapsedSeconds(session, now = Date.now()) {
  if (session.phase === 'complete') return routineTotalSeconds(session);
  let total = 0;
  for (let index = 0; index < session.overallIndex; index += 1) {
    const previous = session.items[index];
    if (isNote(previous)) continue;
    total += previous.activeSeconds;
    if (hasLaterExercise(session.items, index)) total += previous.restSeconds;
  }
  const item = session.items[session.overallIndex];
  if (!isNote(item)) {
    if (session.phase === 'rest') total += item.activeSeconds;
    total += Math.min(phaseDurationMs(session), elapsedAt(session, now)) / 1000;
  }
  return total;
}

export function routineProgress(session, now = Date.now()) {
  const total = routineTotalSeconds(session);
  return total ? Math.min(1, routineElapsedSeconds(session, now) / total) : 1;
}
