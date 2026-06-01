import { keepPreviousData, QueryClient, useQuery } from '@tanstack/react-query';
import { api, type ApiError } from '@/api/client';
import { session } from '@/api/session';

/** Remembers answers from the server for a short time, so going back to a page is instant. */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 5_000 } },
});

// The next person at this computer must never see the numbers of the one before
session.subscribe(() => {
  if (session.get().status !== 'LOGGED_IN') queryClient.clear();
});

interface ReadOptions<T> {
  /** Ask again after this many milliseconds. False stops. */
  pollEvery?: (data: T | undefined) => number | false;
  enabled?: boolean;
}

/** Reads from the server. While new filters load, the old rows stay visible. */
export function useRead<T>(path: string, options: ReadOptions<T> = {}) {
  return useQuery<T, ApiError>({
    queryKey: [path],
    queryFn: ({ signal }) => api<T>(path, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => options.pollEvery?.(query.state.data) ?? false,
    enabled: options.enabled ?? true,
  });
}

/** Call this after a change: every dashboard number may be different now. */
export function refreshDashboard() {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey }) => typeof queryKey[0] === 'string' && queryKey[0].startsWith('/dashboard/'),
  });
}
