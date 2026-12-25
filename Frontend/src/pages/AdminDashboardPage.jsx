import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { authFetch, getRoleLabel } from '../lib/auth.js';

const adminModules = [
  {
    index: 'Catalog',
    title: 'Products',
    to: '/admin/catalog?tab=products',
    desc: 'List, add, and edit mattress products and sizes.',
  },
  {
    index: 'Materials',
    title: 'Fabric & Foam',
    to: '/admin/catalog?tab=fabric',
    desc: 'Manage cover fabrics, comfort foam, and support core layers.',
  },
  {
    index: 'Fulfillment',
    title: 'Orders',
    to: '/admin/orders',
    desc: 'Track orders, inspect details, and assign deliveries.',
  },
];

export default function AdminDashboardPage() {
  const { user, role, accessToken, logout } = useAuth();
  const [checkState, setCheckState] = useState('verifying');

  useEffect(() => {
    let cancelled = false;

    async function verifyAdminAccess() {
      try {
        const res = await authFetch('/api/v1/admin/me', {}, accessToken);
        if (cancelled) return;
        if (res.status === 401) {
          logout();
          return;
        }
        setCheckState(res.ok ? 'verified' : 'denied');
      } catch {
        if (!cancelled) setCheckState('offline');
      }
    }

    verifyAdminAccess();
    return () => {
      cancelled = true;
    };
  }, [accessToken, logout]);

  return (
    <section className="page-hero">
      <span className="eyebrow">Admin RBAC · {getRoleLabel(role)}</span>
      <h1 className="big-headline">Admin Dashboard</h1>
      <p className="subtitle">
        Signed in as <strong>{user?.full_name || user?.email}</strong>. Manage
        mattress products, fabric, foam, and customer orders.
      </p>

      <div className={`status-pill status-${checkState}`}>
        {checkState === 'verifying' && 'Verifying admin permission with backend...'}
        {checkState === 'verified' && 'Backend RBAC verified: admin access granted'}
        {checkState === 'denied' && 'Backend denied admin access for this token'}
        {checkState === 'offline' && 'Could not reach backend to re-verify permission'}
      </div>

      <div className="card-grid">
        {adminModules.map((mod) => (
          <Link key={mod.title} to={mod.to} className="nav-card">
            <span className="nav-card-index">{mod.index}</span>
            <span className="nav-card-title">{mod.title}</span>
            <span className="nav-card-desc">{mod.desc}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
