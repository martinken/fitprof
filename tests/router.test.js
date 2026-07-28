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
