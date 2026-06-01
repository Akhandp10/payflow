import { lazy, Suspense, useEffect } from 'react';
import { Link, Navigate, Outlet, Route, Routes } from 'react-router';
import { loadSession } from './api/auth';
import { ApiError } from './api/client';
import { useSession } from './api/session';
import { LoadFailed, Loading, Logo } from './components/basics';
import { Button } from './components/ui/button';
import { CheckoutPage } from './pages/CheckoutPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage, RegisterPage, WelcomePage } from './pages/LoginPages';

/** The dashboard is large, so customers on the checkout page do not have to download it. */
const loadDashboard = () => import('./pages/dashboard');
const dashboardPart = (name: keyof Awaited<ReturnType<typeof loadDashboard>>) =>
  lazy(async () => ({ default: (await loadDashboard())[name] }));

const RequireLogin = dashboardPart('RequireLogin');
const OverviewPage = dashboardPart('OverviewPage');
const PaymentsPage = dashboardPart('PaymentsPage');
const PaymentPage = dashboardPart('PaymentPage');
const OrdersPage = dashboardPart('OrdersPage');
const OrderPage = dashboardPart('OrderPage');
const RefundsPage = dashboardPart('RefundsPage');
const LedgerPage = dashboardPart('LedgerPage');
const DevelopersPage = dashboardPart('DevelopersPage');
const SettingsPage = dashboardPart('SettingsPage');

/** These addresses must not start with /auth, /dashboard or /checkout: those belong to the backend. */
export function App() {
  return (
    <Routes>
      <Route path="/pay/:token" element={<CheckoutPage />} />
      <Route element={<LoadSession />}>
        <Route path="/" element={<LandingPage />} />
        <Route element={<NeedsSession />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/welcome" element={<WelcomePage />} />
          <Route element={<RequireLogin />}>
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/payments/:id" element={<PaymentPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/orders/:id" element={<OrderPage />} />
            <Route path="/refunds" element={<RefundsPage />} />
            <Route path="/ledger" element={<LedgerPage />} />
            <Route path="/developers" element={<DevelopersPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="/api-keys" element={<Navigate to="/developers" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

/** Asks the server once who is logged in. The checkout page does not need this. */
function LoadSession() {
  const { status } = useSession();
  useEffect(() => {
    if (status === 'UNKNOWN') void loadSession();
  }, [status]);
  return <Outlet />;
}

/** The landing page can be shown before the answer is there, the other pages cannot. */
function NeedsSession() {
  const { status } = useSession();
  if (status === 'UNKNOWN') return <Loading />;
  if (status === 'UNREACHABLE') {
    return (
      <LoadFailed error={new ApiError(0, 'PayFlow cannot be reached right now.')} onRetry={() => void loadSession()} />
    );
  }
  return (
    <Suspense fallback={<Loading />}>
      <Outlet />
    </Suspense>
  );
}

function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center justify-items-center gap-3 px-page text-center">
      <Logo />
      <h1 className="mt-4 text-title">Page not found</h1>
      <p className="text-muted-foreground">This address does not exist, or it has moved.</p>
      <Button asChild>
        <Link to="/">Go to the start page</Link>
      </Button>
    </main>
  );
}
