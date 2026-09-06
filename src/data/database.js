import Dexie from 'dexie';

export class FitProfDatabase extends Dexie {
  constructor(name = 'fitprof') {
    super(name);
    this.version(1).stores({
      exercises: '&id,&normalizedName,type',
      routines: '&id,&normalizedName,routineType',
      blocks: '&id,routineId,&[routineId+normalizedName],&[routineId+position]',
      occurrences: '&id,blockId,exerciseId,&[blockId+position]',
      settings: '&key',
      sessions: '&key'
    });
    this.version(2).stores({
      exercises: '&id,&normalizedName,type',
      routines: '&id,&normalizedName,routineType',
      blocks: '&id,routineId,&[routineId+normalizedName],&[routineId+position]',
      occurrences: '&id,blockId,exerciseId,kind,&[blockId+position]',
      settings: '&key',
      sessions: '&key'
    }).upgrade((transaction) => transaction.table('occurrences').toCollection().modify((item) => {
      if (!item.kind) item.kind = 'exercise';
    }));
    this.version(3).stores({
      exercises: '&id,&normalizedName,type',
      routines: '&id,&normalizedName,routineType',
      blocks: '&id,routineId,&[routineId+normalizedName],&[routineId+position]',
      occurrences: '&id,blockId,exerciseId,kind,&[blockId+position]',
      settings: '&key',
      sessions: '&key'
    }).upgrade(async (transaction) => {
      const occurrences = await transaction.table('occurrences').toArray();
      const exerciseIds = [...new Set(occurrences.filter((item) => item.kind !== 'note').map((item) => item.exerciseId))];
      const exercises = await transaction.table('exercises').bulkGet(exerciseIds);
      const exerciseMap = new Map(exercises.filter(Boolean).map((exercise) => [exercise.id, exercise]));
      const updated = occurrences.map((item) => {
        if (item.kind === 'note') return item;
        const exercise = exerciseMap.get(item.exerciseId);
        return {
          ...item,
          activeSeconds: item.activeSeconds ?? exercise?.activeSeconds,
          restSeconds: item.restSeconds ?? exercise?.restSeconds
        };
      });
      if (updated.length) await transaction.table('occurrences').bulkPut(updated);
    });
    this.version(4).stores({
      exercises: '&id,&normalizedName,type',
      routines: '&id,&normalizedName,routineType',
      blocks: '&id,routineId,&[routineId+normalizedName],&[routineId+position]',
      occurrences: '&id,blockId,exerciseId,kind,&[blockId+position]',
      scheduleEntries: '&id,dateKey,routineId,[dateKey+routineId],createdAt',
      routineRuns: '&id,&sessionId,dateKey,routineId,scheduleEntryId,startedAt,completedAt',
      settings: '&key',
      sessions: '&key'
    });
  }
}

export const db = new FitProfDatabase();
