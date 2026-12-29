import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  TOKEN_KEY,
  USER_KEY,
  authFetch,
  clearSession,
  getRoleFromToken,
  getSession,
  normalizeRole,
  saveSession,
} from '../lib/auth.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const initialSession = useMemo(() => getSession(), []);
  const [accessToken, setAccessToken] = useState(
    initialSession?.accessToken ?? null
  );
  const [user, setUser] = useState(initialSession?.user ?? null);
  const [role, setRole] = useState(initialSession?.role ?? null);
  // Show loading until initial token is verified with backend `/api/v1/auth/me`.
  const [isLoading, setIsLoading] = useState(Boolean(initialSession?.accessToken));

  const logout = useCallback(() => {
    clearSession();
    setAccessToken(null);
    setUser(null);
    setRole(null);
    setIsLoading(false);
  }, []);

  const loginWithSession = useCallback((token, userData) => {
    const tokenRole = getRoleFromToken(token);
    const resolvedRole = normalizeRole(userData?.role) ?? tokenRole;

    saveSession(token, userData);
    setAccessToken(token);
    setUser(userData ?? null);
    setRole(resolvedRole);
    setIsLoading(false);
  }, []);

  const refreshUser = useCallback(
    async (tokenOverride) => {
      const token = tokenOverride ?? accessToken;
      if (!token) {
        logout();
        return null;
      }

      const tokenRole = getRoleFromToken(token);
      if (!tokenRole) {
        logout();
        return null;
      }

      try {
        const res = await authFetch('/api/v1/auth/me', {}, token);
        if (res.status === 401 || res.status === 403) {
          logout();
          return null;
        }
        if (!res.ok) {
          setIsLoading(false);
          return null;
        }

        const freshUser = await res.json();
        const authoritativeRole = normalizeRole(freshUser.role) ?? tokenRole;
        saveSession(token, freshUser);
        setAccessToken(token);
        setUser(freshUser);
        setRole(authoritativeRole);
        setIsLoading(false);
        return freshUser;
      } catch {
        // Keep token-decoded UI state if backend is momentarily unreachable.
        setRole(tokenRole);
        setIsLoading(false);
        return null;
      }
    },
    [accessToken, logout]
  );

  // Verify stored JWT with backend on mount (prevents tampered/revoked tokens).
  useEffect(() => {
    if (!initialSession?.accessToken) {
      setIsLoading(false);
      return;
    }
    refreshUser(initialSession.accessToken);
    // Run only once on mount for the initial stored session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync login/logout across multiple browser tabs.
  useEffect(() => {
    function handleStorage(event) {
      if (event.key !== TOKEN_KEY && event.key !== USER_KEY && event.key !== null) {
        return;
      }
      const next = getSession();
      if (!next) {
        setAccessToken(null);
        setUser(null);
        setRole(null);
        setIsLoading(false);
        return;
      }
      setAccessToken(next.accessToken);
      setUser(next.user);
      setRole(next.role);
      refreshUser(next.accessToken);
    }

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [refreshUser]);

  const hasRole = useCallback(
    (...allowedRoles) => {
      if (!role) return false;
      const flat = allowedRoles.flat().map(normalizeRole).filter(Boolean);
      return flat.includes(role);
    },
    [role]
  );

  const value = useMemo(
    () => ({
      accessToken,
      user,
      role,
      isAuthenticated: Boolean(accessToken && role),
      isLoading,
      loginWithSession,
      logout,
      refreshUser,
      hasRole,
    }),
    [accessToken, user, role, isLoading, loginWithSession, logout, refreshUser, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
