import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShoppingBag,
  SwatchBook,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { AdminToastProvider } from './admin/AdminToast.jsx';
import { resolveMediaUrl } from '../lib/format.js';
import '../styles/admin.css';

const ADMIN_NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/products', label: 'Products', icon: Package },
  { to: '/admin/foam', label: 'Foam Materials', icon: Layers },
  { to: '/admin/fabric', label: 'Fabrics', icon: SwatchBook },
  { to: '/admin/studio', label: 'Studio settings', icon: Layers },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/admin/delivery-partners', label: 'Delivery Partners', icon: Truck },
];

function getBreadcrumbInfo(pathname) {
  if (pathname === '/admin') return { section: 'Dashboard', detail: null };
  if (pathname.startsWith('/admin/products')) return { section: 'Products', detail: null };
  if (pathname.startsWith('/admin/foam')) return { section: 'Foam Materials', detail: null };
  if (pathname.startsWith('/admin/fabric')) return { section: 'Fabrics', detail: null };
  if (pathname.startsWith('/admin/studio')) return { section: 'Studio settings', detail: null };
  if (pathname.startsWith('/admin/orders/')) {
    return { section: 'Orders', detail: 'Order Details', backTo: '/admin/orders' };
  }
  if (pathname.startsWith('/admin/orders')) return { section: 'Orders', detail: null };
  if (pathname.startsWith('/admin/delivery-partners')) {
    return { section: 'Delivery Partners', detail: null };
  }
  return { section: 'Dashboard', detail: null };
}

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const crumb = getBreadcrumbInfo(location.pathname);
  const initials = (user?.full_name || user?.email || 'AD').trim().slice(0, 2).toUpperCase();
  const avatarSrc = resolveMediaUrl(user?.avatar_url);

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <AdminToastProvider>
      <div className={collapsed ? 'adm-shell collapsed' : 'adm-shell'}>
        {mobileOpen && (
          <div
            className="adm-backdrop"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
        )}

        <aside
          className={mobileOpen ? 'adm-sidebar mobile-open' : 'adm-sidebar'}
          aria-label="Admin navigation"
        >
          <div className="adm-sidebar-top">
            <Link to="/admin" className="adm-brand" onClick={() => setMobileOpen(false)}>
              <span className="brand-dot" aria-hidden="true" />
              <span className="adm-hide-collapsed">
                DIY Mattress
                <span className="adm-brand-sub">Admin Console</span>
              </span>
            </Link>

            <button
              type="button"
              className="adm-collapse-btn"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
            </button>

            <button
              type="button"
              className="adm-mobile-menu-btn"
              onClick={() => setMobileOpen(false)}
              aria-label="Close sidebar"
              style={{ display: mobileOpen ? 'inline-flex' : 'none' }}
            >
              <X size={17} />
            </button>
          </div>

          <nav className="adm-nav">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    isActive ? 'adm-nav-link active' : 'adm-nav-link'
                  }
                  onClick={() => setMobileOpen(false)}
                >
                  <Icon size={18} strokeWidth={1.9} />
                  <span className="adm-hide-collapsed">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="adm-sidebar-footer">
            <div className="adm-profile-mini">
              <div className="adm-avatar">
                {avatarSrc ? (
                  <img src={avatarSrc} alt={user?.full_name || 'Admin'} referrerPolicy="no-referrer" />
                ) : (
                  initials
                )}
              </div>
              <div className="adm-profile-meta adm-hide-collapsed">
                <div className="adm-profile-name">{user?.full_name || 'Administrator'}</div>
                <div className="adm-profile-role">{user?.email || 'Admin'}</div>
              </div>
            </div>

            <button
              type="button"
              className="adm-logout-side"
              onClick={handleLogout}
              title={collapsed ? 'Logout' : undefined}
            >
              <LogOut size={16} />
              <span className="adm-hide-collapsed">Logout</span>
            </button>
          </div>
        </aside>

        <div className="adm-body">
          <header className="adm-header">
            <div className="adm-header-left">
              <button
                type="button"
                className="adm-mobile-menu-btn"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
              >
                <Menu size={18} />
              </button>
              <div>
                <div className="adm-breadcrumbs">
                  <Link to="/admin">Admin</Link>
                  <span>/</span>
                  {crumb.backTo ? (
                    <>
                      <Link to={crumb.backTo}>{crumb.section}</Link>
                      <span>/</span>
                      <span>{crumb.detail}</span>
                    </>
                  ) : (
                    <span>{crumb.section}</span>
                  )}
                </div>
                <div className="adm-header-title">{crumb.detail || crumb.section}</div>
              </div>
            </div>

            <div className="adm-header-right">
              <div className="adm-header-user">
                <span className="adm-badge adm-badge-accent">Admin</span>
                <span className="adm-header-user-name">{user?.full_name || user?.email}</span>
              </div>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                onClick={handleLogout}
              >
                <LogOut size={14} /> Logout
              </button>
            </div>
          </header>

          <main className="adm-content">
            <Outlet />
          </main>
        </div>
      </div>
    </AdminToastProvider>
  );
}
