"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp, useAuth } from "@/components/providers";
import { authApi } from "@/lib/services";
import {
  getHomeRouteForRole,
  isSafeInternalPath,
  normalizeRole,
  OAUTH_NEXT_KEY,
  PENDING_OAUTH_TOKEN_KEY,
} from "@/lib/auth";
import { isValidPhone } from "@/lib/format";

export default function CompleteProfilePage() {
  const { loginWithSession } = useAuth();
  const { notify } = useApp();
  const router = useRouter();

  const [onboardingToken, setOnboardingToken] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : "";
    const params = new URLSearchParams(hash);
    let token = params.get("onboarding_token");
    const nameFromHash = params.get("full_name");

    if (hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }

    if (token) {
      try {
        window.sessionStorage.setItem(PENDING_OAUTH_TOKEN_KEY, token);
      } catch {}
    } else {
      try {
        token = window.sessionStorage.getItem(PENDING_OAUTH_TOKEN_KEY);
      } catch {
        token = null;
      }
    }

    if (nameFromHash) setFullName(nameFromHash);
    setOnboardingToken(token);
    if (!token) {
      setError("Your onboarding session has expired. Please sign in with Google again.");
    }
    setReady(true);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!onboardingToken) {
      setError("Missing onboarding token.");
      return;
    }
    if (!isValidPhone(phone)) {
      setError("Please enter a valid phone number (10–15 digits).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.completeOAuthProfile(onboardingToken, {
        phone: phone.trim(),
        full_name: fullName.trim() || undefined,
      });
      const role = normalizeRole(res.user.role);
      if (!role) throw new Error("Invalid user role received.");
      try {
        window.sessionStorage.removeItem(PENDING_OAUTH_TOKEN_KEY);
      } catch {}
      loginWithSession(res.access_token, res.user);
      notify("Profile completed. Welcome to DIY Mattress!", "success");

      let destination = getHomeRouteForRole(role);
      try {
        const next = window.sessionStorage.getItem(OAUTH_NEXT_KEY);
        window.sessionStorage.removeItem(OAUTH_NEXT_KEY);
        if (isSafeInternalPath(next)) destination = next;
      } catch {}
      router.replace(destination);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not complete profile.";
      // Clear token on terminal auth failure so stale tokens do not linger.
      if (msg.toLowerCase().includes("expired") || msg.toLowerCase().includes("invalid")) {
        try {
          window.sessionStorage.removeItem(PENDING_OAUTH_TOKEN_KEY);
        } catch {}
        setOnboardingToken(null);
      }
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (!ready) {
    return (
      <section className="diy-state-card">
        <div className="diy-spinner" aria-hidden="true" />
      </section>
    );
  }

  return (
    <section className="diy-page-narrow">
      <div className="diy-card" style={{ maxWidth: 480, margin: "0 auto" }}>
        <div className="eyebrow">ONE LAST STEP</div>
        <h1 style={{ fontFamily: "var(--serif)", margin: "6px 0 8px" }}>Complete your profile</h1>
        <p style={{ color: "var(--muted)", marginTop: 0 }}>
          Add your phone number so our delivery team can reach you about your orders.
        </p>

        {error && (
          <div className="diy-alert diy-alert-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {onboardingToken ? (
          <form onSubmit={handleSubmit} noValidate>
            <div className="diy-field">
              <label htmlFor="cp-name">Full name</label>
              <input
                id="cp-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
              />
            </div>
            <div className="diy-field">
              <label htmlFor="cp-phone">Phone number</label>
              <input
                id="cp-phone"
                type="tel"
                autoComplete="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 9876543210"
              />
            </div>
            <button type="submit" className="diy-btn diy-btn-primary" style={{ width: "100%" }} disabled={submitting}>
              {submitting ? "Saving…" : "Finish & continue"}
            </button>
          </form>
        ) : (
          <Link href="/account" className="diy-btn diy-btn-primary" style={{ width: "100%" }}>
            Return to sign in
          </Link>
        )}
      </div>
    </section>
  );
}
