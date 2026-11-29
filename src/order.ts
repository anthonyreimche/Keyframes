// Keyframes, a Safelight extension (GPL-3.0-or-later).
//
// The order a time-lapse's frames run in.

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** `items` in capture order: by time, frames taken in the same instant by file
 *  name (numbers by value), and frames without a time after the rest, by name. */
export function captureOrder<T>(items: readonly T[], timeOf: (item: T) => number | null, nameOf: (item: T) => string): T[] {
  return items
    .map((item) => ({ item, time: timeOf(item) ?? Infinity, name: nameOf(item) }))
    .sort((a, b) => (a.time === b.time ? 0 : a.time - b.time) || byName.compare(a.name, b.name))
    .map(({ item }) => item);
}
