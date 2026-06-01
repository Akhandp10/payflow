import { useSyncExternalStore } from 'react';

/**
 * What the page knows about the login. The login itself is an HttpOnly cookie that JavaScript
 * cannot read, so the page has to ask the server: see loadSession in auth.ts.
 */
export interface Session {
  status: 'UNKNOWN' | 'UNREACHABLE' | 'LOGGED_OUT' | 'ONBOARDING' | 'LOGGED_IN';
  googleEnabled: boolean;
  /** Only while a new Google user still has to choose a business name. */
  googleEmail: string | null;
  /** Why a login ended: by itself, or because the user chose to log out. */
  ended?: 'expired' | 'by user';
}

const UNKNOWN: Session = { status: 'UNKNOWN', googleEnabled: false, googleEmail: null };
let current = UNKNOWN;
const listeners = new Set<() => void>();

export const session = {
  get: () => current,
  set(changes: Partial<Session>) {
    current = { ...current, ended: undefined, ...changes };
    listeners.forEach((notify) => notify());
  },
  reset: () => session.set(UNKNOWN),
  subscribe(notify: () => void) {
    listeners.add(notify);
    return () => listeners.delete(notify);
  },
};

export function useSession(): Session {
  return useSyncExternalStore(session.subscribe, session.get);
}
