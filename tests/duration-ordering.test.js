import test from 'node:test';
import assert from 'node:assert/strict';
import { blockDuration, flattenRoutine, formatDuration, routineDuration } from '../src/domain/duration.js';
import { moveById, ordered, withSequentialPositions } from '../src/domain/ordering.js';

const items = [
  { blockId: 'a', activeSeconds: 30, restSeconds: 10 },
  { blockId: 'a', activeSeconds: 20, restSeconds: 5 },
  { blockId: 'b', activeSeconds: 40, restSeconds: 99 }
];

test('formatDuration uses M:SS below an hour and H:MM:SS at an hour', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(3661), '1:01:01');
});

test('final exercise rest is omitted and earlier block rest is retained', () => {
  assert.equal(routineDuration(items), 105);
  assert.equal(blockDuration(items, 'a'), 65);
  assert.equal(blockDuration(items, 'b'), 40);
});

test('ordering is deterministic and moving reindexes sequentially', () => {
  const source = [{ id: 'c', position: 9 }, { id: 'a', position: 2 }, { id: 'b', position: 4 }];
  assert.deepEqual(ordered(source).map((item) => item.id), ['a', 'b', 'c']);
  assert.deepEqual(withSequentialPositions(source).map((item) => item.position), [0, 1, 2]);
  assert.deepEqual(moveById(source, 'c', -1).map((item) => item.id), ['a', 'c', 'b']);
  assert.deepEqual(moveById(source, 'a', -1).map((item) => item.id), ['a', 'b', 'c']);
  assert.deepEqual(moveById(source, 'c', 1).map((item) => item.id), ['a', 'b', 'c']);
});

test('repeated exercises remain distinct occurrences in duration calculations', () => {
  const repeated = [{ blockId: 'a', exerciseId: 'same', activeSeconds: 10, restSeconds: 2 }, { blockId: 'a', exerciseId: 'same', activeSeconds: 10, restSeconds: 2 }];
  assert.equal(routineDuration(repeated), 22);
});

test('notes have no duration and do not make a preceding rest final', () => {
  const mixed = [
    { kind: 'exercise', blockId: 'a', activeSeconds: 10, restSeconds: 5 },
    { kind: 'note', blockId: 'a', noteText: 'Change equipment' },
    { kind: 'exercise', blockId: 'a', activeSeconds: 20, restSeconds: 99 },
    { kind: 'note', blockId: 'a', noteText: 'Clean up' }
  ];
  assert.equal(routineDuration(mixed), 35);
  assert.equal(blockDuration(mixed, 'a'), 35);
});

test('routine occurrences override exercise defaults and keep timing and cues when reordered', () => {
  const routine = { id: 'routine' };
  const blocks = [{ id: 'block', routineId: 'routine', position: 0, name: 'Main', type: 'standing' }];
  const exercises = [
    { id: 'first', name: 'Squat', type: 'standing', activeSeconds: 30, restSeconds: 10, cues: 'Stay tall' },
    { id: 'second', name: 'Reach', type: 'standing', activeSeconds: 20, restSeconds: 5, cues: 'Reach up' }
  ];
  const occurrences = [
    { id: 'one', blockId: 'block', exerciseId: 'first', activeSeconds: 45, restSeconds: 15, extraCues: 'Slow tempo', position: 0 },
    { id: 'two', blockId: 'block', exerciseId: 'second', activeSeconds: 25, restSeconds: 0, extraCues: 'Use support', position: 1 }
  ];

  const reordered = moveById(occurrences, 'two', -1);
  assert.deepEqual(
    reordered.map(({ id, activeSeconds, restSeconds, extraCues }) => ({ id, activeSeconds, restSeconds, extraCues })),
    [
      { id: 'two', activeSeconds: 25, restSeconds: 0, extraCues: 'Use support' },
      { id: 'one', activeSeconds: 45, restSeconds: 15, extraCues: 'Slow tempo' }
    ]
  );
  const flattened = flattenRoutine(routine, blocks, reordered, exercises);
  assert.deepEqual(flattened.map(({ activeSeconds, restSeconds }) => ({ activeSeconds, restSeconds })), [
    { activeSeconds: 25, restSeconds: 0 },
    { activeSeconds: 45, restSeconds: 15 }
  ]);
});
