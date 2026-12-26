const rawApiBase = import.meta.env.VITE_API_BASE_URL;
export const API_BASE_URL =
  typeof rawApiBase === 'string' ? rawApiBase.trim().replace(/\/+$/, '') : '';

export const TOKEN_KEY = 'diy_mattress_access_token';
export const USER_KEY = 'diy_mattress_user';
const ONBOARDING_KEY = 'diy_mattress_onboarding_token';

export const ROLES = {
  USER: 'user',
  ADMIN: 'admin',
  DELIVERY: 'delivery',
};

const VALID_ROLES = new Set(Object.values(ROLES));

export function normalizeRole(role) {
  if (typeof role !== 'string') return null;
  const normalized = role.trim().toLowerCase();
  return VALID_ROLES.has(normalized) ? normalized : null;
}

export function getRoleLabel(role) {
  switch (normalizeRole(role)) {
    case ROLES.ADMIN:
      return 'Admin';
    case ROLES.DELIVERY:
      return 'Delivery Partner';
    case ROLES.USER:
      return 'User';
    default:
      return 'Guest';
  }
}

export function getHomeRouteForRole(role) {
  switch (normalizeRole(role)) {
    case ROLES.ADMIN:
      return '/admin';
    case ROLES.DELIVERY:
      return '/delivery';
    default:
      return '/';
  }
}

/**
 * Decodes a JWT payload (base64url UTF-8) strictly for client-side UI state.
 * Never rely on this alone for security — the Rust backend verifies signature
 * and fetches the authoritative role from PostgreSQL on every protected request.
 */
export function decodeJwtPayload(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const payload = JSON.parse(json);
    return payload && typeof payload === 'object' ? payload : null;
  } catch {
    return null;
  }
}

export function isJwtExpired(payload) {
  if (!payload || typeof payload.exp !== 'number') return true;
  return payload.exp * 1000 <= Date.now();
}

/**
 * Reads the role claim from an unexpired full-access JWT.
 * Rejects expired tokens and scoped `oauth_onboarding` tokens.
 */
export function getRoleFromToken(token) {
  const payload = decodeJwtPayload(token);
  if (!payload || isJwtExpired(payload)) return null;
  if (payload.token_use && payload.token_use !== 'access') return null;
  return normalizeRole(payload.role);
}

export function getAccessToken() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return null;
  const payload = decodeJwtPayload(token);
  if (!payload || isJwtExpired(payload)) return null;
  if (payload.token_use && payload.token_use !== 'access') return null;
  return token;
}

export function saveSession(accessToken, user) {
  localStorage.setItem(TOKEN_KEY, accessToken);
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
}

export function getSession() {
  const accessToken = getAccessToken();
  if (!accessToken) return null;

  const role = getRoleFromToken(accessToken);
  if (!role) return null;

  let user = null;
  const userRaw = localStorage.getItem(USER_KEY);
  if (userRaw) {
    try {
      user = JSON.parse(userRaw);
    } catch {
      user = null;
    }
  }

  return { accessToken, role, user };
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function saveOnboardingToken(token) {
  sessionStorage.setItem(ONBOARDING_KEY, token);
}

export function getOnboardingToken() {
  return sessionStorage.getItem(ONBOARDING_KEY);
}

export function clearOnboardingToken() {
  sessionStorage.removeItem(ONBOARDING_KEY);
}

export function parseHashParams() {
  const raw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  return new URLSearchParams(raw);
}

export function clearUrlHash() {
  window.history.replaceState(
    null,
    '',
    window.location.pathname + window.location.search
  );
}

export function buildApiUrl(path) {
  return `${API_BASE_URL}${path}`;
}

export async function authFetch(path, options = {}, tokenOverride) {
  const token = tokenOverride ?? getAccessToken();
  const headers = {
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(buildApiUrl(path), {
    ...options,
    headers,
  });
}
