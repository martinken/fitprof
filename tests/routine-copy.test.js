import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoutineCopyRecords } from '../src/domain/routine-copy.js';

test('routine copies own their blocks and occurrences while sharing exercise ids', () => {
  const source = {
    routine: { id: 'routine-source', name: 'Original', normalizedName: 'original', routineType: 'strength' },
    blocks: [
      { id: 'block-source', routineId: 'routine-source', name: 'Main', normalizedName: 'main', type: 'standing', position: 0 }
    ],
    occurrences: [
      { id: 'occurrence-source', blockId: 'block-source', kind: 'exercise', exerciseId: 'exercise-shared', activeSeconds: 45, restSeconds: 15, extraCues: 'Slowly', position: 0 },
      { id: 'note-source', blockId: 'block-source', kind: 'note', text: 'Bring bands', position: 1 }
    ]
  };
  let nextId = 0;
  const copy = createRoutineCopyRecords(source, '  Independent   copy  ', () => `new-${++nextId}`);

  assert.equal(copy.routine.name, 'Independent copy');
  assert.equal(copy.routine.id, 'new-1');
  assert.equal(copy.blocks[0].id, 'new-2');
  assert.equal(copy.blocks[0].routineId, copy.routine.id);
  assert.equal(copy.occurrences[0].id, 'new-3');
  assert.equal(copy.occurrences[0].blockId, copy.blocks[0].id);
  assert.equal(copy.occurrences[0].exerciseId, source.occurrences[0].exerciseId);
  assert.equal(copy.occurrences[0].activeSeconds, 45);
  assert.equal(copy.occurrences[0].restSeconds, 15);
  assert.equal(copy.occurrences[1].id, 'new-4');
  assert.equal(copy.occurrences[1].text, 'Bring bands');
  assert.notStrictEqual(copy.blocks[0], source.blocks[0]);
  assert.notStrictEqual(copy.occurrences[0], source.occurrences[0]);

  copy.blocks[0].name = 'Changed copy';
  copy.occurrences[0].extraCues = 'Changed cue';
  assert.equal(source.blocks[0].name, 'Main');
  assert.equal(source.occurrences[0].extraCues, 'Slowly');
});

test('routine copy name uses routine validation', () => {
  const source = { routine: { routineType: 'yoga' }, blocks: [], occurrences: [] };
  assert.throws(() => createRoutineCopyRecords(source, '   ', () => 'new-id'), /Routine is invalid/);
});
