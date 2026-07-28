import { blockDuration, routineDuration } from './duration.js';

export const PRINT_MODES = ['summary', 'detailed'];

export function buildPrintableRoutine(graph, { mode = 'summary', includeTotals = true } = {}) {
  if (!graph?.routine || !Array.isArray(graph.blocks) || !Array.isArray(graph.items)) throw new Error('Routine data is unavailable.');
  if (!PRINT_MODES.includes(mode)) throw new Error('Choose a valid print format.');

  let routineExerciseNumber = 0;
  const blocks = graph.blocks.map((block, blockIndex) => {
    let blockExerciseNumber = 0;
    const items = graph.items
      .filter((item) => item.blockId === block.id)
      .map((item) => {
        if (item.kind === 'note') {
          return { kind: 'note', id: item.occurrenceId ?? item.itemId, text: item.noteText ?? '' };
        }
        blockExerciseNumber += 1;
        routineExerciseNumber += 1;
        return {
          kind: 'exercise',
          id: item.occurrenceId ?? item.itemId,
          blockNumber: blockExerciseNumber,
          routineNumber: routineExerciseNumber,
          name: item.exerciseName,
          type: item.exerciseType,
          activeSeconds: item.activeSeconds,
          restSeconds: item.restSeconds,
          ...(mode === 'detailed' ? { cues: item.cues ?? '', extraCues: item.extraCues ?? '' } : {})
        };
      });
    return {
      id: block.id,
      number: blockIndex + 1,
      name: block.name,
      type: block.type,
      exerciseCount: items.filter((item) => item.kind === 'exercise').length,
      noteCount: items.filter((item) => item.kind === 'note').length,
      ...(includeTotals ? { durationSeconds: blockDuration(graph.items, block.id) } : {}),
      items
    };
  });

  return {
    mode,
    includeTotals,
    routine: { ...graph.routine },
    exerciseCount: graph.items.filter((item) => item.kind !== 'note').length,
    noteCount: graph.items.filter((item) => item.kind === 'note').length,
    blockCount: blocks.length,
    ...(includeTotals ? { durationSeconds: routineDuration(graph.items) } : {}),
    blocks
  };
}
