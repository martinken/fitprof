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
import { isDateKey } from './calendar.js';

export const EXPORT_SCHEMA_VERSION = 4;
const SUPPORTED_SCHEMA_VERSIONS = [1, 2, 3, EXPORT_SCHEMA_VERSION];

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

function validationIssue(error, label = '') {
  if (error?.errors?.import) return error.errors.import;
  const details = Object.values(error?.errors ?? {}).filter(Boolean).join(' ');
  const message = details || error?.message || 'The record is invalid.';
  return label ? `${label}: ${message}` : message;
}

function attempt(issues, label, operation) {
  try {
    return operation();
  } catch (error) {
    issues.push(validationIssue(error, label));
    return null;
  }
}

function optionalId(value, label) {
  if (value == null) return null;
  return requireId(value, label);
}

function requireIso(value, label) {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw new ValidationError('Backup is invalid.', { import: `${label} has an invalid timestamp.` });
  }
  return new Date(value).toISOString();
}

function requireSnapshot(value, label) {
  const name = cleanName(value);
  if (!name) throw new ValidationError('Backup is invalid.', { import: `${label} is required.` });
  return name;
}

function normalizePositions(items, parentKey) {
  const groups = new Map();
  for (const item of items) {
    const group = groups.get(item[parentKey]) ?? [];
    group.push(item);
    groups.set(item[parentKey], group);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => a.position - b.position);
    group.forEach((item, index) => { item.position = index; });
  }
}

export function validateBackup(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError('Backup is invalid.', { import: 'The file must contain a JSON object.' });
  if (!SUPPORTED_SCHEMA_VERSIONS.includes(input.schemaVersion)) throw new ValidationError('Backup is not supported.', { import: `Expected schema version 1, 2, 3, or ${EXPORT_SCHEMA_VERSION}.` });

  const issues = [];
  const rawExercises = attempt(issues, '', () => requireArray(input.exercises, 'exercises')) ?? [];
  const rawRoutines = attempt(issues, '', () => requireArray(input.routines, 'routines')) ?? [];
  const rawBlocks = attempt(issues, '', () => requireArray(input.blocks, 'blocks')) ?? [];
  const rawOccurrences = attempt(issues, '', () => requireArray(input.occurrences, 'occurrences')) ?? [];
  const rawScheduleEntries = input.schemaVersion >= 4 ? attempt(issues, '', () => requireArray(input.scheduleEntries, 'scheduleEntries')) ?? [] : [];
  const rawRoutineRuns = input.schemaVersion >= 4 ? attempt(issues, '', () => requireArray(input.routineRuns, 'routineRuns')) ?? [] : [];

  const exercises = rawExercises.map((item, index) => attempt(issues, `Exercise ${index + 1}`, () => prepareExercise(item, requireId(item?.id, `Exercise ${index + 1}`)))).filter(Boolean);
  const exerciseMap = new Map(exercises.map((item) => [item.id, item]));
  const routines = rawRoutines.map((item, index) => attempt(issues, `Routine ${index + 1}`, () => prepareRoutine(item, requireId(item?.id, `Routine ${index + 1}`)))).filter(Boolean);
  const blocks = rawBlocks.map((item, index) => attempt(issues, `Block ${index + 1}`, () => {
    const id = requireId(item?.id, `Block ${index + 1}`);
    const routineId = requireId(item?.routineId, `Block ${index + 1} routine`);
    const errors = validateBlock(item);
    if (!validPosition(item?.position)) errors.position = 'Position must be a non-negative whole number.';
    if (Object.keys(errors).length) throw new ValidationError(`Block ${index + 1} is invalid.`, errors);
    const name = cleanName(item.name);
    return { id, routineId, name, normalizedName: normalizeName(name), type: normalizeType(item.type), position: item.position };
  })).filter(Boolean);
  const occurrences = rawOccurrences.map((item, index) => attempt(issues, `Occurrence ${index + 1}`, () => {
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
  })).filter(Boolean);
  const scheduleEntries = rawScheduleEntries.map((item, index) => attempt(issues, `Schedule entry ${index + 1}`, () => {
    const number = index + 1;
    const id = requireId(item?.id, `Schedule entry ${number}`);
    if (!isDateKey(item?.dateKey)) throw new ValidationError('Backup is invalid.', { import: `Schedule entry ${number} has an invalid date.` });
    return {
      id,
      dateKey: item.dateKey,
      routineId: optionalId(item.routineId, `Schedule entry ${number} routine`),
      routineNameSnapshot: requireSnapshot(item.routineNameSnapshot, `Schedule entry ${number} routine name`),
      routineTypeSnapshot: normalizeType(requireSnapshot(item.routineTypeSnapshot, `Schedule entry ${number} routine type`)),
      createdAt: requireIso(item.createdAt, `Schedule entry ${number}`),
      updatedAt: requireIso(item.updatedAt, `Schedule entry ${number}`)
    };
  })).filter(Boolean);
  const routineRuns = rawRoutineRuns.map((item, index) => attempt(issues, `Run record ${index + 1}`, () => {
    const number = index + 1;
    const id = requireId(item?.id, `Run record ${number}`);
    const sessionId = requireId(item?.sessionId, `Run record ${number} session`);
    if (!isDateKey(item?.dateKey)) throw new ValidationError('Backup is invalid.', { import: `Run record ${number} has an invalid date.` });
    const completionReason = item.completionReason ?? 'finished';
    const completionPercent = item.completionPercent ?? 100;
    if (!['finished', 'ended-early', 'manual'].includes(completionReason)) throw new ValidationError('Backup is invalid.', { import: `Run record ${number} has an invalid completion reason.` });
    if (!Number.isInteger(completionPercent) || completionPercent < 0 || completionPercent > 100) throw new ValidationError('Backup is invalid.', { import: `Run record ${number} has an invalid completion percentage.` });
    return {
      id,
      sessionId,
      dateKey: item.dateKey,
      routineId: optionalId(item.routineId, `Run record ${number} routine`),
      routineNameSnapshot: requireSnapshot(item.routineNameSnapshot, `Run record ${number} routine name`),
      routineTypeSnapshot: normalizeType(requireSnapshot(item.routineTypeSnapshot, `Run record ${number} routine type`)),
      scheduleEntryId: optionalId(item.scheduleEntryId, `Run record ${number} schedule entry`),
      startedAt: requireIso(item.startedAt, `Run record ${number} start`),
      completedAt: requireIso(item.completedAt, `Run record ${number} completion`),
      recordedAt: requireIso(item.recordedAt ?? item.completedAt, `Run record ${number} recording`),
      completionReason,
      completionPercent
    };
  })).filter(Boolean);

  attempt(issues, '', () => assertUnique(exercises.map((item) => item.id), 'Exercise ids'));
  attempt(issues, '', () => assertUnique(exercises.map((item) => item.normalizedName), 'Exercise names'));
  attempt(issues, '', () => assertUnique(routines.map((item) => item.id), 'Routine ids'));
  attempt(issues, '', () => assertUnique(routines.map((item) => item.normalizedName), 'Routine names'));
  attempt(issues, '', () => assertUnique(blocks.map((item) => item.id), 'Block ids'));
  attempt(issues, '', () => assertUnique(blocks.map((item) => `${item.routineId}\0${item.normalizedName}`), 'Block names within each routine'));
  attempt(issues, '', () => assertUnique(blocks.map((item) => `${item.routineId}\0${item.position}`), 'Block positions within each routine'));
  attempt(issues, '', () => assertUnique(occurrences.map((item) => item.id), 'Occurrence ids'));
  attempt(issues, '', () => assertUnique(occurrences.map((item) => `${item.blockId}\0${item.position}`), 'Item positions within each block'));
  normalizePositions(blocks, 'routineId');
  normalizePositions(occurrences, 'blockId');
  attempt(issues, '', () => assertUnique(scheduleEntries.map((item) => item.id), 'Schedule entry ids'));
  attempt(issues, '', () => assertUnique(routineRuns.map((item) => item.id), 'Run record ids'));
  attempt(issues, '', () => assertUnique(routineRuns.map((item) => item.sessionId), 'Run record session ids'));

  const declaredExerciseIds = new Set(rawExercises.map((item) => item?.id).filter((id) => typeof id === 'string' && id.trim()));
  const declaredRoutineIds = new Set(rawRoutines.map((item) => item?.id).filter((id) => typeof id === 'string' && id.trim()));
  const declaredBlockIds = new Set(rawBlocks.map((item) => item?.id).filter((id) => typeof id === 'string' && id.trim()));
  const declaredScheduleIds = new Set(rawScheduleEntries.map((item) => item?.id).filter((id) => typeof id === 'string' && id.trim()));
  for (const block of blocks) if (!declaredRoutineIds.has(block.routineId)) issues.push(`Block “${block.name}” references a missing routine.`);
  for (const occurrence of occurrences) {
    const blockExists = declaredBlockIds.has(occurrence.blockId);
    const exerciseExists = occurrence.kind === 'exercise' ? declaredExerciseIds.has(occurrence.exerciseId) : true;
    if (!blockExists || !exerciseExists) issues.push(`Item “${occurrence.id}” references a missing block or exercise.`);
  }
  for (const entry of scheduleEntries) {
    if (entry.routineId && !declaredRoutineIds.has(entry.routineId)) issues.push(`Schedule entry “${entry.id}” references a missing routine.`);
  }
  for (const run of routineRuns) {
    if (run.routineId && !declaredRoutineIds.has(run.routineId)) issues.push(`Run record “${run.id}” references a missing routine.`);
    if (run.scheduleEntryId && !declaredScheduleIds.has(run.scheduleEntryId)) issues.push('A run record references a missing schedule entry.');
  }

  if (issues.length) throw new ValidationError('Backup is invalid.', { import: issues.join('\n'), issues });

  return { schemaVersion: EXPORT_SCHEMA_VERSION, exportedAt: typeof input.exportedAt === 'string' ? input.exportedAt : null, exercises, routines, blocks, occurrences, scheduleEntries, routineRuns };
}

export function createBackup({ exercises, routines, blocks, occurrences, scheduleEntries = [], routineRuns = [] }, exportedAt = new Date().toISOString()) {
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
      .sort((a, b) => a.blockId.localeCompare(b.blockId) || a.position - b.position),
    scheduleEntries: [...scheduleEntries].sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.createdAt.localeCompare(b.createdAt)),
    routineRuns: [...routineRuns].sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.startedAt.localeCompare(b.startedAt))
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
