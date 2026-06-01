import { expect, it } from 'vitest';
import { formatDay, formatRecent, lastDays, toDay } from './time';

it('counts the last days including today, in local time', () => {
  const lateEvening = new Date(2026, 2, 1, 23, 59); // 1 March, local time
  expect(lastDays(1, lateEvening)).toEqual({ from: '2026-03-01', to: '2026-03-01' });
  expect(lastDays(7, lateEvening)).toEqual({ from: '2026-02-23', to: '2026-03-01' });
  expect(toDay(new Date(2026, 0, 5))).toBe('2026-01-05');
});

it('shows a calendar day as that day in every time zone', () => {
  expect(formatDay('2026-05-01')).toBe('1 May');
});

it('names today and yesterday, also across a month', () => {
  const now = new Date(2026, 2, 1, 9, 0);
  expect(formatRecent(new Date(2026, 2, 1, 0, 5).toISOString(), now)).toMatch(/^Today, 12:05 am$/i);
  expect(formatRecent(new Date(2026, 1, 28, 19, 52).toISOString(), now)).toMatch(/^Yesterday, 7:52 pm$/i);
  expect(formatRecent(new Date(2026, 1, 27, 19, 52).toISOString(), now)).toMatch(/27 Feb 2026/);
});
