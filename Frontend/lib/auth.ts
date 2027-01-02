import type { UserResponse, UserRole } from "./types";

export const TOKEN_STORAGE_KEY = "diy-auth-token";
export const USER_STORAGE_KEY = "diy-auth-user";
export const PENDING_OAUTH_TOKEN_KEY = "diy-oauth-pending-token";
export const OAUTH_NEXT_KEY = "diy-oauth-next";
export const PENDING_RESET_TOKEN_KEY = "diy-reset-pending-token";

export interface JwtClaims {
  sub?: string;
  email?: string;
  role?: string;
  token_use?: string;
  exp?: number;
  iat?: number;
}

function base64UrlDecode(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return atob(normalized + "=".repeat(padLen));
}

export function decodeJwtPayload(token: string | null | undefined): JwtClaims | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const json = base64UrlDecode(parts[1]);
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as JwtClaims) : null;
  } catch {
    return null;
  }
}

export function isJwtExpired(claims: JwtClaims | null, skewSeconds = 10): boolean {
  if (!claims || typeof claims.exp !== "number") return true;
  return claims.exp * 1000 <= Date.now() + skewSeconds * 1000;
}

export function normalizeRole(value: unknown): UserRole | null {
  if (value === "admin" || value === "delivery" || value === "user") return value;
  return null;
}

export function getHomeRouteForRole(role: UserRole | null | undefined): string {
  if (role === "admin") return "/workspace/admin";
  if (role === "delivery") return "/workspace/delivery";
  return "/";
}

export function isSafeInternalPath(path: unknown): path is string {
  if (typeof path !== "string") return false;
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return false;
  return !/[\u0000-\u001f]/.test(path);
}

export function isAllowedOAuthUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function readStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return null;
    const claims = decodeJwtPayload(token);
    if (!claims || isJwtExpired(claims)) {
      clearSession();
      return null;
    }
    if (claims.token_use !== "access") {
      clearSession();
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

export function readStoredUser(): UserResponse | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserResponse;
    if (!parsed || typeof parsed !== "object" || !normalizeRole(parsed.role)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(token: string, user: UserResponse): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors in restricted browsers.
  }
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
