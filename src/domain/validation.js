import { DEFAULT_SETTINGS, FONTS, THEMES, UI_SIZES } from './constants.js';
import { cleanName, normalizeName } from './names.js';
import { MAX_TYPE_LENGTH, normalizeType, typeIsRetired } from './types.js';

const MAX_NAME = 100;
const MAX_CUES = 4000;
const MAX_SECONDS = 3599;

export class ValidationError extends Error {
  constructor(message, errors = {}) {
    super(message);
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

export function validSeconds(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= MAX_SECONDS;
}

export function validateExercise(input = {}) {
  const errors = {};
  const name = cleanName(input.name);
  if (!name) errors.name = 'Name is required.';
  else if (name.length > MAX_NAME) errors.name = `Name must be ${MAX_NAME} characters or fewer.`;
  if (!validSeconds(input.activeSeconds)) errors.activeSeconds = `Use a whole number from 0 to ${MAX_SECONDS}.`;
  if (!validSeconds(input.restSeconds)) errors.restSeconds = `Use a whole number from 0 to ${MAX_SECONDS}.`;
  if (String(input.cues ?? '').length > MAX_CUES) errors.cues = `Cues must be ${MAX_CUES} characters or fewer.`;
  const type = normalizeType(input.type);
  if (!type) errors.type = 'Exercise type is required.';
  else if (typeIsRetired(type)) errors.type = 'Choose a specific exercise type.';
  else if (type.length > MAX_TYPE_LENGTH) errors.type = `Type must be ${MAX_TYPE_LENGTH} characters or fewer.`;
  return errors;
}

export function prepareExercise(input, id = input.id) {
  const errors = validateExercise(input);
  if (Object.keys(errors).length) throw new ValidationError('Exercise is invalid.', errors);
  const name = cleanName(input.name);
  return {
    ...(id ? { id } : {}),
    name,
    normalizedName: normalizeName(name),
    activeSeconds: Number(input.activeSeconds),
    restSeconds: Number(input.restSeconds),
    cues: String(input.cues ?? ''),
    type: normalizeType(input.type)
  };
}

export function validateRoutine(input = {}) {
  const errors = {};
  const name = cleanName(input.name);
  if (!name) errors.name = 'Name is required.';
  else if (name.length > MAX_NAME) errors.name = `Name must be ${MAX_NAME} characters or fewer.`;
  const routineType = normalizeType(input.routineType);
  if (!routineType) errors.routineType = 'Routine type is required.';
  else if (typeIsRetired(routineType)) errors.routineType = 'Choose a specific routine type.';
  else if (routineType.length > MAX_TYPE_LENGTH) errors.routineType = `Routine type must be ${MAX_TYPE_LENGTH} characters or fewer.`;
  return errors;
}

export function prepareRoutine(input, id = input.id) {
  const errors = validateRoutine(input);
  if (Object.keys(errors).length) throw new ValidationError('Routine is invalid.', errors);
  const name = cleanName(input.name);
  return { ...(id ? { id } : {}), name, normalizedName: normalizeName(name), routineType: normalizeType(input.routineType) };
}

export function validateBlock(input = {}) {
  const errors = {};
  const name = cleanName(input.name);
  if (!name) errors.name = 'Block name is required.';
  else if (name.length > MAX_NAME) errors.name = `Name must be ${MAX_NAME} characters or fewer.`;
  const type = normalizeType(input.type);
  if (!type) errors.type = 'Block type is required.';
  else if (typeIsRetired(type)) errors.type = 'Choose a specific block type.';
  else if (type.length > MAX_TYPE_LENGTH) errors.type = `Type must be ${MAX_TYPE_LENGTH} characters or fewer.`;
  return errors;
}

export function validateOccurrence(input = {}) {
  const errors = {};
  if (!input.blockId) errors.blockId = 'Block is required.';
  if (!input.exerciseId) errors.exerciseId = 'Exercise is required.';
  if (!validSeconds(input.activeSeconds)) errors.activeSeconds = `Use a whole number from 0 to ${MAX_SECONDS}.`;
  if (!validSeconds(input.restSeconds)) errors.restSeconds = `Use a whole number from 0 to ${MAX_SECONDS}.`;
  if (String(input.extraCues ?? '').length > MAX_CUES) errors.extraCues = `Extra cues must be ${MAX_CUES} characters or fewer.`;
  return errors;
}

export function validateNote(input = {}) {
  const errors = {};
  if (!input.blockId) errors.blockId = 'Block is required.';
  if (String(input.text ?? '').length > MAX_CUES) errors.text = `Notes must be ${MAX_CUES} characters or fewer.`;
  return errors;
}

export function validateSettings(input = {}) {
  const errors = {};
  if (!UI_SIZES.includes(input.uiSize)) errors.uiSize = 'Choose a valid interface size.';
  if (!THEMES.includes(input.theme)) errors.theme = 'Choose a valid theme.';
  if (!FONTS.includes(input.font)) errors.font = 'Choose a valid font.';
  return errors;
}

export function normalizeStoredSettings(input = {}) {
  return {
    ...input,
    uiSize: UI_SIZES.includes(input.uiSize) ? input.uiSize : DEFAULT_SETTINGS.uiSize,
    theme: THEMES.includes(input.theme) ? input.theme : DEFAULT_SETTINGS.theme,
    font: FONTS.includes(input.font) ? input.font : DEFAULT_SETTINGS.font
  };
}
