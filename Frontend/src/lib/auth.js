const rawApiBase = import.meta.env.VITE_API_BASE_URL;
export const API_BASE_URL =
  rawApiBase !== undefined ? rawApiBase.replace(/\/+$/, '') : '';

const TOKEN_KEY = 'diy_mattress_access_token';
const USER_KEY = 'diy_mattress_user';
const ONBOARDING_KEY = 'diy_mattress_onboarding_token';

export function getHomeRouteForRole(role) {
  switch (role) {
    case 'admin':
      return '/admin';
    case 'delivery':
      return '/delivery';
    default:
      return '/';
  }
}

export function saveSession(accessToken, user) {
  localStorage.setItem(TOKEN_KEY, accessToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function getSession() {
  const accessToken = localStorage.getItem(TOKEN_KEY);
  const userRaw = localStorage.getItem(USER_KEY);
  if (!accessToken || !userRaw) return null;
  try {
    return { accessToken, user: JSON.parse(userRaw) };
  } catch {
    return null;
  }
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
