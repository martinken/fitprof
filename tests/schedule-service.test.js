import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScheduleDays, decorateDay, selectUncompletedScheduleEntry } from '../src/services/schedule-service.js';

const routines = [{ id: 'r1', name: 'Current Pilates', routineType: 'pilates' }];
const entry = { id: 's1', dateKey: '2026-08-30', routineId: 'r1', routineNameSnapshot: 'Old name', routineTypeSnapshot: 'strength', createdAt: '2026-01-01T00:00:00Z' };
const sameDayRun = { id: 'run1', sessionId: 'one', dateKey: '2026-08-30', routineId: 'r1', scheduleEntryId: 's1', routineNameSnapshot: 'Run name', routineTypeSnapshot: 'pilates', startedAt: '2026-08-30T10:00:00Z' };
const otherDayRun = { ...sameDayRun, id: 'run2', sessionId: 'two', dateKey: '2026-08-31', startedAt: '2026-08-31T10:00:00Z' };

test('same-day linked runs change their scheduled item to ran', () => {
  const days = buildScheduleDays({ entries: [entry], runs: [sameDayRun] }, routines);
  assert.equal(days.get('2026-08-30').length, 1);
  assert.equal(days.get('2026-08-30')[0].runCount, 1);
  assert.equal(days.get('2026-08-30')[0].name, 'Current Pilates');
});

test('a run on another day remains visible separately', () => {
  const days = buildScheduleDays({ entries: [entry], runs: [otherDayRun] }, routines);
  assert.equal(days.get('2026-08-30')[0].completedElsewhere, true);
  assert.equal(days.get('2026-08-31')[0].kind, 'run');
});

test('day details show linked completion as the scheduled item status only', () => {
  const day = decorateDay({ entries: [entry], runs: [sameDayRun], linkedRuns: [sameDayRun] }, routines);
  assert.equal(day.entries[0].linkedRuns.length, 1);
  assert.equal(day.runs.length, 0);
});

test('ad-hoc runs claim the earliest matching schedule entry that has not run', () => {
  const later = { ...entry, id: 's2', createdAt: '2026-01-02T00:00:00Z' };
  assert.equal(selectUncompletedScheduleEntry([later, entry], []), entry);
  assert.equal(selectUncompletedScheduleEntry([later, entry], [sameDayRun]), later);
  assert.equal(selectUncompletedScheduleEntry([later, entry], [sameDayRun, { ...sameDayRun, id: 'run2', scheduleEntryId: later.id }]), null);
});

test('deleted routines use readable snapshots and are unavailable', () => {
  const day = decorateDay({ entries: [{ ...entry, routineId: null }], runs: [] }, []);
  assert.equal(day.entries[0].name, 'Old name');
  assert.equal(day.entries[0].available, false);
});

test('manually recorded runs appear as independent run items', () => {
  const manual = { ...sameDayRun, id: 'manual', sessionId: 'manual:manual', scheduleEntryId: null, completionReason: 'manual' };
  const days = buildScheduleDays({ entries: [], runs: [manual] }, routines);
  assert.equal(days.get('2026-08-30')[0].kind, 'run');
  assert.equal(days.get('2026-08-30')[0].run.completionReason, 'manual');
});
