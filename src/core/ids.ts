let counter = 0;

/** Short unique id, stable enough for UI keys and saved queries. */
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

/** Makes `base` unique against `taken` by appending _2, _3, ... */
export function uniqueName(base: string, taken: Iterable<string>): string {
  const set = new Set(Array.from(taken, (s) => s.toLowerCase()));
  const clean = base.trim() || 'table';
  if (!set.has(clean.toLowerCase())) return clean;
  let i = 2;
  while (set.has(`${clean}_${i}`.toLowerCase())) i++;
  return `${clean}_${i}`;
}
