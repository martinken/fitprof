import { normalizeName } from './names.js';
import { prepareExercise, ValidationError } from './validation.js';
import { normalizeType } from './types.js';

const HEADER_ALIASES = Object.freeze({
  type: ['type', 'exercise type'],
  name: ['name', 'exercise', 'exercise name'],
  activeSeconds: ['active time', 'active', 'active seconds', 'work', 'work time', 'work seconds'],
  restSeconds: ['rest time', 'rest', 'rest seconds'],
  cues: ['cues', 'cue', 'instructions', 'notes', 'coaching cues']
});

const TYPE_ALIASES = new Map([
  ['standing', 'standing'],
  ['sitting', 'sitting'],
  ['seated', 'sitting'],
  ['warm-up', 'warm-up'],
  ['warm up', 'warm-up'],
  ['warmup', 'warm-up'],
  ['cool-down', 'cool-down'],
  ['cool down', 'cool-down'],
  ['cooldown', 'cool-down'],
  ['back', 'back']
]);

function normalizeHeader(value) {
  return String(value ?? '').trim().toLocaleLowerCase('en-US').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function canonicalType(value) {
  const normalized = normalizeType(value);
  const aliasKey = normalized.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return TYPE_ALIASES.get(aliasKey) ?? normalized;
}

export function parseSpreadsheetDuration(value) {
  const text = String(value ?? '').trim();
  if (!text) return Number.NaN;
  if (/^\d+$/.test(text)) return Number(text);
  if (!/^\d{1,2}:\d{1,2}(?::\d{1,2})?$/.test(text)) return Number.NaN;
  const parts = text.split(':').map(Number);
  if (parts.some((part) => !Number.isInteger(part))) return Number.NaN;
  if (parts.length === 2) {
    const [minutes, seconds] = parts;
    return seconds < 60 ? minutes * 60 + seconds : Number.NaN;
  }
  const [hours, minutes, seconds] = parts;
  return minutes < 60 && seconds < 60 ? hours * 3600 + minutes * 60 + seconds : Number.NaN;
}

function detectDelimiter(text) {
  const firstRecord = text.split(/\r?\n/).find((line) => line.trim()) ?? '';
  return firstRecord.includes('\t') ? '\t' : ',';
}

export function parseDelimitedText(text, delimiter = detectDelimiter(text)) {
  const records = [];
  let record = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') { field += '"'; index += 1; }
      else if (character === '"') quoted = false;
      else field += character;
      continue;
    }
    if (character === '"' && field === '') quoted = true;
    else if (character === delimiter) { record.push(field); field = ''; }
    else if (character === '\n') { record.push(field.replace(/\r$/, '')); records.push(record); record = []; field = ''; }
    else field += character;
  }
  record.push(field.replace(/\r$/, ''));
  if (record.some((value) => value !== '') || records.length === 0) records.push(record);
  if (quoted) throw new ValidationError('Spreadsheet data is invalid.', { import: 'A quoted cell is not closed.' });
  return records;
}

function mapHeaders(headers) {
  const aliases = new Map();
  for (const [field, names] of Object.entries(HEADER_ALIASES)) {
    for (const name of names) aliases.set(normalizeHeader(name), field);
  }
  const columns = {};
  headers.forEach((header, index) => {
    const field = aliases.get(normalizeHeader(header));
    if (!field) return;
    if (columns[field] !== undefined) throw new ValidationError('Spreadsheet headers are invalid.', { import: `More than one column maps to “${field}”.` });
    columns[field] = index;
  });
  const missing = Object.keys(HEADER_ALIASES).filter((field) => columns[field] === undefined);
  if (missing.length) throw new ValidationError('Spreadsheet headers are incomplete.', { import: `Missing columns: ${missing.map((field) => field === 'activeSeconds' ? 'active time' : field === 'restSeconds' ? 'rest time' : field).join(', ')}.` });
  return columns;
}

export function parseExerciseSpreadsheet(text) {
  if (!String(text ?? '').trim()) throw new ValidationError('Paste spreadsheet rows first.', { import: 'No spreadsheet data was provided.' });
  const records = parseDelimitedText(String(text).replace(/^\uFEFF/, ''));
  const headerIndex = records.findIndex((record) => record.some((value) => String(value).trim()));
  if (headerIndex < 0) throw new ValidationError('Spreadsheet data is empty.', { import: 'Include a header row and at least one exercise.' });
  const columns = mapHeaders(records[headerIndex]);
  const rows = [];

  records.slice(headerIndex + 1).forEach((record, offset) => {
    if (!record.some((value) => String(value).trim())) return;
    const rowNumber = headerIndex + offset + 2;
    const input = {
      type: canonicalType(record[columns.type]),
      name: record[columns.name] ?? '',
      activeSeconds: parseSpreadsheetDuration(record[columns.activeSeconds]),
      restSeconds: parseSpreadsheetDuration(record[columns.restSeconds]),
      cues: record[columns.cues] ?? ''
    };
    try {
      rows.push({ rowNumber, exercise: prepareExercise(input), errors: [] });
    } catch (error) {
      const messages = Object.values(error.errors ?? {}).filter(Boolean);
      rows.push({ rowNumber, exercise: { ...input, normalizedName: normalizeName(input.name) }, errors: messages.length ? messages : [error.message] });
    }
  });

  if (!rows.length) throw new ValidationError('Spreadsheet data has no exercises.', { import: 'Add at least one non-empty exercise row below the headers.' });

  const names = new Map();
  for (const row of rows) {
    if (!row.exercise.normalizedName) continue;
    const group = names.get(row.exercise.normalizedName) ?? [];
    group.push(row);
    names.set(row.exercise.normalizedName, group);
  }
  for (const group of names.values()) {
    if (group.length < 2) continue;
    for (const row of group) row.errors.push('Duplicate exercise name in pasted data.');
  }

  const exercises = rows.filter((row) => row.errors.length === 0).map((row) => row.exercise);
  return { rows, exercises, validCount: exercises.length, invalidCount: rows.length - exercises.length };
}
