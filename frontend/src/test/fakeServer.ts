import { vi } from 'vitest';

export interface SentRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
  credentials: RequestCredentials | undefined;
}

type Answer = { status?: number; body?: unknown } | 'network error';
type Handler = Answer | ((request: SentRequest) => Answer);

/**
 * Replaces fetch. Routes look like "GET /dashboard/orders" and ignore the query string.
 * An unknown route fails the test, so a wrong address cannot go unnoticed.
 */
export function fakeServer(routes: Record<string, Handler>) {
  const requests: SentRequest[] = [];
  // Logged in, unless a test says otherwise
  routes = { 'GET /auth/session': { body: { status: 'LOGGED_IN', googleEnabled: true, googleEmail: null } }, ...routes };
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const request: SentRequest = {
      method: init.method ?? 'GET',
      path,
      headers: (init.headers ?? {}) as Record<string, string>,
      body: init.body ? JSON.parse(init.body as string) : undefined,
      credentials: init.credentials,
    };
    requests.push(request);
    const handler = routes[`${request.method} ${path.split('?')[0]}`];
    if (!handler) throw new Error(`No fake route for ${request.method} ${path}`);
    const answer = typeof handler === 'function' ? handler(request) : handler;
    if (answer === 'network error') throw new TypeError('Failed to fetch');
    const status = answer.status ?? 200;
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), { status });
  });
  return {
    requests,
    routes,
    sent: (method: string, path: string) => requests.filter((r) => r.method === method && r.path.split('?')[0] === path),
  };
}
