import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import HomePage from './pages/HomePage.jsx';
import AuthPage from './pages/AuthPage.jsx';
import OAuthCallbackPage from './pages/OAuthCallbackPage.jsx';
import CompleteProfilePage from './pages/CompleteProfilePage.jsx';
import ProductPage from './pages/ProductPage.jsx';
import AdminDashboardPage from './pages/AdminDashboardPage.jsx';
import DeliveryPartnerPage from './pages/DeliveryPartnerPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/auth/callback" element={<OAuthCallbackPage />} />
        <Route path="/auth/complete-profile" element={<CompleteProfilePage />} />
        <Route path="/products" element={<ProductPage />} />
        <Route path="/admin" element={<AdminDashboardPage />} />
        <Route path="/delivery" element={<DeliveryPartnerPage />} />
        <Route path="*" element={<HomePage />} />
      </Route>
    </Routes>
  );
}
