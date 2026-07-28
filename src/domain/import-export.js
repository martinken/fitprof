import { createId, cleanName, normalizeName } from './names.js';
import { ordered } from './ordering.js';
import {
  prepareExercise,
  prepareRoutine,
  validateBlock,
  validateNote,
  validateOccurrence,
  ValidationError
} from './validation.js';
import { normalizeType } from './types.js';

export const EXPORT_SCHEMA_VERSION = 3;
const SUPPORTED_SCHEMA_VERSIONS = [1, 2, EXPORT_SCHEMA_VERSION];

function requireArray(value, name) {
  if (!Array.isArray(value)) throw new ValidationError('Backup is invalid.', { import: `“${name}” must be an array.` });
  return value;
}

function requireId(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new ValidationError('Backup is invalid.', { import: `${label} has a missing or invalid id.` });
  return value;
}

function assertUnique(values, label) {
  const seen = new Set();
  for (const value of values) {
    if (seen.has(value)) throw new ValidationError('Backup is invalid.', { import: `${label} must be unique.` });
    seen.add(value);
  }
}

function validPosition(value) {
  return Number.isInteger(value) && value >= 0;
}

function assertContiguous(items, parentKey, label) {
  const groups = new Map();
  for (const item of items) {
    const group = groups.get(item[parentKey]) ?? [];
    group.push(item.position);
    groups.set(item[parentKey], group);
  }
  for (const positions of groups.values()) {
    positions.sort((a, b) => a - b);
    if (positions.some((position, index) => position !== index)) throw new ValidationError('Backup is invalid.', { import: `${label} must be contiguously ordered from zero.` });
  }
}

export function validateBackup(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError('Backup is invalid.', { import: 'The file must contain a JSON object.' });
  if (!SUPPORTED_SCHEMA_VERSIONS.includes(input.schemaVersion)) throw new ValidationError('Backup is not supported.', { import: `Expected schema version 1, 2, or ${EXPORT_SCHEMA_VERSION}.` });

  const rawExercises = requireArray(input.exercises, 'exercises');
  const rawRoutines = requireArray(input.routines, 'routines');
  const rawBlocks = requireArray(input.blocks, 'blocks');
  const rawOccurrences = requireArray(input.occurrences, 'occurrences');

  const exercises = rawExercises.map((item, index) => prepareExercise(item, requireId(item?.id, `Exercise ${index + 1}`)));
  const exerciseMap = new Map(exercises.map((item) => [item.id, item]));
  const routines = rawRoutines.map((item, index) => prepareRoutine(item, requireId(item?.id, `Routine ${index + 1}`)));
  const blocks = rawBlocks.map((item, index) => {
    const id = requireId(item?.id, `Block ${index + 1}`);
    const routineId = requireId(item?.routineId, `Block ${index + 1} routine`);
    const errors = validateBlock(item);
    if (!validPosition(item?.position)) errors.position = 'Position must be a non-negative whole number.';
    if (Object.keys(errors).length) throw new ValidationError(`Block ${index + 1} is invalid.`, errors);
    const name = cleanName(item.name);
    return { id, routineId, name, normalizedName: normalizeName(name), type: normalizeType(item.type), position: item.position };
  });
  const occurrences = rawOccurrences.map((item, index) => {
    const id = requireId(item?.id, `Occurrence ${index + 1}`);
    const blockId = requireId(item?.blockId, `Occurrence ${index + 1} block`);
    const kind = input.schemaVersion === 1 ? 'exercise' : item?.kind;
    if (kind === 'note') {
      const errors = validateNote({ ...item, blockId });
      if (!validPosition(item?.position)) errors.position = 'Position must be a non-negative whole number.';
      if (Object.keys(errors).length) throw new ValidationError(`Note ${index + 1} is invalid.`, errors);
      return { id, blockId, kind: 'note', text: String(item.text ?? ''), position: item.position };
    }
    if (kind !== 'exercise') throw new ValidationError(`Occurrence ${index + 1} is invalid.`, { kind: 'Kind must be exercise or note.' });
    const exerciseId = requireId(item?.exerciseId, `Occurrence ${index + 1} exercise`);
    const exercise = exerciseMap.get(exerciseId);
    const activeSeconds = item.activeSeconds ?? (input.schemaVersion < 3 ? exercise?.activeSeconds : undefined);
    const restSeconds = item.restSeconds ?? (input.schemaVersion < 3 ? exercise?.restSeconds : undefined);
    const errors = validateOccurrence({ ...item, blockId, exerciseId, activeSeconds, restSeconds });
    if (!validPosition(item?.position)) errors.position = 'Position must be a non-negative whole number.';
    if (Object.keys(errors).length) throw new ValidationError(`Occurrence ${index + 1} is invalid.`, errors);
    return {
      id,
      blockId,
      kind: 'exercise',
      exerciseId,
      activeSeconds: Number(activeSeconds),
      restSeconds: Number(restSeconds),
      extraCues: String(item.extraCues ?? ''),
      position: item.position
    };
  });

  assertUnique(exercises.map((item) => item.id), 'Exercise ids');
  assertUnique(exercises.map((item) => item.normalizedName), 'Exercise names');
  assertUnique(routines.map((item) => item.id), 'Routine ids');
  assertUnique(routines.map((item) => item.normalizedName), 'Routine names');
  assertUnique(blocks.map((item) => item.id), 'Block ids');
  assertUnique(blocks.map((item) => `${item.routineId}\0${item.normalizedName}`), 'Block names within each routine');
  assertUnique(blocks.map((item) => `${item.routineId}\0${item.position}`), 'Block positions within each routine');
  assertUnique(occurrences.map((item) => item.id), 'Occurrence ids');
  assertUnique(occurrences.map((item) => `${item.blockId}\0${item.position}`), 'Item positions within each block');
  assertContiguous(blocks, 'routineId', 'Blocks');
  assertContiguous(occurrences, 'blockId', 'Items within blocks');

  const routineIds = new Set(routines.map((item) => item.id));
  const blockMap = new Map(blocks.map((item) => [item.id, item]));
  for (const block of blocks) if (!routineIds.has(block.routineId)) throw new ValidationError('Backup is invalid.', { import: `Block “${block.name}” references a missing routine.` });
  for (const occurrence of occurrences) {
    const block = blockMap.get(occurrence.blockId);
    const exercise = occurrence.kind === 'exercise' ? exerciseMap.get(occurrence.exerciseId) : true;
    if (!block || !exercise) throw new ValidationError('Backup is invalid.', { import: 'An item references a missing block or exercise.' });
  }

  return { schemaVersion: EXPORT_SCHEMA_VERSION, exportedAt: typeof input.exportedAt === 'string' ? input.exportedAt : null, exercises, routines, blocks, occurrences };
}

export function createBackup({ exercises, routines, blocks, occurrences }, exportedAt = new Date().toISOString()) {
  const exerciseMap = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt,
    exercises: [...exercises].sort((a, b) => a.normalizedName.localeCompare(b.normalizedName)),
    routines: [...routines].sort((a, b) => a.normalizedName.localeCompare(b.normalizedName)),
    blocks: ordered(blocks),
    occurrences: [...occurrences]
      .map((item) => item.kind === 'note'
        ? { id: item.id, blockId: item.blockId, kind: 'note', text: String(item.text ?? ''), position: item.position }
        : {
            id: item.id,
            blockId: item.blockId,
            kind: 'exercise',
            exerciseId: item.exerciseId,
            activeSeconds: item.activeSeconds ?? exerciseMap.get(item.exerciseId)?.activeSeconds,
            restSeconds: item.restSeconds ?? exerciseMap.get(item.exerciseId)?.restSeconds,
            extraCues: String(item.extraCues ?? ''),
            position: item.position
          })
      .sort((a, b) => a.blockId.localeCompare(b.blockId) || a.position - b.position)
  };
}

export function planExerciseImport(localExercises, incomingExercises, conflictStrategy = 'skip', idFactory = createId) {
  if (!['skip', 'overwrite'].includes(conflictStrategy)) throw new ValidationError('Choose how to handle conflicts.');
  const localByName = new Map(localExercises.map((item) => [item.normalizedName, item]));
  const records = [];
  let added = 0;
  let overwritten = 0;
  let skipped = 0;
  for (const incoming of incomingExercises) {
    const match = localByName.get(incoming.normalizedName);
    if (match && conflictStrategy === 'skip') { skipped += 1; continue; }
    if (match) { records.push({ ...incoming, id: match.id }); overwritten += 1; }
    else { records.push({ ...incoming, id: idFactory() }); added += 1; }
  }
  return { records, added, overwritten, skipped };
}
