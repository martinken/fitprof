import { createBackup, planExerciseImport, validateBackup } from '../domain/import-export.js';
import { sessionIsActive } from './session-service.js';

export async function readBackup(database) {
  const [exercises, routines, blocks, occurrences] = await Promise.all([
    database.exercises.toArray(), database.routines.toArray(), database.blocks.toArray(), database.occurrences.toArray()
  ]);
  return createBackup({ exercises, routines, blocks, occurrences });
}

export function parseBackup(text) {
  let input;
  try { input = JSON.parse(text); }
  catch { throw new Error('The selected file is not valid JSON.'); }
  return validateBackup(input);
}

export async function restoreBackup(database, backup, activeSession) {
  if (sessionIsActive(activeSession)) throw new Error('End the active session before restoring a full backup.');
  const validated = validateBackup(backup);
  await database.transaction('rw', database.exercises, database.routines, database.blocks, database.occurrences, async () => {
    await Promise.all([database.occurrences.clear(), database.blocks.clear(), database.routines.clear(), database.exercises.clear()]);
    if (validated.exercises.length) await database.exercises.bulkAdd(validated.exercises);
    if (validated.routines.length) await database.routines.bulkAdd(validated.routines);
    if (validated.blocks.length) await database.blocks.bulkAdd(validated.blocks);
    if (validated.occurrences.length) await database.occurrences.bulkAdd(validated.occurrences);
  });
  return { exercises: validated.exercises.length, routines: validated.routines.length, blocks: validated.blocks.length, occurrences: validated.occurrences.length };
}

export async function importExercises(database, backup, conflictStrategy) {
  const validated = validateBackup(backup);
  return importExerciseRecords(database, validated.exercises, conflictStrategy);
}

export async function importExerciseRecords(database, exercises, conflictStrategy) {
  const local = await database.exercises.toArray();
  const plan = planExerciseImport(local, exercises, conflictStrategy);
  await database.transaction('rw', database.exercises, async () => {
    if (plan.records.length) await database.exercises.bulkPut(plan.records);
  });
  return plan;
}

export function downloadBackupFile(backup) {
  const blob = new Blob([`${JSON.stringify(backup, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `fitprof-backup-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
