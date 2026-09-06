import { catchUpSession, createSession, routineProgress } from '../domain/playback.js';

export const RUN_COMPLETION_THRESHOLD = 0.8;

export async function buildRoutineSession(repositories, routineId, { startIndex = 0, running = true, now = Date.now(), mode = 'routine', scheduleEntryId = null } = {}) {
  const graph = await repositories.routines.graph(routineId);
  if (!graph) throw new Error('Routine was not found.');
  const exerciseItems = graph.items.filter((item) => item.kind !== 'note');
  if (!exerciseItems.length) throw new Error('Add at least one exercise before starting this routine.');
  const emptyBlocks = graph.blocks.filter((block) => !exerciseItems.some((item) => item.blockId === block.id));
  if (emptyBlocks.length) throw new Error(`Add an exercise to ${emptyBlocks.length === 1 ? `the “${emptyBlocks[0].name}” block` : `these blocks: ${emptyBlocks.map((block) => block.name).join(', ')}`} before starting.`);
  if (scheduleEntryId) {
    const entry = await repositories.schedule.get(scheduleEntryId);
    if (!entry || entry.routineId !== routineId) throw new Error('The scheduled routine is no longer available.');
  }
  return createSession({ routine: graph.routine, items: graph.items, startIndex, running, now, mode, scheduleEntryId });
}

export function sessionIsActive(session) {
  return Boolean(session && session.phase !== 'complete');
}

export function assessSessionEnd(session, now = Date.now()) {
  if (!session) return { progress: 0, percentage: 0, shouldRecord: false, completedSession: null };
  const current = session.running ? catchUpSession(session, now) : session;
  const progress = routineProgress(current, now);
  const percentage = Math.min(100, Math.max(0, Math.round(progress * 100)));
  const naturallyComplete = current.phase === 'complete';
  const qualifiesEarly = current.mode === 'routine' && !naturallyComplete && progress >= RUN_COMPLETION_THRESHOLD;
  const shouldRecord = current.mode === 'routine' && Boolean(current.runRecordId) && (naturallyComplete || qualifiesEarly);
  const completedSession = shouldRecord ? {
    ...current,
    phase: 'complete',
    running: false,
    phaseStartedAt: null,
    completionReason: qualifiesEarly ? 'ended-early' : 'finished',
    completionPercent: qualifiesEarly ? percentage : 100
  } : null;
  return { progress, percentage, shouldRecord, completedSession };
}
