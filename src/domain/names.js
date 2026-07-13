export function cleanName(value = '') {
  return String(value).trim().replace(/\s+/g, ' ');
}

export function normalizeName(value = '') {
  return cleanName(value).toLocaleLowerCase('en-US');
}

export function makeNamedRecord(name) {
  const cleaned = cleanName(name);
  return { name: cleaned, normalizedName: normalizeName(cleaned) };
}

export function createId() {
  return crypto.randomUUID();
}
