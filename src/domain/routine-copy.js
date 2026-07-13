import { createId } from './names.js';
import { prepareRoutine } from './validation.js';

export function createRoutineCopyRecords(source, name, makeId = createId) {
  const routine = prepareRoutine({ name, routineType: source.routine.routineType }, makeId());
  const blockIds = new Map();
  const blocks = source.blocks.map((block) => {
    const id = makeId();
    blockIds.set(block.id, id);
    return { ...block, id, routineId: routine.id };
  });
  const occurrences = source.occurrences.map((occurrence) => ({
    ...occurrence,
    id: makeId(),
    blockId: blockIds.get(occurrence.blockId)
  }));

  return { routine, blocks, occurrences };
}
