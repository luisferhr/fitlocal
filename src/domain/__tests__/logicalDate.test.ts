import { describe, expect, it } from 'vitest';
import { diffDays, getDateKeyRange, getLogicalDateKey, shiftDateKey } from '../logicalDate';

describe('logicalDate utilities (night-shift cutoff)', () => {
  it('assigns times before cutoffHour (04:00 AM) to the previous logical day', () => {
    const at230am = new Date(2026, 4, 10, 2, 30, 0); // May 10, 02:30
    expect(getLogicalDateKey(at230am, 4)).toBe('2026-05-09');

    const at359am = new Date(2026, 4, 10, 3, 59, 59); // May 10, 03:59
    expect(getLogicalDateKey(at359am, 4)).toBe('2026-05-09');
  });

  it('assigns times at or after cutoffHour to the current calendar day', () => {
    const at400am = new Date(2026, 4, 10, 4, 0, 0);
    expect(getLogicalDateKey(at400am, 4)).toBe('2026-05-10');

    const at2330 = new Date(2026, 4, 10, 23, 30, 0);
    expect(getLogicalDateKey(at2330, 4)).toBe('2026-05-10');
  });

  it('respects cutoffHour = 0 (standard midnight cutoff)', () => {
    const at0010 = new Date(2026, 4, 10, 0, 10, 0);
    expect(getLogicalDateKey(at0010, 0)).toBe('2026-05-10');
  });

  it('shifts dates and generates inclusive ranges across month boundaries', () => {
    expect(shiftDateKey('2026-05-01', -1)).toBe('2026-04-30');
    expect(diffDays('2026-04-30', '2026-05-02')).toBe(2);
    expect(getDateKeyRange('2026-04-29', '2026-05-01')).toEqual([
      '2026-04-29',
      '2026-04-30',
      '2026-05-01',
    ]);
  });
});
