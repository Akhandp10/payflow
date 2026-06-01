import { Navigate, NavLink, Outlet, useLocation, useOutletContext } from 'react-router';
import { logOut } from '../api/auth';
import { useSession } from '../api/session';
import type { Balance, Merchant } from '../api/types';
import { Button, ErrorNote, Logo } from '../components/ui';
import { formatPaise } from '../lib/money';
import { useApi } from '../lib/useApi';
import { useSubmit } from '../lib/useSubmit';

const PAGES = [
  ['/orders', 'Orders'],
  ['/payments', 'Payments'],
  ['/refunds', 'Refunds'],
  ['/api-keys', 'API keys'],
  ['/settings', 'Settings'],
] as const;

export interface DashboardContext {
  /** Call this after something that moves money. */
  refreshBalance: () => void;
}

export const useDashboard = () => useOutletContext<DashboardContext>();

/** Everything behind the login. When the login ends, for example after a 401, this leads to the login page. */
export function RequireLogin() {
  const { status, ended } = useSession();
  const { pathname } = useLocation();
  if (status === 'LOGGED_IN') return <DashboardLayout />;
  if (status === 'ONBOARDING') return <Navigate to="/welcome" replace />;
  // After a logout the next person starts fresh. Otherwise the login returns to the same page.
  if (ended === 'by user') return <Navigate to="/login" replace />;
  const params = new URLSearchParams({ next: pathname });
  if (ended === 'expired') params.set('error', 'session_expired');
  return <Navigate to={`/login?${params}`} replace />;
}

function DashboardLayout() {
  const merchant = useApi<Merchant>('/dashboard/me');
  const balance = useApi<Balance>('/dashboard/balance');
  const leaving = useSubmit();

  return (
    <div className="mx-auto max-w-5xl px-4 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
        <Logo />
        <div className="flex items-center gap-4 text-sm">
          <span className="max-w-48 truncate">{merchant.data?.businessName}</span>
          <Button look="link" busy={leaving.busy} onClick={() => leaving.submit(logOut)}>
            Log out
          </Button>
        </div>
      </header>
      {leaving.error && <ErrorNote>You are still logged in. {leaving.error.message}</ErrorNote>}
      <BalanceBox {...balance} />
      <nav aria-label="Dashboard" className="mt-6 mb-6 flex gap-1 overflow-x-auto border-b border-stone-200">
        {PAGES.map(([path, label]) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              `min-h-11 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap ${
                isActive ? 'border-brand-700 text-brand-700' : 'border-transparent text-stone-600 hover:text-stone-900'
              }`
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <main>
        <Outlet context={{ refreshBalance: balance.reload } satisfies DashboardContext} />
      </main>
    </div>
  );
}

function BalanceBox({ data, error, reload }: ReturnType<typeof useApi<Balance>>) {
  return (
    <section aria-label="Balance" className="rounded-lg bg-brand-700 px-5 py-4 text-white">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-brand-100">Balance</p>
        <button type="button" onClick={reload} className="min-h-6 text-sm text-brand-100 underline hover:text-white">
          Refresh
        </button>
      </div>
      <p className="text-3xl font-semibold tracking-tight tabular-nums">{data ? formatPaise(data.balance) : '–'}</p>
      {error && <p role="alert" className="mt-1 text-sm">Could not update the balance.</p>}
      {data && data.balance < 0 && (
        <p className="mt-1 text-sm text-brand-100">
          Below zero because the 2% fee is not returned when a payment is refunded.
        </p>
      )}
    </section>
  );
}
