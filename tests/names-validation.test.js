import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, normalizeName } from '../src/domain/names.js';
import { normalizeStoredSettings, prepareExercise, prepareRoutine, validateBlock, validateExercise, validateNote, validateOccurrence, validateRoutine, validateSettings } from '../src/domain/validation.js';
import { collectRoutineTypes, collectTypes, formatBlockTypeTransition, formatTypeLabel, groupExercisesForBlock, normalizeType, typesMatch } from '../src/domain/types.js';

test('names are trimmed, whitespace-collapsed, and normalized with en-US casing', () => {
  assert.equal(cleanName('  Slow   Squat\n Flow '), 'Slow Squat Flow');
  assert.equal(normalizeName('  SLOW  Squat '), 'slow squat');
});

test('exercise validation enforces durations, name, cues, and type', () => {
  const errors = validateExercise({ name: '', activeSeconds: -1, restSeconds: 2.2, cues: 'x'.repeat(4001), type: '' });
  assert.deepEqual(Object.keys(errors).sort(), ['activeSeconds', 'cues', 'name', 'restSeconds', 'type']);
  const exercise = prepareExercise({ name: '  Wall Sit ', activeSeconds: '30', restSeconds: 0, cues: '', type: 'sitting' }, 'id-1');
  assert.equal(exercise.normalizedName, 'wall sit');
  assert.equal(exercise.activeSeconds, 30);
});

test('custom types are accepted, normalized, formatted, and collected dynamically', () => {
  const exercise = prepareExercise({ name: 'Balance Reach', activeSeconds: 30, restSeconds: 10, cues: '', type: '  Balance   Work ' }, 'id-2');
  assert.equal(exercise.type, 'balance work');
  assert.equal(normalizeType('BALANCE   Work'), 'balance work');
  assert.equal(formatTypeLabel('balance work'), 'Balance work');
  assert.deepEqual(collectTypes([{ type: 'Standing' }, { type: 'balance work' }], [{ type: 'Floor' }, { type: 'standing' }]), ['balance work', 'floor', 'standing']);
});

test('block type transition labels appear only when the next type changes', () => {
  assert.equal(formatBlockTypeTransition('standing', 'floor'), 'Standing → Floor');
  assert.equal(formatBlockTypeTransition(' Balance  Work ', 'balance work'), '');
  assert.equal(formatBlockTypeTransition('standing', ''), '');
});

test('routine types accept built-ins and user-defined values', () => {
  assert.deepEqual(validateRoutine({ name: 'Intervals', routineType: 'hiit' }), {});
  assert.deepEqual(validateRoutine({ name: 'Intervals', routineType: '  mobility   flow ' }), {});
  assert.equal(prepareRoutine({ name: 'Intervals', routineType: '  Mobility   Flow ' }).routineType, 'mobility flow');
});

test('routine type catalog keeps built-ins and includes types used by routines', () => {
  assert.deepEqual(
    collectRoutineTypes([{ routineType: 'Mobility flow' }, { routineType: 'strength' }], ['yoga', 'strength']),
    ['mobility flow', 'strength', 'yoga']
  );
});

test('mixed is retired and exact type matching is used only for picker grouping', () => {
  assert.equal(typesMatch('standing', 'standing'), true);
  assert.equal(typesMatch('standing', 'back'), false);
  assert.equal(typesMatch(' Balance  Work ', 'balance work'), true);
  assert.equal(typesMatch('', ''), false);
  assert.ok(validateExercise({ name: 'Move', activeSeconds: 30, restSeconds: 10, cues: '', type: 'mixed' }).type);
  assert.ok(validateBlock({ name: 'Block', type: 'mixed' }).type);
  assert.deepEqual(collectTypes(['mixed', 'standing']), ['standing']);
});

test('exercise picker filtering keeps exact block-type matches ahead of other types', () => {
  const exercises = [
    { id: 'a', name: 'Chair Reach', normalizedName: 'chair reach', cues: 'Reach tall', type: 'sitting' },
    { id: 'b', name: 'Standing Reach', normalizedName: 'standing reach', cues: 'Reach overhead', type: 'standing' },
    { id: 'c', name: 'Bridge', normalizedName: 'bridge', cues: 'Lift hips', type: 'back' }
  ];
  const all = groupExercisesForBlock(exercises, 'standing');
  assert.deepEqual(all.matching.map((exercise) => exercise.id), ['b']);
  assert.deepEqual(all.other.map((exercise) => exercise.id), ['a', 'c']);
  const filtered = groupExercisesForBlock(exercises, 'standing', 'reach');
  assert.deepEqual(filtered.matching.map((exercise) => exercise.id), ['b']);
  assert.deepEqual(filtered.other.map((exercise) => exercise.id), ['a']);
});

test('removed or invalid stored themes fall back to the default theme', () => {
  assert.equal(normalizeStoredSettings({ uiSize: 'medium', theme: 'high-contrast', font: 'system-sans' }).theme, 'granite');
  assert.equal(normalizeStoredSettings({ uiSize: 'large', theme: 'sage', font: 'system-serif' }).theme, 'sage');
});

test('expanded offline font choices are valid settings', () => {
  for (const font of ['humanist-sans', 'geometric-sans', 'book-serif', 'slab-serif', 'monospace']) {
    assert.deepEqual(validateSettings({ uiSize: 'medium', theme: 'granite', font }), {});
  }
});

test('notes allow empty text while editing and enforce the cue-sized limit', () => {
  assert.deepEqual(validateNote({ blockId: 'block', text: '' }), {});
  assert.deepEqual(Object.keys(validateNote({ blockId: '', text: 'x'.repeat(4001) })).sort(), ['blockId', 'text']);
});

test('exercise occurrences require editable active and rest durations', () => {
  assert.deepEqual(validateOccurrence({ blockId: 'block', exerciseId: 'exercise', activeSeconds: 30, restSeconds: 10, extraCues: '' }), {});
  assert.deepEqual(
    Object.keys(validateOccurrence({ blockId: 'block', exerciseId: 'exercise', activeSeconds: -1, restSeconds: 2.5 })).sort(),
    ['activeSeconds', 'restSeconds']
  );
});
