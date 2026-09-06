import test from 'node:test';
import assert from 'node:assert/strict';
import { createExerciseCopyRecord } from '../src/domain/exercise-copy.js';

const source = {
  id: 'exercise-source',
  name: 'Side Plank',
  normalizedName: 'side plank',
  activeSeconds: 45,
  restSeconds: 15,
  cues: 'Keep the hips lifted.',
  type: 'core'
};

test('exercise copies get a new id and preserve reusable exercise details', () => {
  const copy = createExerciseCopyRecord(source, '  Left   Side Plank  ', () => 'exercise-copy');

  assert.deepEqual(copy, {
    id: 'exercise-copy',
    name: 'Left Side Plank',
    normalizedName: 'left side plank',
    activeSeconds: 45,
    restSeconds: 15,
    cues: 'Keep the hips lifted.',
    type: 'core'
  });
  assert.notEqual(copy.id, source.id);
  assert.equal(source.name, 'Side Plank');
});

test('exercise copy names use exercise validation', () => {
  assert.throws(() => createExerciseCopyRecord(source, '   ', () => 'exercise-copy'), /Exercise is invalid/);
});
