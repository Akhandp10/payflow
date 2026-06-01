import { Link, Navigate, Route, Routes } from 'react-router';
import { ApiKeysPage } from './pages/ApiKeysPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { RequireLogin } from './pages/DashboardLayout';
import { LoginPage, RegisterPage } from './pages/LoginPages';
import { OrdersPage } from './pages/OrdersPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { RefundsPage } from './pages/RefundsPage';

/** These addresses must not start with /auth, /dashboard or /checkout: those belong to the backend. */
export function App() {
  return (
    <Routes>
      <Route path="/pay/:token" element={<CheckoutPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<RequireLogin />}>
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/refunds" element={<RefundsPage />} />
        <Route path="/api-keys" element={<ApiKeysPage />} />
      </Route>
      <Route path="/" element={<Navigate to="/orders" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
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
