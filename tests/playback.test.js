import test from 'node:test';
import assert from 'node:assert/strict';
import { catchUpSession, createSession, navigateSession, pauseSession, remainingSeconds, resumeSession, routineElapsedSeconds, routineProgress, routineTotalSeconds } from '../src/domain/playback.js';

const routine = { id: 'r', name: 'Test', routineType: 'strength' };

test('playback crosses active, rest, and the next active phase from timestamps', () => {
  const items = [
    { activeSeconds: 3, restSeconds: 2 },
    { activeSeconds: 4, restSeconds: 8 }
  ];
  const started = createSession({ routine, items, now: 1000 });
  const caught = catchUpSession(started, 6500);
  assert.equal(caught.overallIndex, 1);
  assert.equal(caught.phase, 'active');
  assert.equal(caught.phaseElapsedMs, 500);
  assert.equal(remainingSeconds(caught, 6500), 4);
});

test('zero phases are skipped and the final rest is never entered', () => {
  const items = [{ activeSeconds: 0, restSeconds: 0 }, { activeSeconds: 1, restSeconds: 40 }];
  const started = createSession({ routine, items, now: 0 });
  assert.equal(started.overallIndex, 1);
  const completed = catchUpSession(started, 1000);
  assert.equal(completed.phase, 'complete');
  assert.equal(completed.running, false);
});

test('pause and resume preserve exact elapsed time', () => {
  const session = createSession({ routine, items: [{ activeSeconds: 10, restSeconds: 0 }], now: 500 });
  const paused = pauseSession(session, 2750);
  assert.equal(paused.phaseElapsedMs, 2250);
  const resumed = resumeSession(paused, 9000);
  assert.equal(resumed.phaseStartedAt, 9000);
  assert.equal(catchUpSession(resumed, 9250).phaseElapsedMs, 2500);
});

test('manual navigation discards phase progress and final next completes', () => {
  const items = [{ activeSeconds: 10, restSeconds: 2 }, { activeSeconds: 5, restSeconds: 0 }];
  const session = { ...createSession({ routine, items, running: false }), phaseElapsedMs: 9000 };
  const next = navigateSession(session, 1);
  assert.equal(next.overallIndex, 1);
  assert.equal(next.phaseElapsedMs, 0);
  assert.equal(navigateSession(next, 1).phase, 'complete');
});

test('running manual navigation uses the injected timestamp and previous is bounded', () => {
  const items = [{ activeSeconds: 10, restSeconds: 2 }, { activeSeconds: 5, restSeconds: 0 }];
  const session = createSession({ routine, items, now: 100 });
  assert.equal(navigateSession(session, -1, 400), session);
  const next = navigateSession(session, 1, 400);
  assert.equal(next.phaseStartedAt, 400);
  assert.equal(next.phaseElapsedMs, 0);
});

test('whole-routine progress is time-based and omits the final rest', () => {
  const items = [{ activeSeconds: 10, restSeconds: 10 }, { activeSeconds: 20, restSeconds: 99 }];
  const session = createSession({ routine, items, now: 1000 });
  assert.equal(routineTotalSeconds(session), 40);
  assert.equal(routineElapsedSeconds(session, 6000), 5);
  assert.equal(routineProgress(session, 6000), 0.125);
});
