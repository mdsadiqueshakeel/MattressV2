import { Link } from 'react-router-dom';
import RoleGate from '../components/RoleGate.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ROLES, getRoleLabel } from '../lib/auth.js';

export default function HomePage() {
  const { isAuthenticated, user, role } = useAuth();

  return (
    <section className="page-hero">
      <span className="eyebrow">
        {isAuthenticated
          ? `Signed in · ${getRoleLabel(role)}`
          : 'Page 01 · Landing'}
      </span>
      <h1 className="big-headline">Home</h1>
      <p className="subtitle">
        {isAuthenticated
          ? `Welcome back${user?.full_name ? `, ${user.full_name}` : ''}. Navigation and portals below adapt automatically to your ${getRoleLabel(role)} role.`
          : 'DIY Mattress — e-commerce mattress storefront with interactive 3D customization.'}
      </p>

      <div className="card-grid">
        <Link to="/products" className="nav-card">
          <span className="nav-card-index">Storefront</span>
          <span className="nav-card-title">Products</span>
          <span className="nav-card-desc">
            Browse mattresses and view product details.
          </span>
        </Link>

        <Link to="/customizer" className="nav-card">
          <span className="nav-card-index">3D Studio</span>
          <span className="nav-card-title">Mattress Customizer</span>
          <span className="nav-card-desc">
            Lazy-loaded customizer route for fabric, foam, and dimensions.
          </span>
        </Link>

        <Link to="/checkout" className="nav-card">
          <span className="nav-card-index">Cart</span>
          <span className="nav-card-title">Checkout</span>
          <span className="nav-card-desc">
            Review items and select a map-pinned delivery address.
          </span>
        </Link>

        {!isAuthenticated && (
          <Link to="/login" className="nav-card">
            <span className="nav-card-index">Account · RBAC</span>
            <span className="nav-card-title">Login / Sign Up</span>
            <span className="nav-card-desc">
              Unified sign-in for User, Admin, and Delivery accounts.
            </span>
          </Link>
        )}

        <RoleGate allowedRoles={[ROLES.USER, ROLES.ADMIN, ROLES.DELIVERY]}>
          <Link to="/addresses" className="nav-card">
            <span className="nav-card-index">Delivery</span>
            <span className="nav-card-title">Addresses</span>
            <span className="nav-card-desc">
              Pin your exact location on the map and save house &amp; floor
              details.
            </span>
          </Link>
        </RoleGate>

        <RoleGate allowedRoles={[ROLES.USER, ROLES.ADMIN, ROLES.DELIVERY]}>
          <Link to="/profile" className="nav-card">
            <span className="nav-card-index">Account Settings</span>
            <span className="nav-card-title">Profile &amp; Password</span>
            <span className="nav-card-desc">
              Signed in as {user?.email}. Update details or change password.
            </span>
          </Link>
        </RoleGate>

        <RoleGate allowedRoles={[ROLES.ADMIN]}>
          <Link to="/admin" className="nav-card">
            <span className="nav-card-index">Role: Admin</span>
            <span className="nav-card-title">Admin Dashboard</span>
            <span className="nav-card-desc">
              Manage products, fabric, foam, and orders.
            </span>
          </Link>
        </RoleGate>

        <RoleGate allowedRoles={[ROLES.DELIVERY, ROLES.ADMIN]}>
          <Link to="/delivery" className="nav-card">
            <span className="nav-card-index">
              {role === ROLES.ADMIN ? 'Admin & Delivery' : 'Role: Delivery'}
            </span>
            <span className="nav-card-title">Delivery Partner</span>
            <span className="nav-card-desc">
              View and manage assigned mattress deliveries.
            </span>
          </Link>
        </RoleGate>
      </div>
    </section>
  );
}
