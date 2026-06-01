import { Route, Routes } from 'react-router';
import { CheckoutPage } from './pages/CheckoutPage';

export function App() {
  return (
    <Routes>
      <Route path="/pay/:token" element={<CheckoutPage />} />
    </Routes>
  );
}
