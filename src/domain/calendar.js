const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;

function pad(value) {
  return String(value).padStart(2, '0');
}

function localDate(year, month, day) {
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function dateKeyFromDate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Date is invalid.');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function monthKeyFromDate(value = new Date()) {
  return dateKeyFromDate(value).slice(0, 7);
}

export function parseDateKey(value) {
  const match = String(value ?? '').match(DATE_PATTERN);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = localDate(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export function parseMonthKey(value) {
  const match = String(value ?? '').match(MONTH_PATTERN);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return localDate(year, month, 1);
}

export function isDateKey(value) {
  return Boolean(parseDateKey(value));
}

export function isMonthKey(value) {
  return Boolean(parseMonthKey(value));
}

export function shiftMonth(monthKey, amount) {
  const date = parseMonthKey(monthKey);
  if (!date || !Number.isInteger(amount)) throw new Error('Month is invalid.');
  date.setMonth(date.getMonth() + amount, 1);
  return monthKeyFromDate(date);
}

export function monthGrid(monthKey) {
  const month = parseMonthKey(monthKey);
  if (!month) throw new Error('Month is invalid.');
  const start = new Date(month);
  const daysSinceMonday = (start.getDay() + 6) % 7;
  start.setDate(1 - daysSinceMonday);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const dateKey = dateKeyFromDate(date);
    return { dateKey, date, inMonth: dateKey.startsWith(monthKey) };
  });
}

export function visibleMonthRange(monthKey) {
  const grid = monthGrid(monthKey);
  return { firstDateKey: grid[0].dateKey, lastDateKey: grid[grid.length - 1].dateKey };
}

export function formatMonth(monthKey, locale) {
  const date = parseMonthKey(monthKey);
  if (!date) throw new Error('Month is invalid.');
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date);
}

export function formatDay(dateKey, locale, options = {}) {
  const date = parseDateKey(dateKey);
  if (!date) throw new Error('Date is invalid.');
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', ...options
  }).format(date);
}
