import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackup, planExerciseImport, validateBackup } from '../src/domain/import-export.js';

const source = {
  exercises: [{ id: 'e1', name: ' Squat ', normalizedName: 'wrong', activeSeconds: 30, restSeconds: 10, cues: '', type: 'standing', ignored: true }],
  routines: [{ id: 'r1', name: 'Strength', normalizedName: 'strength', routineType: 'strength' }],
  blocks: [{ id: 'b1', routineId: 'r1', name: 'Main', normalizedName: 'main', type: 'standing', position: 0 }],
  occurrences: [{ id: 'o1', blockId: 'b1', exerciseId: 'e1', extraCues: '', position: 0 }]
};

test('backup schema omits settings/session and validates/canonicalizes known fields', () => {
  const backup = createBackup(source, '2025-01-01T00:00:00.000Z');
  assert.deepEqual(Object.keys(backup), ['schemaVersion', 'exportedAt', 'exercises', 'routines', 'blocks', 'occurrences']);
  const valid = validateBackup(backup);
  assert.equal(valid.exercises[0].name, 'Squat');
  assert.equal(valid.exercises[0].normalizedName, 'squat');
  assert.equal('ignored' in valid.exercises[0], false);
  assert.equal(valid.occurrences[0].activeSeconds, 30);
  assert.equal(valid.occurrences[0].restSeconds, 10);
});

test('full validation rejects missing references and duplicate names while repairing gapped positions', () => {
  const missing = createBackup(source);
  missing.occurrences[0] = { ...missing.occurrences[0], exerciseId: 'nope' };
  assert.throws(() => validateBackup(missing), /Backup is invalid/);
  const duplicate = createBackup({ ...source, exercises: [...source.exercises, { ...source.exercises[0], id: 'e2' }] });
  assert.throws(() => validateBackup(duplicate), /Backup is invalid/);
  const gapped = createBackup({
    ...source,
    blocks: [
      { ...source.blocks[0], id: 'b0', name: 'Warm Up', normalizedName: 'warm up', position: 0 },
      { ...source.blocks[0], id: 'b1', name: 'Balance', normalizedName: 'balance', position: 1 },
      { ...source.blocks[0], id: 'b2', name: 'Intervals', normalizedName: 'intervals', position: 2 },
      { ...source.blocks[0], id: 'b4', name: 'Core', normalizedName: 'core', position: 4 },
      { ...source.blocks[0], id: 'b5', name: 'Cool down', normalizedName: 'cool down', position: 5 }
    ]
  });
  const repaired = validateBackup(gapped);
  assert.deepEqual(repaired.blocks.map((block) => block.position), [0, 1, 2, 3, 4]);
});

test('exercise conflict strategies skip or overwrite while preserving local ids', () => {
  const local = [{ ...source.exercises[0], id: 'local', name: 'Squat', normalizedName: 'squat' }];
  const incoming = validateBackup(createBackup(source)).exercises;
  const skipped = planExerciseImport(local, incoming, 'skip');
  assert.deepEqual({ added: skipped.added, overwritten: skipped.overwritten, skipped: skipped.skipped }, { added: 0, overwritten: 0, skipped: 1 });
  const overwritten = planExerciseImport(local, incoming, 'overwrite');
  assert.equal(overwritten.records[0].id, 'local');
  assert.equal(overwritten.overwritten, 1);
});

test('new exercise imports use an injected id factory deterministically', () => {
  const incoming = validateBackup(createBackup(source)).exercises;
  const planned = planExerciseImport([], incoming, 'skip', () => 'new-id');
  assert.equal(planned.records[0].id, 'new-id');
});

test('backups accept and normalize matching custom exercise and block types', () => {
  const custom = createBackup({
    ...source,
    exercises: [{ ...source.exercises[0], type: '  Balance   Work ' }],
    blocks: [{ ...source.blocks[0], type: 'BALANCE WORK' }]
  });
  const validated = validateBackup(custom);
  assert.equal(validated.exercises[0].type, 'balance work');
  assert.equal(validated.blocks[0].type, 'balance work');
});

test('backups accept exercise and block type mismatches', () => {
  const mismatched = createBackup({ ...source, exercises: [{ ...source.exercises[0], type: 'back' }] });
  const validated = validateBackup(mismatched);
  assert.equal(validated.exercises[0].type, 'back');
  assert.equal(validated.blocks[0].type, 'standing');
});

test('version 3 backups round-trip occurrence timing and notes while older backups inherit exercise defaults', () => {
  const withNote = createBackup({
    ...source,
    occurrences: [
      { ...source.occurrences[0], kind: 'exercise', activeSeconds: 45, restSeconds: 15 },
      { id: 'n1', blockId: 'b1', kind: 'note', text: 'Bring bands', position: 1 }
    ]
  });
  const validated = validateBackup(withNote);
  assert.equal(validated.occurrences[0].activeSeconds, 45);
  assert.equal(validated.occurrences[0].restSeconds, 15);
  assert.deepEqual(validated.occurrences[1], { id: 'n1', blockId: 'b1', kind: 'note', text: 'Bring bands', position: 1 });

  const legacy = { ...createBackup(source), schemaVersion: 1 };
  legacy.occurrences = source.occurrences;
  const upgradedV1 = validateBackup(legacy).occurrences[0];
  assert.equal(upgradedV1.kind, 'exercise');
  assert.equal(upgradedV1.activeSeconds, 30);
  assert.equal(upgradedV1.restSeconds, 10);

  const version2 = { ...createBackup(source), schemaVersion: 2, occurrences: [{ ...source.occurrences[0], kind: 'exercise' }] };
  assert.equal(validateBackup(version2).occurrences[0].activeSeconds, 30);
});
