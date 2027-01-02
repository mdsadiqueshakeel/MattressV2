"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LogOut,
  MapPin,
  Package,
  ShieldCheck,
  Truck,
  UserRound,
} from "lucide-react";
import { useApp, useAuth } from "@/components/providers";
import { authApi } from "@/lib/services";
import { buildApiUrl } from "@/lib/api";
import {
  getHomeRouteForRole,
  isAllowedOAuthUrl,
  isSafeInternalPath,
  normalizeRole,
  OAUTH_NEXT_KEY,
} from "@/lib/auth";
import { isValidEmail, isValidPhone } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import type { UserRole } from "@/lib/types";

function resolvePostLoginPath(role: UserRole, nextParam: string | null): string {
  if (isSafeInternalPath(nextParam)) {
    if (nextParam.startsWith("/workspace/admin") && role !== "admin") {
      return getHomeRouteForRole(role);
    }
    if (nextParam.startsWith("/workspace/delivery") && role !== "delivery" && role !== "admin") {
      return getHomeRouteForRole(role);
    }
    return nextParam;
  }
  return getHomeRouteForRole(role);
}

function AccountContent() {
  const { isAuthenticated, user, role, authLoading, loginWithSession, logout } = useAuth();
  const { notify } = useApp();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlMode = searchParams.get("mode") === "register" ? "register" : "signin";
  const nextParam = searchParams.get("next");

  const [mode, setMode] = useState<"signin" | "register">(urlMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setMode(urlMode);
    setError("");
  }, [urlMode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!isValidEmail(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (mode === "register") {
      if (fullName.trim().length < 2) {
        setError("Please enter your full name.");
        return;
      }
      if (!isValidPhone(phone)) {
        setError("Please enter a valid phone number (10–15 digits).");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res =
        mode === "register"
          ? await authApi.signup({
              full_name: fullName.trim(),
              email: email.trim(),
              phone: phone.trim(),
              password,
            })
          : await authApi.login({ email: email.trim(), password });

      const resolvedRole = normalizeRole(res?.user?.role);
      if (!res?.access_token || !resolvedRole) {
        throw new Error("Unexpected authentication response from server.");
      }

      loginWithSession(res.access_token, res.user);
      notify(mode === "register" ? "Account created. Welcome!" : `Welcome back, ${res.user.full_name}.`, "success");
      router.replace(resolvePostLoginPath(resolvedRole, nextParam));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleGoogleSignIn() {
    setError("");
    const configured = (process.env.NEXT_PUBLIC_GOOGLE_AUTH_URL || "").trim();
    const target = configured || buildApiUrl("/api/v1/auth/oauth/google");
    if (!isAllowedOAuthUrl(target)) {
      setError("Google sign-in URL is misconfigured.");
      return;
    }
    try {
      if (isSafeInternalPath(nextParam)) {
        window.sessionStorage.setItem(OAUTH_NEXT_KEY, nextParam);
      } else {
        window.sessionStorage.removeItem(OAUTH_NEXT_KEY);
      }
    } catch {
      // Ignore storage failures
    }
    window.location.assign(target);
  }

  if (authLoading) {
    return (
      <section className="diy-state-card">
        <div className="diy-spinner" aria-hidden="true" />
        <p>Checking your account session…</p>
      </section>
    );
  }

  if (isAuthenticated && user) {
    const avatarSrc = resolveMediaUrl(user.avatar_url);
    return (
      <section className="diy-page-narrow">
        <div className="diy-card">
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", marginBottom: 22 }}>
            {avatarSrc ? (
              <img src={avatarSrc} alt={user.full_name} className="diy-avatar" />
            ) : (
              <div className="diy-avatar" aria-hidden="true">
                {user.full_name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div style={{ flex: 1, minWidth: 200 }}>
              <span className="diy-badge diy-badge-wine" style={{ marginBottom: 6 }}>
                {role}
              </span>
              <h1 style={{ margin: 0, fontFamily: "var(--serif)", fontSize: 28 }}>{user.full_name}</h1>
              <p style={{ margin: "2px 0 0", color: "var(--muted)" }}>
                {user.email}
                {user.phone ? ` · ${user.phone}` : ""}
              </p>
            </div>
            <button
              type="button"
              className="diy-btn diy-btn-danger"
              onClick={() => {
                logout();
                notify("You have signed out.", "info");
              }}
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>

          <div className="diy-form-grid" style={{ gap: 12 }}>
            <Link href="/profile" className="diy-choice-card" style={{ marginBottom: 0 }}>
              <UserRound size={18} />
              <div style={{ marginTop: 8, fontWeight: 700 }}>Profile & Password</div>
              <small style={{ color: "var(--muted)" }}>Update contact details or change password</small>
            </Link>
            <Link href="/addresses" className="diy-choice-card" style={{ marginBottom: 0 }}>
              <MapPin size={18} />
              <div style={{ marginTop: 8, fontWeight: 700 }}>Saved Addresses</div>
              <small style={{ color: "var(--muted)" }}>Pin and manage delivery locations</small>
            </Link>
            <Link href="/orders" className="diy-choice-card" style={{ marginBottom: 0 }}>
              <Package size={18} />
              <div style={{ marginTop: 8, fontWeight: 700 }}>My Orders</div>
              <small style={{ color: "var(--muted)" }}>Track deliveries or cancel eligible orders</small>
            </Link>
            {role === "admin" && (
              <Link href="/workspace/admin" className="diy-choice-card" style={{ marginBottom: 0 }}>
                <ShieldCheck size={18} />
                <div style={{ marginTop: 8, fontWeight: 700 }}>Admin Workspace</div>
                <small style={{ color: "var(--muted)" }}>Catalog, studio policy, partners & orders</small>
              </Link>
            )}
            {(role === "delivery" || role === "admin") && (
              <Link href="/workspace/delivery" className="diy-choice-card" style={{ marginBottom: 0 }}>
                <Truck size={18} />
                <div style={{ marginTop: 8, fontWeight: 700 }}>Delivery Portal</div>
                <small style={{ color: "var(--muted)" }}>Manage assigned deliveries & cash collection</small>
              </Link>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="diy-auth-shell">
      <div className="diy-auth-art">
        <div>
          <div className="eyebrow" style={{ color: "inherit", opacity: 0.8 }}>
            DIY MATTRESS ACCOUNT
          </div>
          <h1>
            Rest well.
            <br />
            Manage everything in one place.
          </h1>
          <p>
            Sync your shopping bag across devices, save custom 3D mattress builds, manage pinned
            delivery addresses, and track orders in real time.
          </p>
        </div>
        <div style={{ display: "grid", gap: 8, fontSize: 13.5, opacity: 0.92 }}>
          <span>• Server-verified pricing & live stock checks</span>
          <span>• Fast Google OAuth sign-in or email & password</span>
          <span>• Staff accounts route automatically to their workspace</span>
        </div>
      </div>

      <div className="diy-auth-panel">
        <div className="diy-tabs" role="tablist" aria-label="Account mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            className={mode === "signin" ? "active" : ""}
            onClick={() => {
              setMode("signin");
              setError("");
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            className={mode === "register" ? "active" : ""}
            onClick={() => {
              setMode("register");
              setError("");
            }}
          >
            Create account
          </button>
        </div>

        {error && (
          <div className="diy-alert diy-alert-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          {mode === "register" && (
            <div className="diy-field">
              <label htmlFor="auth-fullname">Full name</label>
              <input
                id="auth-fullname"
                name="full_name"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Priya Sharma"
              />
            </div>
          )}

          <div className="diy-field">
            <label htmlFor="auth-email">Email address</label>
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          {mode === "register" && (
            <div className="diy-field">
              <label htmlFor="auth-phone">Phone number</label>
              <input
                id="auth-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 9876543210"
              />
            </div>
          )}

          <div className="diy-field">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label htmlFor="auth-password">Password</label>
              {mode === "signin" && (
                <Link href="/auth/forgot-password" className="diy-link" style={{ fontSize: 12.5 }}>
                  Forgot password?
                </Link>
              )}
            </div>
            <div className="diy-pwd-wrap">
              <input
                id="auth-password"
                name="password"
                type={showPwd ? "text" : "password"}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
              <button
                type="button"
                className="diy-pwd-toggle"
                aria-label={showPwd ? "Hide password" : "Show password"}
                onClick={() => setShowPwd((v) => !v)}
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button type="submit" className="diy-btn diy-btn-primary" style={{ width: "100%" }} disabled={submitting}>
            {submitting ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}
            <ArrowRight size={16} />
          </button>
        </form>

        <div className="diy-divider">or</div>

        <button type="button" className="diy-btn" style={{ width: "100%" }} onClick={handleGoogleSignIn}>
          Continue with Google
        </button>

        <p style={{ marginTop: 16, fontSize: 12.5, color: "var(--muted)", textAlign: "center" }}>
          Admin &amp; delivery partner accounts sign in here and route automatically to their workspace.
        </p>
      </div>
    </section>
  );
}

export default function AccountPage() {
  return (
    <Suspense
      fallback={
        <section className="diy-state-card">
          <div className="diy-spinner" aria-hidden="true" />
          <p>Loading account…</p>
        </section>
      }
    >
      <AccountContent />
    </Suspense>
  );
}
