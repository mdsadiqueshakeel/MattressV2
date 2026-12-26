import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { authFetch, getRoleLabel } from '../lib/auth.js';

export default function DeliveryPartnerPage() {
  const { id } = useParams();
  const location = useLocation();
  const { user, role, accessToken, logout } = useAuth();
  const [checkState, setCheckState] = useState('verifying');

  const isManageView = location.pathname.includes('/manage');

  useEffect(() => {
    let cancelled = false;

    async function verifyDeliveryAccess() {
      try {
        const res = await authFetch('/api/v1/delivery/me', {}, accessToken);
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

    verifyDeliveryAccess();
    return () => {
      cancelled = true;
    };
  }, [accessToken, logout]);

  return (
    <section className="page-hero">
      <span className="eyebrow">Delivery Portal · {getRoleLabel(role)}</span>
      <h1 className="big-headline">
        {id ? (
          <>Delivery <em>details</em></>
        ) : isManageView ? (
          <>Manage <em>deliveries</em></>
        ) : (
          <>Delivery <em>partner</em></>
        )}
      </h1>
      <p className="subtitle">
        Signed in as <strong>{user?.full_name || user?.email}</strong>.{' '}
        {id
          ? `Viewing delivery ID: ${id}.`
          : isManageView
          ? 'Manage assigned deliveries, pickups, and handover statuses.'
          : 'Partner overview for today’s assigned mattress deliveries.'}
      </p>

      <div className={`status-pill status-${checkState}`}>
        {checkState === 'verifying' && 'Verifying delivery permission with backend...'}
        {checkState === 'verified' && `Backend RBAC verified: ${role} access granted`}
        {checkState === 'denied' && 'Backend denied delivery access for this token'}
        {checkState === 'offline' && 'Could not reach backend to re-verify permission'}
      </div>

      <div className="role-pills">
        <Link
          to="/delivery"
          className={!isManageView ? 'role-pill selected' : 'role-pill'}
        >
          Dashboard
        </Link>
        <Link
          to="/delivery/manage"
          className={isManageView && !id ? 'role-pill selected' : 'role-pill'}
        >
          Manage Deliveries
        </Link>
        <Link
          to="/delivery/manage/sample-delivery-1"
          className={id ? 'role-pill selected' : 'role-pill'}
        >
          Sample Detail
        </Link>
      </div>

      <span className="route-badge">
        Routes: /delivery · /delivery/manage · /delivery/manage/:id
      </span>
    </section>
  );
}
