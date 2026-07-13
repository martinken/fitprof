import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDelimitedText, parseExerciseSpreadsheet, parseSpreadsheetDuration } from '../src/domain/spreadsheet-import.js';

test('Google Sheets TSV headers, aliases, types, and durations are normalized', () => {
  const pasted = [
    '',
    'Exercise Type\tExercise Name\tWork\tRest Seconds\tInstructions',
    'Warmup\tMarch in Place\t1:30\t15\tKeep the chest tall',
    'seated\tChair Fold\t45\t0\tBreathe steadily'
  ].join('\n');
  const result = parseExerciseSpreadsheet(pasted);
  assert.equal(result.invalidCount, 0);
  assert.equal(result.validCount, 2);
  assert.deepEqual(result.exercises[0], {
    name: 'March in Place',
    normalizedName: 'march in place',
    activeSeconds: 90,
    restSeconds: 15,
    cues: 'Keep the chest tall',
    type: 'warm-up'
  });
  assert.equal(result.exercises[1].type, 'sitting');
});

test('CSV parsing preserves commas, quotes, and newlines inside quoted cues', () => {
  const csv = 'type,name,active time,rest time,cues\nstanding,Squat,30,10,"Stay tall, then say ""up"".\nBreathe out."';
  const result = parseExerciseSpreadsheet(csv);
  assert.equal(result.invalidCount, 0);
  assert.equal(result.exercises[0].cues, 'Stay tall, then say "up".\nBreathe out.');
  assert.equal(parseDelimitedText(csv).length, 2);
});

test('duration parsing accepts seconds and clock formats but rejects malformed clocks', () => {
  assert.equal(parseSpreadsheetDuration('75'), 75);
  assert.equal(parseSpreadsheetDuration('1:15'), 75);
  assert.equal(parseSpreadsheetDuration('0:01:05'), 65);
  assert.equal(Number.isNaN(parseSpreadsheetDuration('1:75')), true);
  assert.equal(Number.isNaN(parseSpreadsheetDuration('1.5')), true);
});

test('invalid rows are reported by spreadsheet row without discarding valid previews', () => {
  const pasted = [
    'type\tname\tactive\trest\tcues',
    'standing\tValid Move\t30\t10\tGood form',
    '\tBad Type\t30\t10\tNope',
    'back\tBad Time\tseconds\t10\tNope'
  ].join('\n');
  const result = parseExerciseSpreadsheet(pasted);
  assert.equal(result.validCount, 1);
  assert.equal(result.invalidCount, 2);
  assert.deepEqual(result.rows.map((row) => row.rowNumber), [2, 3, 4]);
  assert.match(result.rows[1].errors.join(' '), /type is required/i);
  assert.match(result.rows[2].errors.join(' '), /whole number/i);
});

test('new spreadsheet types are accepted and normalized for the dynamic catalog', () => {
  const result = parseExerciseSpreadsheet('type\tname\tactive\trest\tcues\n  Balance   Work \tSingle Leg Reach\t30\t10\tStay tall');
  assert.equal(result.invalidCount, 0);
  assert.equal(result.exercises[0].type, 'balance work');
});

test('duplicate pasted names and incomplete headers prevent import', () => {
  const duplicate = 'type\tname\tactive\trest\tcues\nback\tBridge\t30\t10\tOne\nback\t bridge \t40\t5\tTwo';
  const result = parseExerciseSpreadsheet(duplicate);
  assert.equal(result.validCount, 0);
  assert.equal(result.invalidCount, 2);
  assert.ok(result.rows.every((row) => row.errors.some((message) => /duplicate/i.test(message))));
  assert.throws(() => parseExerciseSpreadsheet('type\tname\nback\tBridge'), /headers are incomplete/i);
});
