import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRoute } from '../src/app/router.js';

test('print routes identify routine, summary, and detailed modes', () => {
  assert.deepEqual(matchRoute('/routines/routine%201/print/summary'), {
    name: 'routine-print',
    params: { routineId: 'routine 1', mode: 'summary' },
    pathname: '/routines/routine%201/print/summary'
  });
  assert.equal(matchRoute('/routines/r1/print/detailed').params.mode, 'detailed');
  assert.equal(matchRoute('/routines/r1/print/other').name, 'not-found');
});

test('schedule routes identify root, month, and day views', () => {
  assert.equal(matchRoute('/schedule').name, 'schedule');
  assert.deepEqual(matchRoute('/schedule/2026-08').params, { monthKey: '2026-08' });
  assert.deepEqual(matchRoute('/schedule/2026-08-30').params, { dateKey: '2026-08-30' });
  assert.equal(matchRoute('/schedule/2026-8').name, 'not-found');
  assert.equal(matchRoute('/schedule/2026-13').name, 'not-found');
  assert.equal(matchRoute('/schedule/2026-02-30').name, 'not-found');
});
