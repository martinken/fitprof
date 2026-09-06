import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouter, matchRoute } from '../src/app/router.js';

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

test('malformed encoded route parameters resolve to not found', () => {
  assert.deepEqual(matchRoute('/routines/%'), {
    name: 'not-found',
    params: {},
    pathname: '/routines/%'
  });
});

test('navigation waits for registered guards and honors a rejected navigation', async () => {
  const previousWindow = globalThis.window;
  const previousHistory = globalThis.history;
  const listeners = new Map();
  const location = { pathname: '/routines/r1', search: '', hash: '', origin: 'https://fitprof.test' };
  globalThis.window = {
    location,
    addEventListener(type, listener) { listeners.set(type, listener); },
    removeEventListener(type) { listeners.delete(type); },
    scrollTo() {}
  };
  globalThis.history = {
    pushState(_state, _title, path) { location.pathname = new URL(path, location.origin).pathname; },
    replaceState(_state, _title, path) { location.pathname = new URL(path, location.origin).pathname; }
  };

  try {
    const router = createRouter();
    const unsubscribe = router.subscribe(() => {});
    let release;
    const removeGuard = router.beforeNavigate(() => new Promise((resolve) => { release = resolve; }));
    const pendingNavigation = router.navigate('/exercises');
    assert.equal(location.pathname, '/routines/r1');
    release(true);
    assert.equal(await pendingNavigation, true);
    assert.equal(location.pathname, '/exercises');

    removeGuard();
    router.beforeNavigate(() => false);
    assert.equal(await router.navigate('/schedule'), false);
    assert.equal(location.pathname, '/exercises');
    unsubscribe();
  } finally {
    globalThis.window = previousWindow;
    globalThis.history = previousHistory;
  }
});
