import { useSyncExternalStore } from 'react';

/**
 * The login token. sessionStorage survives a refresh and is cleared when the tab closes.
 * JavaScript can read it, so nginx.conf also sends a strict Content-Security-Policy.
 */
const NAME = 'payflow.token';
const listeners = new Set<() => void>();

export const session = {
  get: () => sessionStorage.getItem(NAME),
  set(token: string | null) {
    if (token === null) sessionStorage.removeItem(NAME);
    else sessionStorage.setItem(NAME, token);
    listeners.forEach((notify) => notify());
  },
};

/** The current token. Components using it update when the user logs in or out. */
export function useToken(): string | null {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, session.get);
}
