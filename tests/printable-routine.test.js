import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrintableRoutine } from '../src/domain/printable-routine.js';

const graph = {
  routine: { id: 'routine', name: 'Monday Pilates', routineType: 'pilates' },
  blocks: [
    { id: 'warmup', name: 'Warm-up', type: 'warm-up', position: 0 },
    { id: 'main', name: 'Main work', type: 'standing', position: 1 }
  ],
  items: [
    { kind: 'exercise', occurrenceId: 'one', blockId: 'warmup', exerciseName: 'March', exerciseType: 'standing', activeSeconds: 30, restSeconds: 10, cues: 'Stand tall.', extraCues: 'Use the chair.' },
    { kind: 'note', occurrenceId: 'note', blockId: 'warmup', noteText: 'Collect bands.' },
    { kind: 'exercise', occurrenceId: 'two', blockId: 'main', exerciseName: 'Squat', exerciseType: 'standing', activeSeconds: 45, restSeconds: 15, cues: 'Knees track forward.', extraCues: '' }
  ]
};

test('summary print documents preserve block and item order without cues', () => {
  const document = buildPrintableRoutine(graph, { mode: 'summary' });
  assert.equal(document.routine.name, 'Monday Pilates');
  assert.equal(document.durationSeconds, 85);
  assert.equal(document.blocks[0].durationSeconds, 40);
  assert.deepEqual(document.blocks.map((block) => block.name), ['Warm-up', 'Main work']);
  assert.deepEqual(document.blocks[0].items.map((item) => item.kind), ['exercise', 'note']);
  assert.equal(document.blocks[0].items[0].activeSeconds, 30);
  assert.equal(document.blocks[0].items[0].restSeconds, 10);
  assert.equal('cues' in document.blocks[0].items[0], false);
  assert.equal('extraCues' in document.blocks[0].items[0], false);
});

test('detailed print documents include general and occurrence-specific cues', () => {
  const document = buildPrintableRoutine(graph, { mode: 'detailed' });
  const exercise = document.blocks[0].items[0];
  assert.equal(exercise.cues, 'Stand tall.');
  assert.equal(exercise.extraCues, 'Use the chair.');
  assert.equal(exercise.blockNumber, 1);
  assert.equal(document.blocks[1].items[0].routineNumber, 2);
});

test('print documents can omit calculated totals without omitting configured times', () => {
  const document = buildPrintableRoutine(graph, { includeTotals: false });
  assert.equal('durationSeconds' in document, false);
  assert.equal('durationSeconds' in document.blocks[0], false);
  assert.equal(document.blocks[0].items[0].activeSeconds, 30);
});

test('print document validation rejects unavailable data and unknown modes', () => {
  assert.throws(() => buildPrintableRoutine(null), /unavailable/);
  assert.throws(() => buildPrintableRoutine(graph, { mode: 'compact' }), /valid print format/);
});
