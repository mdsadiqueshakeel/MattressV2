import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { getHomeRouteForRole, getRoleLabel } from '../lib/auth.js';

/**
 * Protects a route by authentication and optional allowedRoles list.
 * Redirects guests to `/auth` and shows a 403 view for wrong roles.
 */
export default function ProtectedRoute({ allowedRoles, children }) {
  const { isAuthenticated, isLoading, role, hasRole } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <section className="page-hero">
        <span className="eyebrow">RBAC · Verifying Access</span>
        <h1 className="big-headline">Checking</h1>
        <p className="subtitle">Verifying your token and role with the server...</p>
      </section>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" replace state={{ from: location }} />;
  }

  if (allowedRoles && allowedRoles.length > 0 && !hasRole(allowedRoles)) {
    const requiredText = allowedRoles.map(getRoleLabel).join(' or ');
    return (
      <section className="page-hero">
        <span className="eyebrow">403 · Access Denied</span>
        <h1 className="big-headline">No Access</h1>
        <p className="subtitle">
          Your account role is <strong>{getRoleLabel(role)}</strong>, which does
          not have permission to view this page. Required role:{' '}
          <strong>{requiredText}</strong>.
        </p>
        <div className="action-row">
          <Link to={getHomeRouteForRole(role)} className="btn btn-primary">
            Go to {getRoleLabel(role)} Home
          </Link>
          <Link to="/" className="btn btn-google">
            Back to Home
          </Link>
        </div>
      </section>
    );
  }

  return children;
}
