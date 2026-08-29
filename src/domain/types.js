import { cleanName } from './names.js';

export const MAX_TYPE_LENGTH = 100;

const RETIRED_TYPES = new Set(['mixed']);

export function normalizeType(value = '') {
  return cleanName(value).toLocaleLowerCase('en-US');
}

export function formatTypeLabel(value = '') {
  const normalized = normalizeType(value);
  return normalized ? normalized[0].toLocaleUpperCase('en-US') + normalized.slice(1) : '';
}

export function formatBlockTypeTransition(currentType, nextType) {
  const current = normalizeType(currentType);
  const next = normalizeType(nextType);
  if (!current || !next || current === next) return '';
  return `${formatTypeLabel(current)} → ${formatTypeLabel(next)}`;
}

export function collectTypes(...collections) {
  const types = new Set();
  for (const collection of collections) {
    for (const item of collection ?? []) {
      const type = normalizeType(typeof item === 'string' ? item : item?.type);
      if (type && !RETIRED_TYPES.has(type)) types.add(type);
    }
  }
  return [...types].sort((left, right) => left.localeCompare(right, 'en-US'));
}

export function collectRoutineTypes(routines = [], builtInTypes = []) {
  return collectTypes(builtInTypes, routines.map((routine) => routine?.routineType));
}

export function typeIsRetired(value) {
  return RETIRED_TYPES.has(normalizeType(value));
}

export function typesMatch(left, right) {
  const normalizedLeft = normalizeType(left);
  const normalizedRight = normalizeType(right);
  return Boolean(normalizedLeft && normalizedRight && normalizedLeft === normalizedRight);
}

export function groupExercisesForBlock(exercises, blockType, query = '') {
  const normalizedQuery = cleanName(query).toLocaleLowerCase('en-US');
  const filtered = (exercises ?? []).filter((exercise) => {
    if (!normalizedQuery) return true;
    const searchText = [exercise.name, exercise.cues, exercise.type]
      .map((value) => String(value ?? '').toLocaleLowerCase('en-US'))
      .join('\n');
    return searchText.includes(normalizedQuery);
  });
  return {
    matching: filtered.filter((exercise) => typesMatch(blockType, exercise.type)),
    other: filtered.filter((exercise) => !typesMatch(blockType, exercise.type))
  };
}
