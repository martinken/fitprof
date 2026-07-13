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
  }
}

export const db = new FitProfDatabase();
