import { api, ApiError } from '../api/client';
import type { IdempotencyKey } from './idempotencyKey';

/** POST with an Idempotency-Key that is kept only while we do not know whether it worked. */
export async function sendOnce<T>(key: IdempotencyKey, path: string, body: unknown): Promise<T> {
  try {
    const answer = await api<T>(path, { method: 'POST', body, idempotencyKey: key.keyFor(JSON.stringify(body)) });
    key.finish();
    return answer;
  } catch (e) {
    if (e instanceof ApiError && !e.outcomeUnknown) key.finish();
    throw e;
  }
}
