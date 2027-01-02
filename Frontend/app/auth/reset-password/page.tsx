"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { authApi } from "@/lib/services";
import { PENDING_RESET_TOKEN_KEY } from "@/lib/auth";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    const fromQuery = searchParams.get("token");
    if (fromQuery) {
      try {
        window.sessionStorage.setItem(PENDING_RESET_TOKEN_KEY, fromQuery);
      } catch {}
      setToken(fromQuery);
      window.history.replaceState(null, "", window.location.pathname);
      return;
    }
    try {
      const saved = window.sessionStorage.getItem(PENDING_RESET_TOKEN_KEY);
      if (saved) setToken(saved);
    } catch {}
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!token) {
      setError("Reset link is missing or expired. Please request a new one.");
      return;
    }
    if (password.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.resetPassword(token, password);
      try {
        window.sessionStorage.removeItem(PENDING_RESET_TOKEN_KEY);
      } catch {}
      setToken("");
      setDone(res.message || "Password reset successfully. You can now sign in.");
    } catch (err) {
      try {
        window.sessionStorage.removeItem(PENDING_RESET_TOKEN_KEY);
      } catch {}
      setError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="diy-page-narrow">
      <div className="diy-card" style={{ maxWidth: 460, margin: "0 auto" }}>
        <div className="eyebrow">SET NEW PASSWORD</div>
        <h1 style={{ fontFamily: "var(--serif)", margin: "6px 0 8px" }}>Reset password</h1>

        {error && (
          <div className="diy-alert diy-alert-error" role="alert">
            <span>{error}</span>
          </div>
        )}
        {done ? (
          <>
            <div className="diy-alert diy-alert-success" role="status">
              <span>{done}</span>
            </div>
            <Link href="/account" className="diy-btn diy-btn-primary" style={{ width: "100%" }}>
              Sign in with new password
            </Link>
          </>
        ) : !token ? (
          <>
            <p style={{ color: "var(--muted)" }}>
              No valid reset token was found. Request a new password reset email to continue.
            </p>
            <Link href="/auth/forgot-password" className="diy-btn diy-btn-primary" style={{ width: "100%" }}>
              Request new link
            </Link>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <div className="diy-field">
              <label htmlFor="rp-new">New password</label>
              <div className="diy-pwd-wrap">
                <input
                  id="rp-new"
                  type={showPwd ? "text" : "password"}
                  autoComplete="new-password"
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
            <div className="diy-field">
              <label htmlFor="rp-confirm">Confirm password</label>
              <input
                id="rp-confirm"
                type={showPwd ? "text" : "password"}
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Re-enter password"
              />
            </div>
            <button type="submit" className="diy-btn diy-btn-primary" style={{ width: "100%" }} disabled={submitting}>
              {submitting ? "Updating…" : "Update password"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <section className="diy-state-card">
          <div className="diy-spinner" aria-hidden="true" />
        </section>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
