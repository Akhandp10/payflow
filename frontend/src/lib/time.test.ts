import { expect, it } from 'vitest';
import { formatDay, lastDays, toDay } from './time';

it('counts the last days including today, in local time', () => {
  const lateEvening = new Date(2026, 2, 1, 23, 59); // 1 March, local time
  expect(lastDays(1, lateEvening)).toEqual({ from: '2026-03-01', to: '2026-03-01' });
  expect(lastDays(7, lateEvening)).toEqual({ from: '2026-02-23', to: '2026-03-01' });
  expect(toDay(new Date(2026, 0, 5))).toBe('2026-01-05');
});

it('shows a calendar day as that day in every time zone', () => {
  expect(formatDay('2026-05-01')).toBe('1 May');
});
