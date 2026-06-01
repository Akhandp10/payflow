import { useCallback, useEffect, useState } from 'react';
import { api, type ApiError } from '../api/client';

interface Result<T> {
  path: string;
  version: number;
  data?: T;
  error?: ApiError;
}

/**
 * Loads data when the page opens and again when `reload` is called.
 * After a failed reload the old data is still returned, next to the error.
 */
export function useApi<T>(path: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Result<T>>();

  useEffect(() => {
    const request = new AbortController();
    api<T>(path, { signal: request.signal }).then(
      (data) => {
        if (!request.signal.aborted) setResult({ path, version, data });
      },
      (error: ApiError) => {
        if (request.signal.aborted) return;
        setResult((old) => ({ path, version, error, data: old?.path === path ? old.data : undefined }));
      },
    );
    // Runs when the path changes or the page closes, so a late answer cannot replace a newer one
    return () => request.abort();
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = result?.path === path ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: current?.version !== version,
    reload,
  };
}
