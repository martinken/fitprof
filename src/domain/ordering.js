export function byPosition(a, b) {
  return a.position - b.position || String(a.id).localeCompare(String(b.id));
}

export function ordered(items = []) {
  return [...items].sort(byPosition);
}

export function withSequentialPositions(items = []) {
  return ordered(items).map((item, position) => ({ ...item, position }));
}

export function moveItem(items, fromIndex, toIndex) {
  if (fromIndex < 0 || fromIndex >= items.length || toIndex < 0 || toIndex >= items.length) return withSequentialPositions(items);
  const copy = ordered(items);
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy.map((item, position) => ({ ...item, position }));
}

export function moveById(items, id, direction) {
  const copy = ordered(items);
  const from = copy.findIndex((item) => item.id === id);
  return moveItem(copy, from, from + direction);
}
