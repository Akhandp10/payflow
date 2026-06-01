import { useState } from 'react';
import type { ApiError } from '../api/client';

/** Runs one request at a time and remembers why it failed. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();

  async function submit(work: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError(e as ApiError); // api() only throws ApiError
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, submit };
}
