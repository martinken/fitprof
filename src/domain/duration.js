import { ordered } from './ordering.js';

export function formatDuration(totalSeconds = 0) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function flattenRoutine(routine, blocks = [], occurrences = [], exercises = []) {
  const exerciseMap = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  const occurrenceGroups = new Map();
  for (const occurrence of occurrences) {
    const group = occurrenceGroups.get(occurrence.blockId) ?? [];
    group.push(occurrence);
    occurrenceGroups.set(occurrence.blockId, group);
  }
  const items = [];
  for (const block of ordered(blocks.filter((candidate) => candidate.routineId === routine.id))) {
    for (const occurrence of ordered(occurrenceGroups.get(block.id) ?? [])) {
      if (occurrence.kind === 'note') {
        items.push({
          kind: 'note',
          itemId: occurrence.id,
          occurrenceId: occurrence.id,
          blockId: block.id,
          blockName: block.name,
          blockType: block.type,
          noteText: occurrence.text ?? ''
        });
        continue;
      }
      const exercise = exerciseMap.get(occurrence.exerciseId);
      if (!exercise) continue;
      items.push({
        kind: 'exercise',
        itemId: occurrence.id,
        occurrenceId: occurrence.id,
        blockId: block.id,
        blockName: block.name,
        blockType: block.type,
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        exerciseType: exercise.type,
        activeSeconds: occurrence.activeSeconds ?? exercise.activeSeconds,
        restSeconds: occurrence.restSeconds ?? exercise.restSeconds,
        cues: exercise.cues,
        extraCues: occurrence.extraCues ?? ''
      });
    }
  }
  return items;
}

export function itemDuration(items, index) {
  const item = items[index];
  if (!item || item.kind === 'note') return 0;
  const hasLaterExercise = items.slice(index + 1).some((candidate) => candidate.kind !== 'note');
  return item.activeSeconds + (hasLaterExercise ? item.restSeconds : 0);
}

export function routineDuration(items = []) {
  return items.reduce((total, _item, index) => total + itemDuration(items, index), 0);
}

export function blockDuration(items = [], blockId) {
  return items.reduce((total, item, index) => total + (item.blockId === blockId ? itemDuration(items, index) : 0), 0);
}
