import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { ROLES } from './lib/auth.js';

// Eager load core entry pages; lazy-load heavier / role-restricted routes.
import HomePage from './pages/HomePage.jsx';
import AuthPage from './pages/AuthPage.jsx';

const ProductPage = lazy(() => import('./pages/ProductPage.jsx'));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage.jsx'));
const CustomizerPage = lazy(() => import('./pages/CustomizerPage.jsx'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage.jsx'));
const OrderDetailPage = lazy(() => import('./pages/OrderDetailPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const AddressesPage = lazy(() => import('./pages/AddressesPage.jsx'));
const OAuthCallbackPage = lazy(() => import('./pages/OAuthCallbackPage.jsx'));
const CompleteProfilePage = lazy(() => import('./pages/CompleteProfilePage.jsx'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage.jsx'));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage.jsx'));
const AdminCatalogPage = lazy(() => import('./pages/AdminCatalogPage.jsx'));
const AdminOrdersPage = lazy(() => import('./pages/AdminOrdersPage.jsx'));
const DeliveryPartnerPage = lazy(() => import('./pages/DeliveryPartnerPage.jsx'));

function RouteLoader() {
  return (
    <section className="page-hero">
      <span className="eyebrow">Loading</span>
      <p className="subtitle">Loading page...</p>
    </section>
  );
}

export default function App() {
  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
        <Route element={<Layout />}>
          {/* Storefront */}
          <Route index element={<HomePage />} />
          <Route path="/products" element={<ProductPage />} />
          <Route path="/product" element={<ProductPage />} />
          <Route path="/product/:id" element={<ProductDetailPage />} />
          <Route path="/customizer" element={<CustomizerPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/cart" element={<Navigate to="/checkout" replace />} />

          {/* Unified Auth & Recovery (aliases preserve all requested URLs) */}
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/login" element={<AuthPage />} />
          <Route path="/signup" element={<AuthPage />} />
          <Route path="/auth/callback" element={<OAuthCallbackPage />} />
          <Route path="/auth/google/redirect" element={<OAuthCallbackPage />} />
          <Route path="/auth/complete-profile" element={<CompleteProfilePage />} />
          <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
          <Route path="/reset-password/:token" element={<ResetPasswordPage />} />

          {/* Authenticated User Pages */}
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route path="/account" element={<Navigate to="/profile" replace />} />
          <Route path="/order-history" element={<Navigate to="/profile" replace />} />
          <Route
            path="/addresses"
            element={
              <ProtectedRoute>
                <AddressesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/order/:id"
            element={
              <ProtectedRoute>
                <OrderDetailPage />
              </ProtectedRoute>
            }
          />

          {/* Admin RBAC Pages (admin only) */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/catalog"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                <AdminCatalogPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/products"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                <AdminCatalogPage defaultTab="products" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/products/new"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                <AdminCatalogPage defaultTab="products" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/products/:id"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                <AdminCatalogPage defaultTab="products" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/fabric"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                <AdminCatalogPage defaultTab="fabric" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/foam"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                <AdminCatalogPage defaultTab="foam" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/orders"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                <AdminOrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/orders/:id"
            element={
              <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
                <AdminOrdersPage />
              </ProtectedRoute>
            }
          />

          {/* Delivery RBAC Pages (delivery & admin) */}
          <Route
            path="/delivery"
            element={
              <ProtectedRoute allowedRoles={[ROLES.DELIVERY, ROLES.ADMIN]}>
                <DeliveryPartnerPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/delivery/manage"
            element={
              <ProtectedRoute allowedRoles={[ROLES.DELIVERY, ROLES.ADMIN]}>
                <DeliveryPartnerPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/delivery/manage/:id"
            element={
              <ProtectedRoute allowedRoles={[ROLES.DELIVERY, ROLES.ADMIN]}>
                <DeliveryPartnerPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<HomePage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
