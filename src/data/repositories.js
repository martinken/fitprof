import { createId, cleanName, normalizeName } from '../domain/names.js';
import { DEFAULT_SETTINGS, ROUTINE_TYPES } from '../domain/constants.js';
import { flattenRoutine, routineDuration } from '../domain/duration.js';
import { ordered } from '../domain/ordering.js';
import { createExerciseCopyRecord } from '../domain/exercise-copy.js';
import { createRoutineCopyRecords } from '../domain/routine-copy.js';
import {
  prepareExercise,
  prepareRoutine,
  validateBlock,
  validateNote,
  validateOccurrence,
  normalizeStoredSettings,
  validateSettings,
  ValidationError
} from '../domain/validation.js';
import { collectRoutineTypes, collectTypes, normalizeType } from '../domain/types.js';
import { dateKeyFromDate, isDateKey, parseDateKey } from '../domain/calendar.js';
import { selectUncompletedScheduleEntry } from '../services/schedule-service.js';

function duplicateMessage(error, label) {
  if (error?.name === 'ConstraintError') throw duplicateNameError(label);
  throw error;
}

function duplicateNameError(label) {
  return new ValidationError(`${label} name is already in use.`, { name: 'Choose a unique name.' });
}

async function assertUniqueBlockName(table, block) {
  const existing = await table.where('[routineId+normalizedName]').equals([block.routineId, block.normalizedName]).first();
  if (existing && existing.id !== block.id) throw duplicateNameError('Block');
}

async function rewritePositions(table, parentKey, parentId, items) {
  const sorted = ordered(items);
  const numericPositions = sorted.map((item) => item.position).filter(Number.isFinite);
  const temporaryStart = (numericPositions.length ? Math.min(...numericPositions) : 0) - 1;
  await table.bulkPut(sorted.map((item, index) => ({ ...item, position: temporaryStart - index })));
  await table.bulkPut(sorted.map((item, index) => ({ ...item, [parentKey]: parentId, position: index })));
}

export function createRepositories(database) {
  const exercises = {
    async list() {
      const [records, occurrences] = await Promise.all([
        database.exercises.orderBy('normalizedName').toArray(),
        database.occurrences.toArray()
      ]);
      const counts = occurrences.filter((item) => item.kind !== 'note').reduce((map, item) => map.set(item.exerciseId, (map.get(item.exerciseId) ?? 0) + 1), new Map());
      return records.map((record) => ({ ...record, usageCount: counts.get(record.id) ?? 0 }));
    },
    get(id) { return database.exercises.get(id); },
    async save(input) {
      const record = prepareExercise(input, input.id ?? createId());
      try { await database.exercises.put(record); } catch (error) { duplicateMessage(error, 'Exercise'); }
      return record;
    },
    async copy(id, name) {
      try {
        return await database.transaction('rw', database.exercises, async () => {
          const source = await database.exercises.get(id);
          if (!source) throw new ValidationError('Exercise no longer exists.', { form: 'The source exercise could not be found.' });
          const copy = createExerciseCopyRecord(source, name);
          await database.exercises.add(copy);
          return copy;
        });
      } catch (error) { duplicateMessage(error, 'Exercise'); }
    },
    async references(id) {
      const occurrences = (await database.occurrences.where('exerciseId').equals(id).toArray()).filter((item) => item.kind !== 'note');
      const blocks = await database.blocks.bulkGet([...new Set(occurrences.map((item) => item.blockId))]);
      const routines = await database.routines.bulkGet([...new Set(blocks.filter(Boolean).map((block) => block.routineId))]);
      return routines.filter(Boolean).sort((a, b) => a.normalizedName.localeCompare(b.normalizedName));
    },
    async remove(id) {
      const references = await this.references(id);
      if (references.length) {
        throw new ValidationError('Exercise is used by one or more routines.', {
          references: `Remove it from: ${references.map((routine) => routine.name).join(', ')}.`
        });
      }
      await database.exercises.delete(id);
    }
  };

  const routines = {
    async list() {
      const records = await database.routines.orderBy('normalizedName').toArray();
      return Promise.all(records.map(async (routine) => {
        const graph = await this.graph(routine.id);
        return {
          ...routine,
          blockCount: graph.blocks.length,
          exerciseCount: graph.items.filter((item) => item.kind !== 'note').length,
          noteCount: graph.items.filter((item) => item.kind === 'note').length,
          durationSeconds: routineDuration(graph.items)
        };
      }));
    },
    get(id) { return database.routines.get(id); },
    async save(input) {
      const record = prepareRoutine(input, input.id ?? createId());
      try {
        await database.transaction('rw', database.routines, database.scheduleEntries, async () => {
          await database.routines.put(record);
          await database.scheduleEntries.where('routineId').equals(record.id).modify({
            routineNameSnapshot: record.name,
            routineTypeSnapshot: record.routineType,
            updatedAt: new Date().toISOString()
          });
        });
      } catch (error) { duplicateMessage(error, 'Routine'); }
      return record;
    },
    async graph(id) {
      const routine = await database.routines.get(id);
      if (!routine) return null;
      const blocks = ordered(await database.blocks.where('routineId').equals(id).toArray());
      const blockIds = blocks.map((block) => block.id);
      const occurrences = blockIds.length
        ? ordered((await Promise.all(blockIds.map((blockId) => database.occurrences.where('blockId').equals(blockId).toArray()))).flat())
        : [];
      const exerciseIds = occurrences.filter((item) => item.kind !== 'note').map((item) => item.exerciseId);
      const exerciseRecords = await database.exercises.bulkGet([...new Set(exerciseIds)]);
      const exerciseList = exerciseRecords.filter(Boolean);
      return { routine, blocks, occurrences, exercises: exerciseList, items: flattenRoutine(routine, blocks, occurrences, exerciseList) };
    },
    async copy(id, name) {
      try {
        return await database.transaction('rw', database.routines, database.blocks, database.occurrences, async () => {
          const routine = await database.routines.get(id);
          if (!routine) throw new ValidationError('Routine no longer exists.', { form: 'The source routine could not be found.' });
          const blocks = ordered(await database.blocks.where('routineId').equals(id).toArray());
          const occurrences = blocks.length
            ? ordered((await Promise.all(blocks.map((block) => database.occurrences.where('blockId').equals(block.id).toArray()))).flat())
            : [];
          const copy = createRoutineCopyRecords({ routine, blocks, occurrences }, name);
          await database.routines.add(copy.routine);
          if (copy.blocks.length) await database.blocks.bulkAdd(copy.blocks);
          if (copy.occurrences.length) await database.occurrences.bulkAdd(copy.occurrences);
          return copy.routine;
        });
      } catch (error) { duplicateMessage(error, 'Routine'); }
    },
    async remove(id) {
      await database.transaction('rw', database.routines, database.blocks, database.occurrences, database.scheduleEntries, database.routineRuns, async () => {
        const blocks = await database.blocks.where('routineId').equals(id).toArray();
        for (const block of blocks) await database.occurrences.where('blockId').equals(block.id).delete();
        await database.blocks.where('routineId').equals(id).delete();
        await database.scheduleEntries.where('routineId').equals(id).modify({ routineId: null });
        await database.routineRuns.where('routineId').equals(id).modify({ routineId: null });
        await database.routines.delete(id);
      });
    },
    async addBlock(routineId, input) {
      const errors = validateBlock(input);
      if (Object.keys(errors).length) throw new ValidationError('Block is invalid.', errors);
      const name = cleanName(input.name);
      const block = { id: createId(), routineId, name, normalizedName: normalizeName(name), type: normalizeType(input.type) };
      return database.transaction('rw', database.blocks, async () => {
        await assertUniqueBlockName(database.blocks, block);
        const siblings = ordered(await database.blocks.where('routineId').equals(routineId).toArray());
        if (siblings.some((item, position) => item.position !== position)) {
          await rewritePositions(database.blocks, 'routineId', routineId, siblings);
        }
        const positionedBlock = { ...block, position: siblings.length };
        await database.blocks.add(positionedBlock);
        return positionedBlock;
      });
    },
    async updateBlock(input) {
      const errors = validateBlock(input);
      if (Object.keys(errors).length) throw new ValidationError('Block is invalid.', errors);
      const name = cleanName(input.name);
      const block = { ...input, name, normalizedName: normalizeName(name), type: normalizeType(input.type) };
      return database.transaction('rw', database.blocks, async () => {
        await assertUniqueBlockName(database.blocks, block);
        await database.blocks.put(block);
        return block;
      });
    },
    async removeBlock(blockId) {
      const block = await database.blocks.get(blockId);
      if (!block) return;
      await database.transaction('rw', database.blocks, database.occurrences, async () => {
        await database.occurrences.where('blockId').equals(blockId).delete();
        await database.blocks.delete(blockId);
        const remaining = await database.blocks.where('routineId').equals(block.routineId).toArray();
        await rewritePositions(database.blocks, 'routineId', block.routineId, remaining);
      });
    },
    async reorderBlocks(routineId, blockIds) {
      await database.transaction('rw', database.blocks, async () => {
        const records = await database.blocks.bulkGet(blockIds);
        await rewritePositions(database.blocks, 'routineId', routineId, records.filter(Boolean).map((item, position) => ({ ...item, position })));
      });
    },
    async addOccurrence(blockId, exerciseId, extraCues = '') {
      const block = await database.blocks.get(blockId);
      const exercise = await database.exercises.get(exerciseId);
      const activeSeconds = exercise?.activeSeconds;
      const restSeconds = exercise?.restSeconds;
      const errors = validateOccurrence({ blockId, exerciseId, activeSeconds, restSeconds, extraCues });
      if (!block) errors.blockId = 'Block does not exist.';
      if (!exercise) errors.exerciseId = 'Exercise does not exist.';
      if (Object.keys(errors).length) throw new ValidationError('Exercise occurrence is invalid.', errors);
      const position = await database.occurrences.where('blockId').equals(blockId).count();
      const occurrence = { id: createId(), blockId, kind: 'exercise', exerciseId, activeSeconds, restSeconds, extraCues: String(extraCues), position };
      await database.occurrences.add(occurrence);
      return occurrence;
    },
    async updateOccurrence(input) {
      const block = await database.blocks.get(input.blockId);
      const exercise = await database.exercises.get(input.exerciseId);
      const errors = validateOccurrence(input);
      if (!block) errors.blockId = 'Block does not exist.';
      if (!exercise) errors.exerciseId = 'Exercise does not exist.';
      if (Object.keys(errors).length) throw new ValidationError('Exercise occurrence is invalid.', errors);
      const occurrence = {
        ...input,
        kind: 'exercise',
        activeSeconds: Number(input.activeSeconds),
        restSeconds: Number(input.restSeconds),
        extraCues: String(input.extraCues ?? '')
      };
      await database.occurrences.put(occurrence);
      return occurrence;
    },
    async addNote(blockId, text = '') {
      const block = await database.blocks.get(blockId);
      const errors = validateNote({ blockId, text });
      if (!block) errors.blockId = 'Block does not exist.';
      if (Object.keys(errors).length) throw new ValidationError('Note is invalid.', errors);
      const position = await database.occurrences.where('blockId').equals(blockId).count();
      const note = { id: createId(), blockId, kind: 'note', text: String(text), position };
      await database.occurrences.add(note);
      return note;
    },
    async updateNote(input) {
      const block = await database.blocks.get(input.blockId);
      const errors = validateNote(input);
      if (!block) errors.blockId = 'Block does not exist.';
      if (Object.keys(errors).length) throw new ValidationError('Note is invalid.', errors);
      const note = { id: input.id, blockId: input.blockId, kind: 'note', text: String(input.text ?? ''), position: input.position };
      await database.occurrences.put(note);
      return note;
    },
    async removeOccurrence(id) {
      const occurrence = await database.occurrences.get(id);
      if (!occurrence) return;
      await database.transaction('rw', database.occurrences, async () => {
        await database.occurrences.delete(id);
        const remaining = await database.occurrences.where('blockId').equals(occurrence.blockId).toArray();
        await rewritePositions(database.occurrences, 'blockId', occurrence.blockId, remaining);
      });
    },
    async reorderOccurrences(blockId, occurrenceIds) {
      await database.transaction('rw', database.occurrences, async () => {
        const records = await database.occurrences.bulkGet(occurrenceIds);
        await rewritePositions(database.occurrences, 'blockId', blockId, records.filter(Boolean).map((item, position) => ({ ...item, position })));
      });
    }
  };

  const settings = {
    async get() {
      const stored = await database.settings.get('preferences');
      return normalizeStoredSettings({ ...DEFAULT_SETTINGS, ...(stored ?? {}) });
    },
    async save(input) {
      const next = { key: 'preferences', uiSize: input.uiSize, theme: input.theme, font: input.font };
      const errors = validateSettings(next);
      if (Object.keys(errors).length) throw new ValidationError('Settings are invalid.', errors);
      await database.settings.put(next);
      return next;
    }
  };

  const sessions = {
    get() { return database.sessions.get('active'); },
    save(session) { return database.sessions.put({ ...session, key: 'active' }); },
    clear() { return database.sessions.delete('active'); }
  };

  const types = {
    async list() {
      const [exerciseTypes, blockTypes] = await Promise.all([
        database.exercises.toArray(),
        database.blocks.toArray()
      ]);
      return collectTypes(exerciseTypes, blockTypes);
    }
  };

  const routineTypes = {
    async list() {
      const routines = await database.routines.toArray();
      return collectRoutineTypes(routines, ROUTINE_TYPES);
    }
  };

  function requireDateKey(value) {
    if (!isDateKey(value)) throw new ValidationError('Schedule date is invalid.', { dateKey: 'Choose a real calendar date.' });
    return value;
  }

  const schedule = {
    async listRange(firstDateKey, lastDateKey) {
      requireDateKey(firstDateKey);
      requireDateKey(lastDateKey);
      if (firstDateKey > lastDateKey) throw new ValidationError('Schedule range is invalid.');
      const [entries, runs] = await Promise.all([
        database.scheduleEntries.where('dateKey').between(firstDateKey, lastDateKey, true, true).toArray(),
        database.routineRuns.where('dateKey').between(firstDateKey, lastDateKey, true, true).toArray()
      ]);
      return { entries, runs };
    },
    async getDay(dateKey) {
      requireDateKey(dateKey);
      const [entries, runs] = await Promise.all([
        database.scheduleEntries.where('dateKey').equals(dateKey).toArray(),
        database.routineRuns.where('dateKey').equals(dateKey).toArray()
      ]);
      const entryIds = entries.map((entry) => entry.id);
      const linkedRuns = entryIds.length ? await database.routineRuns.where('scheduleEntryId').anyOf(entryIds).toArray() : [];
      return { entries, runs, linkedRuns };
    },
    get(id) { return database.scheduleEntries.get(id); },
    async add(dateKey, routineId, now = new Date()) {
      requireDateKey(dateKey);
      const routine = await database.routines.get(routineId);
      if (!routine) throw new ValidationError('Routine no longer exists.', { routineId: 'Choose an available routine.' });
      const timestamp = new Date(now).toISOString();
      const entry = {
        id: createId(),
        dateKey,
        routineId: routine.id,
        routineNameSnapshot: routine.name,
        routineTypeSnapshot: routine.routineType,
        createdAt: timestamp,
        updatedAt: timestamp
      };
      await database.scheduleEntries.add(entry);
      return entry;
    },
    async addRun(dateKey, routineId, recordedAt = new Date()) {
      requireDateKey(dateKey);
      const routine = await database.routines.get(routineId);
      if (!routine) throw new ValidationError('Routine no longer exists.', { routineId: 'Choose an available routine.' });
      const recorded = new Date(recordedAt);
      if (Number.isNaN(recorded.getTime())) throw new ValidationError('Recorded time is invalid.');
      const id = createId();
      const nominalTime = parseDateKey(dateKey).toISOString();
      const run = {
        id,
        sessionId: `manual:${id}`,
        dateKey,
        routineId: routine.id,
        routineNameSnapshot: routine.name,
        routineTypeSnapshot: routine.routineType,
        scheduleEntryId: null,
        startedAt: nominalTime,
        completedAt: nominalTime,
        recordedAt: recorded.toISOString(),
        completionReason: 'manual',
        completionPercent: 100
      };
      await database.routineRuns.add(run);
      return run;
    },
    async remove(id) {
      await database.transaction('rw', database.scheduleEntries, database.routineRuns, async () => {
        await database.scheduleEntries.delete(id);
        await database.routineRuns.where('scheduleEntryId').equals(id).modify({ scheduleEntryId: null });
      });
    },
    removeRun(id) { return database.routineRuns.delete(id); },
    async recordCompletion(session, completedAt = Date.now()) {
      if (!session || session.mode !== 'routine' || session.phase !== 'complete' || !session.id || !session.runRecordId) return { session, run: null };
      const completed = new Date(completedAt);
      if (Number.isNaN(completed.getTime())) throw new ValidationError('Completion time is invalid.');
      const started = new Date(session.startedAt);
      if (Number.isNaN(started.getTime()) || !isDateKey(session.dateKey)) throw new ValidationError('Session tracking data is invalid.');
      return database.transaction('rw', database.routineRuns, database.sessions, database.routines, database.scheduleEntries, async () => {
        const existing = await database.routineRuns.where('sessionId').equals(session.id).first();
        const completedSession = { ...session, completionRecordedAt: session.completionRecordedAt ?? completed.toISOString(), key: 'active' };
        if (existing) {
          await database.sessions.put(completedSession);
          return { session: completedSession, run: existing };
        }
        const [currentRoutine, explicitScheduleEntry] = await Promise.all([
          session.routine?.id ? database.routines.get(session.routine.id) : null,
          session.scheduleEntryId ? database.scheduleEntries.get(session.scheduleEntryId) : null
        ]);
        let currentScheduleEntry = explicitScheduleEntry;
        if (!session.scheduleEntryId && currentRoutine) {
          const candidates = await database.scheduleEntries
            .where('[dateKey+routineId]')
            .equals([session.dateKey, currentRoutine.id])
            .toArray();
          const candidateIds = candidates.map((entry) => entry.id);
          const linkedRuns = candidateIds.length
            ? await database.routineRuns.where('scheduleEntryId').anyOf(candidateIds).toArray()
            : [];
          currentScheduleEntry = selectUncompletedScheduleEntry(candidates, linkedRuns);
        }
        const run = {
          id: session.runRecordId,
          sessionId: session.id,
          dateKey: session.dateKey ?? dateKeyFromDate(started),
          routineId: currentRoutine?.id ?? null,
          routineNameSnapshot: String(session.routine?.name ?? 'Deleted routine'),
          routineTypeSnapshot: normalizeType(session.routine?.routineType),
          scheduleEntryId: currentScheduleEntry?.id ?? null,
          startedAt: started.toISOString(),
          completedAt: completed.toISOString(),
          recordedAt: completed.toISOString(),
          completionReason: session.completionReason === 'ended-early' ? 'ended-early' : 'finished',
          completionPercent: session.completionReason === 'ended-early' ? Math.min(100, Math.max(0, Math.round(Number(session.completionPercent) || 0))) : 100
        };
        await database.routineRuns.add(run);
        await database.sessions.put(completedSession);
        return { session: completedSession, run };
      });
    },
    async futureReferenceCount(routineId, todayKey = dateKeyFromDate()) {
      requireDateKey(todayKey);
      return database.scheduleEntries.where('routineId').equals(routineId).filter((entry) => entry.dateKey >= todayKey).count();
    }
  };

  return { exercises, routines, settings, sessions, types, routineTypes, schedule, database };
}
