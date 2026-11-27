import { routineTypeColorKey } from '../domain/routine-colors.js';

function routineDetails(record, routineMap) {
  const routine = record.routineId ? routineMap.get(record.routineId) : null;
  const name = routine?.name ?? record.routineNameSnapshot;
  const type = routine?.routineType ?? record.routineTypeSnapshot;
  return {
    name,
    type,
    colorKey: routineTypeColorKey(type),
    routineId: routine?.id ?? null,
    available: Boolean(routine)
  };
}

export function selectUncompletedScheduleEntry(entries = [], linkedRuns = []) {
  const completedEntryIds = new Set(linkedRuns.map((run) => run.scheduleEntryId).filter(Boolean));
  return [...entries]
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
    .find((entry) => !completedEntryIds.has(entry.id)) ?? null;
}

export function decorateDay({ entries = [], runs = [], linkedRuns = runs }, routines = []) {
  const routineMap = new Map(routines.map((routine) => [routine.id, routine]));
  const entryIds = new Set(entries.map((entry) => entry.id));
  return {
    entries: entries.map((entry) => ({
      ...entry,
      ...routineDetails(entry, routineMap),
      linkedRuns: linkedRuns.filter((run) => run.scheduleEntryId === entry.id)
    })).sort((left, right) => left.name.localeCompare(right.name) || left.createdAt.localeCompare(right.createdAt)),
    runs: runs.filter((run) => !run.scheduleEntryId || !entryIds.has(run.scheduleEntryId))
      .map((run) => ({ ...run, ...routineDetails(run, routineMap) }))
      .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
  };
}

export function buildScheduleDays({ entries = [], runs = [] }, routines = []) {
  const routineMap = new Map(routines.map((routine) => [routine.id, routine]));
  const runsBySchedule = new Map();
  for (const run of runs) {
    if (!run.scheduleEntryId) continue;
    const linked = runsBySchedule.get(run.scheduleEntryId) ?? [];
    linked.push(run);
    runsBySchedule.set(run.scheduleEntryId, linked);
  }
  const days = new Map();
  const add = (dateKey, item) => days.set(dateKey, [...(days.get(dateKey) ?? []), item]);

  for (const entry of entries) {
    const details = routineDetails(entry, routineMap);
    const sameDayRuns = (runsBySchedule.get(entry.id) ?? []).filter((run) => run.dateKey === entry.dateKey);
    add(entry.dateKey, {
      id: entry.id,
      kind: 'scheduled',
      entry,
      ...details,
      runCount: sameDayRuns.length,
      completedElsewhere: (runsBySchedule.get(entry.id) ?? []).some((run) => run.dateKey !== entry.dateKey)
    });
  }
  for (const run of runs) {
    const linkedSameDay = run.scheduleEntryId && entries.some((entry) => entry.id === run.scheduleEntryId && entry.dateKey === run.dateKey);
    if (linkedSameDay) continue;
    add(run.dateKey, { id: run.id, kind: 'run', run, ...routineDetails(run, routineMap), runCount: 1 });
  }
  for (const items of days.values()) items.sort((left, right) => left.name.localeCompare(right.name));
  return days;
}
