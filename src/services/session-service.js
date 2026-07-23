import { createSession } from '../domain/playback.js';

export async function buildRoutineSession(repositories, routineId, { startIndex = 0, running = true, now = Date.now() } = {}) {
  const graph = await repositories.routines.graph(routineId);
  if (!graph) throw new Error('Routine was not found.');
  const exerciseItems = graph.items.filter((item) => item.kind !== 'note');
  if (!exerciseItems.length) throw new Error('Add at least one exercise before starting this routine.');
  const emptyBlocks = graph.blocks.filter((block) => !exerciseItems.some((item) => item.blockId === block.id));
  if (emptyBlocks.length) throw new Error(`Add an exercise to ${emptyBlocks.length === 1 ? `the “${emptyBlocks[0].name}” block` : `these blocks: ${emptyBlocks.map((block) => block.name).join(', ')}`} before starting.`);
  return createSession({ routine: graph.routine, items: graph.items, startIndex, running, now });
}

export function sessionIsActive(session) {
  return Boolean(session && session.phase !== 'complete');
}
