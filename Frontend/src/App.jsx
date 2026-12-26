import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import AdminLayout from './components/AdminLayout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { ROLES } from './lib/auth.js';

// Eager load core entry pages; lazy-load heavier / role-restricted routes.
import HomePage from './pages/HomePage.jsx';
import AuthPage from './pages/AuthPage.jsx';

const ProductPage = lazy(() => import('./pages/ProductPage.jsx'));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage.jsx'));
const CustomizerPage = lazy(() => import('./pages/CustomizerPage.jsx'));
const CartPage = lazy(() => import('./pages/CartPage.jsx'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage.jsx'));
const OrderHistoryPage = lazy(() => import('./pages/OrderHistoryPage.jsx'));
const OrderDetailPage = lazy(() => import('./pages/OrderDetailPage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const AddressesPage = lazy(() => import('./pages/AddressesPage.jsx'));
const OAuthCallbackPage = lazy(() => import('./pages/OAuthCallbackPage.jsx'));
const CompleteProfilePage = lazy(() => import('./pages/CompleteProfilePage.jsx'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage.jsx'));
const AdminStudioPage = lazy(() => import('./pages/AdminStudioPage.jsx'));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage.jsx'));
const AdminProductsPage = lazy(() => import('./pages/AdminProductsPage.jsx'));
const AdminFoamPage = lazy(() => import('./pages/AdminFoamPage.jsx'));
const AdminFabricPage = lazy(() => import('./pages/AdminFabricPage.jsx'));
const AdminOrdersPage = lazy(() => import('./pages/AdminOrdersPage.jsx'));
const AdminDeliveryPartnersPage = lazy(() => import('./pages/AdminDeliveryPartnersPage.jsx'));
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
        <Route path="/customizer" element={<CustomizerPage />} />
        {/* Dedicated Admin Panel Shell (Sidebar only, no storefront nav) */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<AdminDashboardPage />} />
          <Route path="catalog" element={<Navigate to="/admin/products" replace />} />
          <Route path="products" element={<AdminProductsPage />} />
          <Route path="products/new" element={<AdminProductsPage />} />
          <Route path="products/:id" element={<AdminProductsPage />} />
          <Route path="studio" element={<AdminStudioPage />} />
          <Route path="foam" element={<AdminFoamPage />} />
          <Route path="fabric" element={<AdminFabricPage />} />
          <Route path="fabrics" element={<Navigate to="/admin/fabric" replace />} />
          <Route path="orders" element={<AdminOrdersPage />} />
          <Route path="orders/:id" element={<AdminOrdersPage />} />
          <Route path="delivery-partners" element={<AdminDeliveryPartnersPage />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>

        {/* Storefront & User Shell */}
        <Route element={<Layout />}>
          {/* Storefront */}
          <Route index element={<HomePage />} />
          <Route path="/products" element={<ProductPage />} />
          <Route path="/product" element={<ProductPage />} />
          <Route path="/product/:id" element={<ProductDetailPage />} />

          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />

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
          <Route
            path="/order-history"
            element={
              <ProtectedRoute>
                <OrderHistoryPage />
              </ProtectedRoute>
            }
          />
          <Route path="/orders" element={<Navigate to="/order-history" replace />} />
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
