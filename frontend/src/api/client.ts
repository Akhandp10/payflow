import { session } from './session';

export class ApiError extends Error {
  /** The HTTP status, or 0 if there was no answer at all. */
  readonly status: number;
  /** Messages for single form fields, by field name. */
  readonly fields: Record<string, string>;

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }

  /** True if the server may or may not have done the work: no answer, or it broke on the way. */
  get outcomeUnknown(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/** Every request to the backend goes through here. Failures are always an ApiError. */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  // Only the dashboard needs the login. The public checkout page never sends it.
  const needsLogin = path.startsWith('/dashboard/');
  if (needsLogin) headers['Authorization'] = `Bearer ${session.get() ?? ''}`;
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  let text: string;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
    text = await response.text();
  } catch {
    throw new ApiError(0, 'Could not reach PayFlow. Check your connection and try again.');
  }

  if (response.ok) {
    return (text ? JSON.parse(text) : undefined) as T;
  }
  if (response.status === 401 && needsLogin) {
    session.set(null); // expired or invalid: RequireLogin then shows the login page
  }
  throw toError(response.status, text);
}

function toError(status: number, text: string): ApiError {
  try {
    const problem = JSON.parse(text) as { detail?: string; errors?: Record<string, string> };
    if (problem.detail) return new ApiError(status, problem.detail, problem.errors);
  } catch {
    // Not JSON, for example an error page from the web server
  }
  if (status >= 502 && status <= 504) {
    return new ApiError(status, 'PayFlow is starting up or not available. Try again in a moment.');
  }
  return new ApiError(status, 'Something went wrong. Please try again.');
}
