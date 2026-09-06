import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKeyFromDate, isDateKey, isMonthKey, monthGrid, shiftMonth, visibleMonthRange } from '../src/domain/calendar.js';
import { routineTypeColorKey } from '../src/domain/routine-colors.js';

test('calendar validates real local dates and leap days', () => {
  assert.equal(isDateKey('2024-02-29'), true);
  assert.equal(isDateKey('2023-02-29'), false);
  assert.equal(isDateKey('2026-13-01'), false);
  assert.equal(isMonthKey('2026-08'), true);
  assert.equal(isMonthKey('2026-8'), false);
});

test('month navigation crosses year boundaries and grid is Monday-first with 42 days', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  const grid = monthGrid('2026-08');
  assert.equal(grid.length, 42);
  assert.equal(grid[0].date.getDay(), 1);
  assert.deepEqual(visibleMonthRange('2026-08'), { firstDateKey: '2026-07-27', lastDateKey: '2026-09-06' });
});

test('date keys use local calendar fields', () => {
  const local = new Date(2026, 7, 30, 23, 30);
  assert.equal(dateKeyFromDate(local), '2026-08-30');
});

test('routine colors are fixed for built-ins and stable for normalized custom types', () => {
  assert.equal(routineTypeColorKey('Pilates'), 'pink');
  assert.equal(routineTypeColorKey(' strength '), 'blue');
  assert.equal(routineTypeColorKey('Yoga'), 'violet');
  assert.equal(routineTypeColorKey('HIIT'), 'orange');
  assert.equal(routineTypeColorKey(' Mobility   Flow '), routineTypeColorKey('mobility flow'));
});
