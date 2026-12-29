/**
 * Utilities for logical day handling with configurable day cutoff hour (default 04:00 AM).
 * Meals, steps, or workouts logged after midnight during a night shift belong to the same logical day.
 */

export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

/**
 * Returns the logical date key (YYYY-MM-DD) for a given timestamp and cutoff hour (0..12).
 * Example: with cutoffHour = 4, 2026-05-10 02:30 returns '2026-05-09'.
 */
export function getLogicalDateKey(now: Date = new Date(), cutoffHour = 4): string {
  const clampedCutoff = Math.max(0, Math.min(12, Math.floor(cutoffHour)));
  const shifted = new Date(now.getTime());
  if (shifted.getHours() < clampedCutoff) {
    shifted.setDate(shifted.getDate() - 1);
  }
  return formatLocalDateKey(shifted);
}

/**
 * Shifts a YYYY-MM-DD date key by `deltaDays` (positive or negative).
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + deltaDays);
  return formatLocalDateKey(date);
}

/**
 * Generates an inclusive array of YYYY-MM-DD date keys from startKey to endKey.
 */
export function getDateKeyRange(startKey: string, endKey: string): string[] {
  const result: string[] = [];
  let cursor = startKey;
  let guard = 0;
  while (cursor <= endKey && guard < 400) {
    result.push(cursor);
    cursor = shiftDateKey(cursor, 1);
    guard += 1;
  }
  return result;
}

/**
 * Difference in whole calendar days: dateKeyB - dateKeyA.
 */
export function diffDays(dateKeyA: string, dateKeyB: string): number {
  const a = parseDateKey(dateKeyA);
  const b = parseDateKey(dateKeyB);
  const msPerDay = 86_400_000;
  return Math.round((b.getTime() - a.getTime()) / msPerDay);
}

/**
 * Formats a YYYY-MM-DD key into a friendly Spanish label (e.g. "Lun, 28 dic").
 */
export function formatSpanishDateLabel(dateKey: string): string {
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat('es-CL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}
