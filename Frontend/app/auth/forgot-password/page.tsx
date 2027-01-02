"use client";

import { useState } from "react";
import Link from "next/link";
import { authApi } from "@/lib/services";
import { isValidEmail } from "@/lib/format";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!isValidEmail(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword(email.trim());
      setSuccess(res.message || "If an account exists for that email, a reset link has been sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send password reset email.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="diy-page-narrow">
      <div className="diy-card" style={{ maxWidth: 460, margin: "0 auto" }}>
        <div className="eyebrow">ACCOUNT RECOVERY</div>
        <h1 style={{ fontFamily: "var(--serif)", margin: "6px 0 8px" }}>Forgot password?</h1>
        <p style={{ color: "var(--muted)", marginTop: 0 }}>
          Enter the email registered to your customer account and we&apos;ll send a single-use reset link.
        </p>

        {error && (
          <div className="diy-alert diy-alert-error" role="alert">
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="diy-alert diy-alert-success" role="status">
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="diy-field">
            <label htmlFor="fp-email">Email address</label>
            <input
              id="fp-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <button type="submit" className="diy-btn diy-btn-primary" style={{ width: "100%" }} disabled={submitting}>
            {submitting ? "Sending…" : "Send reset link"}
          </button>
        </form>

        <p style={{ marginTop: 16, textAlign: "center", fontSize: 13 }}>
          <Link href="/account" className="diy-link">
            Back to sign in
          </Link>
        </p>
      </div>
    </section>
  );
}
