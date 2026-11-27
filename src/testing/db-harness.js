import Dexie from 'dexie';
import { FitProfDatabase } from '../data/database.js';
import { createRepositories } from '../data/repositories.js';

const result = document.querySelector('#result');
const name = `fitprof-test-${crypto.randomUUID()}`;
const db = new FitProfDatabase(name);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function run() {
try {
  const repos = createRepositories(db);
  const exercise = await repos.exercises.save({ name: 'Harness squat', activeSeconds: 30, restSeconds: 10, cues: 'Knees track over toes.', type: 'Partner Work' });
  const routine = await repos.routines.save({ name: 'Harness routine', routineType: 'strength' });
  const block = await repos.routines.addBlock(routine.id, { name: 'Main', type: 'partner work' });
  const occurrence = await repos.routines.addOccurrence(block.id, exercise.id, 'Slow down.');
  assert(occurrence.activeSeconds === 30 && occurrence.restSeconds === 10, 'New occurrences should inherit exercise timing.');
  await repos.routines.updateOccurrence({ ...occurrence, activeSeconds: 45, restSeconds: 15 });
  const note = await repos.routines.addNote(block.id, 'Bring bands.');
  await repos.routines.updateNote({ ...note, text: 'Bring bands and weights.' });
  await repos.routines.reorderOccurrences(block.id, [note.id, occurrence.id]);
  const graph = await repos.routines.graph(routine.id);
  assert(graph.items.length === 2 && graph.items[0].kind === 'note', 'Graph should contain the mixed ordered items.');
  assert(graph.items[0].noteText === 'Bring bands and weights.', 'Note edits should be persisted.');
  assert(graph.items[1].activeSeconds === 45 && graph.items[1].restSeconds === 15 && graph.items[1].extraCues === 'Slow down.', 'Occurrence timing and cues should survive reordering.');
  assert((await repos.exercises.list())[0].usageCount === 1, 'Notes should not affect exercise usage counts.');
  assert((await repos.types.list()).includes('partner work'), 'Custom exercise and block types should appear in the dynamic catalog.');
  let blocked = false;
  try { await repos.exercises.remove(exercise.id); } catch { blocked = true; }
  assert(blocked, 'Referenced exercise deletion should be blocked.');
  const scheduleEntry = await repos.schedule.add('2026-08-30', routine.id, new Date('2026-08-01T12:00:00.000Z'));
  const completedSession = {
    key: 'active', id: 'harness-session', mode: 'routine', phase: 'complete', runRecordId: 'harness-run',
    scheduleEntryId: scheduleEntry.id, dateKey: '2026-08-30', startedAt: '2026-08-30T13:00:00.000Z',
    routine: { id: routine.id, name: routine.name, routineType: routine.routineType }, items: [], completionReason: 'ended-early', completionPercent: 84
  };
  await repos.schedule.recordCompletion(completedSession, new Date('2026-08-30T14:00:00.000Z'));
  await repos.schedule.recordCompletion(completedSession, new Date('2026-08-30T14:01:00.000Z'));
  assert((await db.routineRuns.count()) === 1, 'Completing one session repeatedly should create one run record.');
  assert((await db.routineRuns.get('harness-run')).completionPercent === 84, 'Early completion percentage should be retained.');
  assert((await repos.schedule.getDay('2026-08-30')).entries.length === 1, 'Scheduled routines should be queryable by day.');
  const automaticEntry = await repos.schedule.add('2026-08-31', routine.id, new Date('2026-08-02T12:00:00.000Z'));
  const automaticSession = {
    ...completedSession, id: 'automatic-session', runRecordId: 'automatic-run', scheduleEntryId: null,
    dateKey: '2026-08-31', startedAt: '2026-08-31T13:00:00.000Z', completionReason: 'finished', completionPercent: 100
  };
  await repos.schedule.recordCompletion(automaticSession, new Date('2026-08-31T14:00:00.000Z'));
  assert((await db.routineRuns.get('automatic-run')).scheduleEntryId === automaticEntry.id, 'Ad-hoc playback should complete a matching scheduled routine.');
  await repos.routines.save({ ...routine, name: 'Renamed harness routine' });
  assert((await repos.schedule.get(scheduleEntry.id)).routineNameSnapshot === 'Renamed harness routine', 'Routine rename should refresh schedule snapshots.');
  await repos.schedule.remove(scheduleEntry.id);
  assert((await db.routineRuns.get('harness-run')).scheduleEntryId === null, 'Removing a schedule entry should keep and unlink its run history.');
  const manualRun = await repos.schedule.addRun('2026-08-29', routine.id, new Date('2026-08-31T12:00:00.000Z'));
  assert(manualRun.completionReason === 'manual' && manualRun.dateKey === '2026-08-29', 'A routine should be manually recordable on a selected date.');
  assert((await repos.schedule.getDay('2026-08-29')).runs.length === 1, 'A manually recorded run should appear in that day history.');
  await repos.routines.remove(routine.id);
  assert((await db.blocks.count()) === 0 && (await db.occurrences.count()) === 0, 'Routine delete should cascade.');
  assert((await db.routineRuns.get('harness-run')).routineId === null, 'Routine delete should preserve run history with a nullable reference.');
  assert((await db.routineRuns.get(manualRun.id)).routineId === null, 'Routine delete should preserve manually recorded history.');
  assert((await db.routineRuns.get('automatic-run')).routineId === null, 'Routine delete should preserve automatically matched run history.');
  await repos.schedule.removeRun('harness-run');
  await repos.schedule.removeRun('automatic-run');
  await repos.schedule.removeRun(manualRun.id);
  await repos.exercises.remove(exercise.id);
  assert((await db.exercises.count()) === 0, 'Unreferenced exercise should delete.');

  const rollbackRoutine = await repos.routines.save({ name: 'Rollback routine', routineType: 'yoga' });
  let rolledBack = false;
  try {
    await db.transaction('rw', db.blocks, async () => {
      await db.blocks.add({ id: 'rollback-a', routineId: rollbackRoutine.id, name: 'Same', normalizedName: 'same', type: 'standing', position: 0 });
      await db.blocks.add({ id: 'rollback-b', routineId: rollbackRoutine.id, name: 'Same', normalizedName: 'same', type: 'standing', position: 1 });
    });
  } catch { rolledBack = true; }
  assert(rolledBack && (await db.blocks.where('routineId').equals(rollbackRoutine.id).count()) === 0, 'Failed multi-record writes should roll back.');
  await repos.routines.remove(rollbackRoutine.id);

  const positionRepairRoutine = await repos.routines.save({ name: 'Position repair routine', routineType: 'hiit' });
  await db.blocks.bulkAdd([
    { id: 'position-0', routineId: positionRepairRoutine.id, name: 'Warm Up', normalizedName: 'warm up', type: 'warm-up', position: 0 },
    { id: 'position-1', routineId: positionRepairRoutine.id, name: 'Balance', normalizedName: 'balance', type: 'standing', position: 1 },
    { id: 'position-2', routineId: positionRepairRoutine.id, name: 'Intervals', normalizedName: 'intervals', type: 'standing', position: 2 },
    { id: 'position-4', routineId: positionRepairRoutine.id, name: 'Core', normalizedName: 'core', type: 'back', position: 4 },
    { id: 'position-5', routineId: positionRepairRoutine.id, name: 'Cool down', normalizedName: 'cool down', type: 'cool-down', position: 5 }
  ]);
  const appendedBlock = await repos.routines.addBlock(positionRepairRoutine.id, { name: 'Finisher', type: 'standing' });
  const repairedBlocks = await db.blocks.where('routineId').equals(positionRepairRoutine.id).sortBy('position');
  assert(repairedBlocks.map((item) => item.position).join(',') === '0,1,2,3,4,5', 'Adding a block should repair gapped sibling positions before appending.');
  assert(appendedBlock.position === 5 && repairedBlocks[5].id === appendedBlock.id, 'The new block should be appended after repaired siblings.');
  let duplicateBlockNameError;
  try { await repos.routines.addBlock(positionRepairRoutine.id, { name: ' COOL   DOWN ', type: 'standing' }); }
  catch (error) { duplicateBlockNameError = error; }
  assert(duplicateBlockNameError?.errors?.name === 'Choose a unique name.', 'A real duplicate block name should retain the specific name validation message.');
  await repos.routines.remove(positionRepairRoutine.id);

  const migrationName = `${name}-migration`;
  const legacy = new Dexie(migrationName);
  legacy.version(1).stores({
    exercises: '&id,&normalizedName,type',
    routines: '&id,&normalizedName,routineType',
    blocks: '&id,routineId,&[routineId+normalizedName],&[routineId+position]',
    occurrences: '&id,blockId,exerciseId,&[blockId+position]',
    settings: '&key',
    sessions: '&key'
  });
  await legacy.exercises.add({ id: 'legacy-exercise', normalizedName: 'legacy exercise', name: 'Legacy exercise', type: 'standing', activeSeconds: 20, restSeconds: 5, cues: '' });
  await legacy.occurrences.add({ id: 'legacy-occurrence', blockId: 'legacy-block', exerciseId: 'legacy-exercise', extraCues: '', position: 0 });
  legacy.close();
  const upgraded = new FitProfDatabase(migrationName);
  await upgraded.open();
  const migrated = await upgraded.occurrences.get('legacy-occurrence');
  assert(migrated.kind === 'exercise', 'Version 2 migration should classify legacy occurrences as exercises.');
  assert(migrated.activeSeconds === 20 && migrated.restSeconds === 5, 'Version 3 migration should initialize occurrence timing.');
  assert((await upgraded.scheduleEntries.count()) === 0 && (await upgraded.routineRuns.count()) === 0, 'Version 4 migration should add empty calendar tables.');
  upgraded.close();
  await Dexie.delete(migrationName);

  const loadExercise = await repos.exercises.save({ name: 'Load exercise', activeSeconds: 20, restSeconds: 5, cues: '', type: 'back' });
  const loadRoutine = await repos.routines.save({ name: 'Load routine', routineType: 'hiit' });
  const loadBlocks = [];
  for (let index = 0; index < 7; index += 1) loadBlocks.push(await repos.routines.addBlock(loadRoutine.id, { name: `Block ${index + 1}`, type: 'standing' }));
  for (let index = 0; index < 45; index += 1) await repos.routines.addOccurrence(loadBlocks[index % loadBlocks.length].id, loadExercise.id, index % 4 === 0 ? 'Extra cue' : '');
  const graphStart = performance.now();
  const loadGraph = await repos.routines.graph(loadRoutine.id);
  const graphElapsed = performance.now() - graphStart;
  assert(loadGraph.items.length === 45 && graphElapsed < 1000, 'A seven-block, 45-occurrence routine should assemble promptly.');
  await repos.routines.remove(loadRoutine.id);
  await repos.exercises.remove(loadExercise.id);
  result.className = 'pass';
  result.textContent = 'PASS — real IndexedDB schema, schedule/run history, CRUD, position repair, graph assembly, reference blocking, cascades, rollback, and sample migration completed.';
  document.title = 'PASS — FitProf IndexedDB harness';
} catch (error) {
  result.className = 'fail';
  result.textContent = `FAIL — ${error.stack ?? error.message}`;
  document.title = 'FAIL — FitProf IndexedDB harness';
} finally {
  db.close();
  await Dexie.delete(name).catch(() => {});
}
}

run();
