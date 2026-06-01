import { useEffect } from 'react';
import { Link, Navigate, Outlet, Route, Routes } from 'react-router';
import { loadSession } from './api/auth';
import { useSession } from './api/session';
import { Loading, LoadFailed } from './components/ui';
import { ApiKeysPage } from './pages/ApiKeysPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { RequireLogin } from './pages/DashboardLayout';
import { LoginPage, RegisterPage, WelcomePage } from './pages/LoginPages';
import { OrdersPage } from './pages/OrdersPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { RefundsPage } from './pages/RefundsPage';
import { SettingsPage } from './pages/SettingsPage';

/** These addresses must not start with /auth, /dashboard or /checkout: those belong to the backend. */
export function App() {
  return (
    <Routes>
      <Route path="/pay/:token" element={<CheckoutPage />} />
      <Route element={<WithSession />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/welcome" element={<WelcomePage />} />
        <Route element={<RequireLogin />}>
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/payments" element={<PaymentsPage />} />
          <Route path="/refunds" element={<RefundsPage />} />
          <Route path="/api-keys" element={<ApiKeysPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="/" element={<Navigate to="/orders" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

/** Asks the server once who is logged in. The checkout page does not need this. */
function WithSession() {
  const { status } = useSession();
  useEffect(() => {
    if (status === 'UNKNOWN') void loadSession();
  }, [status]);
  if (status === 'UNKNOWN') return <Loading />;
  if (status === 'UNREACHABLE') {
    return <LoadFailed message="PayFlow cannot be reached right now." onRetry={() => void loadSession()} />;
  }
  return <Outlet />;
}

function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <Link to="/" className="mt-3 inline-block text-brand-700 underline">
        Go to the dashboard
      </Link>
    </main>
  );
}
