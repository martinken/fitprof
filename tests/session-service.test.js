import test from 'node:test';
import assert from 'node:assert/strict';
import { assessSessionEnd, buildRoutineSession, RUN_COMPLETION_THRESHOLD } from '../src/services/session-service.js';

function repositoriesWith(graph) {
  return { routines: { graph: async () => graph }, schedule: { get: async () => null } };
}

test('routine start rejects a missing routine, no exercises, and named empty blocks', async () => {
  await assert.rejects(buildRoutineSession(repositoriesWith(null), 'missing'), /not found/);
  const routine = { id: 'r', name: 'Routine', routineType: 'strength' };
  await assert.rejects(buildRoutineSession(repositoriesWith({ routine, blocks: [], items: [] }), 'r'), /at least one exercise/);
  await assert.rejects(buildRoutineSession(repositoriesWith({ routine, blocks: [{ id: 'a', name: 'Warm-up' }, { id: 'b', name: 'Main' }], items: [{ blockId: 'b', activeSeconds: 10, restSeconds: 0 }] }), 'r'), /Warm-up/);
});

test('routine start creates an isolated snapshot', async () => {
  const routine = { id: 'r', name: 'Routine', routineType: 'strength' };
  const graph = { routine, blocks: [{ id: 'a', name: 'Main' }], items: [{ blockId: 'a', exerciseName: 'Squat', activeSeconds: 10, restSeconds: 0 }] };
  const session = await buildRoutineSession(repositoriesWith(graph), 'r', { running: false, now: 100 });
  graph.items[0].exerciseName = 'Changed';
  assert.equal(session.items[0].exerciseName, 'Squat');
  assert.equal(session.running, false);
  assert.equal(session.mode, 'routine');
});

test('scheduled starts validate ownership and previews are untracked', async () => {
  const routine = { id: 'r', name: 'Routine', routineType: 'strength' };
  const graph = { routine, blocks: [{ id: 'a', name: 'Main' }], items: [{ blockId: 'a', activeSeconds: 10, restSeconds: 0 }] };
  const repositories = repositoriesWith(graph);
  repositories.schedule.get = async () => ({ id: 's', routineId: 'other' });
  await assert.rejects(buildRoutineSession(repositories, 'r', { scheduleEntryId: 's' }), /no longer available/);
  const preview = await buildRoutineSession(repositoriesWith(graph), 'r', { mode: 'preview', running: false });
  assert.equal(preview.mode, 'preview');
  assert.equal(preview.runRecordId, null);
});

test('notes do not satisfy the exercise requirement for a block', async () => {
  const routine = { id: 'r', name: 'Routine', routineType: 'strength' };
  const graph = {
    routine,
    blocks: [{ id: 'a', name: 'Notes only' }, { id: 'b', name: 'Main' }],
    items: [
      { kind: 'note', blockId: 'a', noteText: 'Bring bands' },
      { kind: 'exercise', blockId: 'b', activeSeconds: 10, restSeconds: 0 }
    ]
  };
  await assert.rejects(buildRoutineSession(repositoriesWith(graph), 'r'), /Notes only/);
});

test('explicit end counts routine sessions at 80 percent but not below or previews', async () => {
  const routine = { id: 'r', name: 'Routine', routineType: 'strength' };
  const graph = { routine, blocks: [{ id: 'a', name: 'Main' }], items: [{ blockId: 'a', activeSeconds: 100, restSeconds: 0 }] };
  const session = await buildRoutineSession(repositoriesWith(graph), 'r', { running: false });
  assert.equal(RUN_COMPLETION_THRESHOLD, 0.8);
  assert.equal(assessSessionEnd({ ...session, phaseElapsedMs: 79999 }).shouldRecord, false);
  const qualifying = assessSessionEnd({ ...session, phaseElapsedMs: 80000 });
  assert.equal(qualifying.shouldRecord, true);
  assert.equal(qualifying.percentage, 80);
  assert.equal(qualifying.completedSession.completionReason, 'ended-early');
  assert.equal(qualifying.completedSession.completionPercent, 80);
  const preview = { ...session, mode: 'preview', runRecordId: null, phaseElapsedMs: 90000 };
  assert.equal(assessSessionEnd(preview).shouldRecord, false);
});
