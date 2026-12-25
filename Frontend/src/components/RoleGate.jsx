import { useAuth } from '../context/AuthContext.jsx';

/**
 * Conditionally renders UI sections based on the active user's role.
 */
export default function RoleGate({ allowedRoles, fallback = null, children }) {
  const { isAuthenticated, hasRole } = useAuth();

  if (!isAuthenticated) return fallback;
  if (allowedRoles && allowedRoles.length > 0 && !hasRole(allowedRoles)) {
    return fallback;
  }

  return children;
}
