import { createId } from './names.js';
import { prepareExercise } from './validation.js';

export function createExerciseCopyRecord(source, name, makeId = createId) {
  return prepareExercise({ ...source, name }, makeId());
}
