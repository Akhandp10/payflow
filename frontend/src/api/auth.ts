import { api } from './client';
import { session, type Session } from './session';

export async function loadSession(): Promise<void> {
  try {
    session.set(await api<Session>('/auth/session'));
  } catch {
    session.set({ status: 'UNREACHABLE' });
  }
}

export async function logIn(email: string, password: string): Promise<void> {
  await api('/auth/login', { method: 'POST', body: { email, password } });
  session.set({ status: 'LOGGED_IN' });
}

export async function register(businessName: string, email: string, password: string): Promise<void> {
  await api('/auth/register', { method: 'POST', body: { businessName, email, password } });
  await logIn(email, password);
}

export async function finishOnboarding(businessName: string): Promise<void> {
  await api('/auth/onboarding', { method: 'POST', body: { businessName } });
  session.set({ status: 'LOGGED_IN', googleEmail: null });
}

export async function cancelOnboarding(): Promise<void> {
  await api('/auth/onboarding', { method: 'DELETE' });
  session.set({ status: 'LOGGED_OUT', googleEmail: null });
}

export async function logOut(): Promise<void> {
  await api('/auth/logout', { method: 'POST' });
  session.set({ status: 'LOGGED_OUT', ended: 'by user' });
}

/** Pages a login may lead to. The server checks its own copy of this list for Google logins. */
const DESTINATIONS = ['/overview', '/payments', '/orders', '/refunds', '/ledger', '/developers', '/settings'];

export function destination(requested: string | null): string {
  return requested !== null && DESTINATIONS.includes(requested) ? requested : '/overview';
}
