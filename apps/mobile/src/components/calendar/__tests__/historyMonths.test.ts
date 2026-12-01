import { describe, expect, it } from 'vitest';
import { historyMonthIndex, historyMonths } from '../historyMonths';

describe('history calendar pages', () => {
  it('goes from January 31 to February, then March, including in a leap year', () => {
    for (const year of [2024, 2026]) {
      const months = historyMonths(`${year}-01`, 2);
      const index = historyMonthIndex(months, `${year}-01-31`);
      expect(index).toBe(0);
      expect(months[index + 1]).toBe(`${year}-02`);
      expect(months[index + 2]).toBe(`${year}-03`);
    }
  });

  it('keeps December reachable as page zero in a range that ends in January', () => {
    const months = historyMonths('2026-12', 1);
    expect(months).toEqual(['2026-12', '2027-01']);
    expect(historyMonthIndex(months, '2027-01-03') - 1).toBe(0);
    expect(historyMonthIndex(months, '2026-12-30')).toBe(0);
  });

  it('restores the viewed month inside a changed sharing window or clamps it to the nearest allowed month', () => {
    const months = historyMonths('2026-02', 2);
    expect(historyMonthIndex(months, '2026-03')).toBe(1);
    expect(historyMonthIndex(months, '2025-12-30')).toBe(0);
    expect(historyMonthIndex(months, '2027-01-03')).toBe(2);
    expect(historyMonthIndex(historyMonths('2026-12', 0), '2027-01-01')).toBe(0);
  });
});
