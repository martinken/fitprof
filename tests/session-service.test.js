import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoutineSession } from '../src/services/session-service.js';

function repositoriesWith(graph) {
  return { routines: { graph: async () => graph } };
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
});
