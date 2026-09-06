import { createBackup, planExerciseImport, validateBackup } from '../domain/import-export.js';
import { sessionIsActive } from './session-service.js';

export async function readBackup(database) {
  return database.transaction('r', database.exercises, database.routines, database.blocks, database.occurrences, database.scheduleEntries, database.routineRuns, async () => {
    const [exercises, routines, blocks, occurrences, scheduleEntries, routineRuns] = await Promise.all([
      database.exercises.toArray(), database.routines.toArray(), database.blocks.toArray(), database.occurrences.toArray(),
      database.scheduleEntries.toArray(), database.routineRuns.toArray()
    ]);
    return createBackup({ exercises, routines, blocks, occurrences, scheduleEntries, routineRuns });
  });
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
  await database.transaction('rw', database.exercises, database.routines, database.blocks, database.occurrences, database.scheduleEntries, database.routineRuns, async () => {
    await Promise.all([database.routineRuns.clear(), database.scheduleEntries.clear(), database.occurrences.clear(), database.blocks.clear(), database.routines.clear(), database.exercises.clear()]);
    if (validated.exercises.length) await database.exercises.bulkAdd(validated.exercises);
    if (validated.routines.length) await database.routines.bulkAdd(validated.routines);
    if (validated.blocks.length) await database.blocks.bulkAdd(validated.blocks);
    if (validated.occurrences.length) await database.occurrences.bulkAdd(validated.occurrences);
    if (validated.scheduleEntries.length) await database.scheduleEntries.bulkAdd(validated.scheduleEntries);
    if (validated.routineRuns.length) await database.routineRuns.bulkAdd(validated.routineRuns);
  });
  return { exercises: validated.exercises.length, routines: validated.routines.length, blocks: validated.blocks.length, occurrences: validated.occurrences.length, scheduleEntries: validated.scheduleEntries.length, routineRuns: validated.routineRuns.length };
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
