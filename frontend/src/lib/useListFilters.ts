import { useSearchParams } from 'react-router';
import { lastDays, timeZone } from './time';

export const RANGES = { today: 1, '7d': 7, '30d': 30, '90d': 90 } as const;
export type Range = keyof typeof RANGES | 'custom' | '';

/**
 * Filters live in the address, so a filtered list can be bookmarked and the back button works.
 * `query` is what the server needs for the current page.
 */
export function useListFilters() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(0, Number(params.get('page')) || 0);
  const q = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const range = (params.get('range') ?? '') as Range;

  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (status) query.set('status', status);
  const days = Object.hasOwn(RANGES, range)
    ? lastDays(RANGES[range as keyof typeof RANGES])
    : range === 'custom'
      ? { from: params.get('from') ?? '', to: params.get('to') ?? '' }
      : { from: '', to: '' };
  if (days.from) query.set('from', days.from);
  if (days.to) query.set('to', days.to);
  if (days.from || days.to) query.set('zone', timeZone());

  /** Changing a filter always goes back to the first page. */
  function set(changes: Record<string, string>) {
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        for (const [name, value] of Object.entries({ page: '', ...changes })) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { replace: true },
    );
  }

  return {
    page,
    q,
    status,
    range,
    ...days,
    active: query.size > 0,
    query: query.toString(),
    set,
    setPage: (value: number) => set({ page: value === 0 ? '' : String(value) }),
    clear: () => setParams({}, { replace: true }),
  };
}

export type ListFilters = ReturnType<typeof useListFilters>;
