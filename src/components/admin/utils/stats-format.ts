/** A share from 0 to 1; 0 when the base is empty, so nothing divides by zero. */
export function shareOf(count: number, base: number): number {
  return base === 0 ? 0 : count / base;
}

/** "76%" of a base, rounded to a whole percent. */
export function percentOf(count: number, base: number): string {
  return `${Math.round(shareOf(count, base) * 100)}%`;
}

/** `B01-012`, the label admin and emails use for a box. */
export function boxLabel(batchId: string, boxNumber: number): string {
  return `${batchId.toUpperCase()}-${String(boxNumber).padStart(3, "0")}`;
}

/** "1 person", "12 people": a count with the right form of its noun. */
export function countOf(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** An average score to one decimal, or "Not yet" before anyone answered. */
export function formatAverage(value: number | null): string {
  return value === null ? "Not yet" : value.toFixed(1);
}
