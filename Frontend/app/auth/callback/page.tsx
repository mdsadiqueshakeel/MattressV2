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
import type { UserRole } from "@/lib/types";

function consumeOAuthNext(role: UserRole): string {
  try {
    const raw = window.sessionStorage.getItem(OAUTH_NEXT_KEY);
    window.sessionStorage.removeItem(OAUTH_NEXT_KEY);
    if (isSafeInternalPath(raw)) {
      if (raw.startsWith("/workspace/admin") && role !== "admin") return getHomeRouteForRole(role);
      if (raw.startsWith("/workspace/delivery") && role !== "delivery" && role !== "admin") {
        return getHomeRouteForRole(role);
      }
      return raw;
    }
  } catch {
    // ignore
  }
  return getHomeRouteForRole(role);
}

export default function OAuthCallbackPage() {
  const { loginWithSession } = useAuth();
  const { notify } = useApp();
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function complete() {
      const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : "";
      const params = new URLSearchParams(hash);
      const errParam = params.get("error");
      let token = params.get("access_token");

      if (hash) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }

      if (errParam) {
        try {
          window.sessionStorage.removeItem(PENDING_OAUTH_TOKEN_KEY);
        } catch {}
        if (active) setError(`Google sign-in failed: ${errParam.replace(/_/g, " ")}`);
        return;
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

      if (!token) {
        if (active) setError("Missing sign-in token from Google OAuth callback.");
        return;
      }

      try {
        const user = await authApi.me({ token });
        const role = normalizeRole(user.role);
        if (!role) throw new Error("Invalid user role received.");
        try {
          window.sessionStorage.removeItem(PENDING_OAUTH_TOKEN_KEY);
        } catch {}
        if (!active) return;
        loginWithSession(token, user);
        notify(`Welcome, ${user.full_name}.`, "success");
        router.replace(consumeOAuthNext(role));
      } catch (err) {
        // Always clear pending token on error so raw tokens don't linger in sessionStorage.
        try {
          window.sessionStorage.removeItem(PENDING_OAUTH_TOKEN_KEY);
        } catch {}
        if (active) setError(err instanceof Error ? err.message : "Could not verify Google sign-in.");
      }
    }

    complete();
    return () => {
      active = false;
    };
  }, [loginWithSession, notify, router]);

  if (error) {
    return (
      <section className="diy-state-card">
        <div className="eyebrow">GOOGLE SIGN-IN</div>
        <h1>Unable to complete sign-in</h1>
        <p role="alert">{error}</p>
        <Link href="/account" className="diy-btn diy-btn-primary">
          Back to sign in
        </Link>
      </section>
    );
  }

  return (
    <section className="diy-state-card">
      <div className="diy-spinner" aria-hidden="true" />
      <h1>Completing Google sign-in…</h1>
      <p>Verifying your account securely.</p>
    </section>
  );
}
