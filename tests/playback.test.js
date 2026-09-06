import test from 'node:test';
import assert from 'node:assert/strict';
import { catchUpSession, continueNoteSession, createSession, navigateSession, pauseSession, remainingSeconds, restartSession, resumeSession, routineElapsedSeconds, routineProgress, routineTotalSeconds } from '../src/domain/playback.js';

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

test('background catch-up records the actual completion boundary', () => {
  const session = createSession({
    routine,
    items: [{ activeSeconds: 10, restSeconds: 0 }],
    now: 1_000,
    idFactory: () => 'id'
  });
  const completed = catchUpSession(session, 31_000);

  assert.equal(completed.phase, 'complete');
  assert.equal(completed.completionReachedAt, new Date(11_000).toISOString());
});

test('automatic playback stops at a note without carrying background time past it', () => {
  const items = [
    { kind: 'exercise', activeSeconds: 2, restSeconds: 1 },
    { kind: 'note', noteText: 'Change bands' },
    { kind: 'exercise', activeSeconds: 5, restSeconds: 0 }
  ];
  const caught = catchUpSession(createSession({ routine, items, now: 0 }), 10000);
  assert.equal(caught.overallIndex, 1);
  assert.equal(caught.phase, 'note');
  assert.equal(caught.running, false);
  assert.equal(caught.phaseElapsedMs, 0);
  assert.equal(routineElapsedSeconds(caught, 10000), 3);
  const continued = continueNoteSession(caught, 11000);
  assert.equal(continued.overallIndex, 2);
  assert.equal(continued.phase, 'active');
  assert.equal(continued.running, true);
  assert.equal(continued.phaseStartedAt, 11000);
});

test('first, consecutive, and final notes require individual acknowledgement', () => {
  const items = [
    { kind: 'note', noteText: 'Equipment' },
    { kind: 'note', noteText: 'Theme' },
    { kind: 'exercise', activeSeconds: 1, restSeconds: 30 },
    { kind: 'note', noteText: 'Clean up' }
  ];
  const started = createSession({ routine, items, now: 0 });
  assert.equal(started.phase, 'note');
  assert.equal(started.running, false);
  const secondNote = continueNoteSession(started, 100);
  assert.equal(secondNote.phase, 'note');
  assert.equal(secondNote.overallIndex, 1);
  const exercise = continueNoteSession(secondNote, 200);
  assert.equal(exercise.running, true);
  const finalNote = catchUpSession(exercise, 1200);
  assert.equal(finalNote.phase, 'note');
  assert.equal(finalNote.overallIndex, 3);
  assert.equal(routineTotalSeconds(finalNote), 1);
  assert.equal(continueNoteSession(finalNote, 1300).phase, 'complete');
});

test('routine sessions are trackable, previews are not, and restart gets a new run identity', () => {
  const ids = ['session-a', 'run-a'];
  const routineSession = createSession({ routine, items: [{ activeSeconds: 1, restSeconds: 0 }], now: new Date(2026, 7, 30, 9).getTime(), scheduleEntryId: 'scheduled', idFactory: () => ids.shift() });
  assert.equal(routineSession.id, 'session-a');
  assert.equal(routineSession.runRecordId, 'run-a');
  assert.equal(routineSession.dateKey, '2026-08-30');
  assert.equal(routineSession.scheduleEntryId, 'scheduled');
  const preview = createSession({ routine, items: [{ activeSeconds: 1, restSeconds: 0 }], mode: 'preview', idFactory: () => 'preview' });
  assert.equal(preview.runRecordId, null);
  assert.equal(preview.scheduleEntryId, null);
  const restartIds = ['session-b', 'run-b'];
  const restarted = restartSession({ ...routineSession, phase: 'complete', completionRecordedAt: 'done' }, new Date(2026, 7, 31, 9).getTime(), () => restartIds.shift());
  assert.equal(restarted.id, 'session-b');
  assert.equal(restarted.runRecordId, 'run-b');
  assert.equal(restarted.dateKey, '2026-08-31');
  assert.equal('completionRecordedAt' in restarted, false);
});
