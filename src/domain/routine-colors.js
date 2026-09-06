import { normalizeType } from './types.js';

export const ROUTINE_TYPE_COLORS = Object.freeze({
  pink: '#E879B0',
  blue: '#5B8DEF',
  violet: '#9B7CF4',
  orange: '#F59E5B',
  teal: '#35B8A0',
  yellow: '#D5B449',
  red: '#E16D6D',
  cyan: '#4AA8C7'
});

const BUILT_IN_COLORS = Object.freeze({
  pilates: 'pink',
  strength: 'blue',
  yoga: 'violet',
  hiit: 'orange'
});
const CUSTOM_COLORS = ['teal', 'yellow', 'red', 'cyan'];

function hashText(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function routineTypeColorKey(value) {
  const type = normalizeType(value);
  if (BUILT_IN_COLORS[type]) return BUILT_IN_COLORS[type];
  return CUSTOM_COLORS[hashText(type || 'routine') % CUSTOM_COLORS.length];
}

export function routineTypeColor(value) {
  return ROUTINE_TYPE_COLORS[routineTypeColorKey(value)];
}
