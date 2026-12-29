import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { buildApiUrl } from '../lib/auth.js';

const PENDING_RESET_TOKEN_KEY = 'diy_mattress_reset_token';

export default function ResetPasswordPage() {
  const { token: paramToken } = useParams();
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const incomingToken = paramToken || searchParams.get('token');
    if (incomingToken) {
      sessionStorage.setItem(PENDING_RESET_TOKEN_KEY, incomingToken);
      setToken(incomingToken);
      // Remove token from address bar immediately while staying StrictMode-safe.
      window.history.replaceState(null, '', '/auth/reset-password');
      return;
    }

    const stored = sessionStorage.getItem(PENDING_RESET_TOKEN_KEY);
    if (stored) {
      setToken(stored);
    } else {
      setError((prev) => prev || 'Reset token is missing or expired. Request a new reset link.');
    }
  }, [paramToken, searchParams]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!token) {
      setError('Reset token is missing. Please request a new reset link.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(buildApiUrl('/api/v1/auth/reset-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          new_password: newPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Could not reset your password.');
        return;
      }

      sessionStorage.removeItem(PENDING_RESET_TOKEN_KEY);
      setToken('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess(
        data.message ||
          'Password has been reset successfully. You can now sign in with your new password.'
      );
    } catch {
      setError('Unable to reach the server. Please check that the backend is running.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page-hero">
      <span className="eyebrow">Account Recovery · New Password</span>
      <h1 className="big-headline">Reset Password</h1>
      <p className="subtitle">
        Choose a new password for your customer account. Admin and Delivery
        Partner accounts cannot reset passwords via this flow.
      </p>

      <div className="auth-card">
        {success ? (
          <>
            <p className="form-success">{success}</p>
            <Link to="/auth" className="btn btn-primary">
              Go to Login
            </Link>
          </>
        ) : token ? (
          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="field">
              <span>New Password</span>
              <input
                type="password"
                required
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </label>

            <label className="field">
              <span>Confirm New Password</span>
              <input
                type="password"
                required
                minLength={8}
                maxLength={128}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
              />
            </label>

            {error && <p className="form-error">{error}</p>}

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        ) : (
          <>
            {error && <p className="form-error">{error}</p>}
            <Link to="/auth/forgot-password" className="btn btn-primary">
              Request New Reset Link
            </Link>
          </>
        )}

        {!success && (
          <div className="auth-helper-row">
            <Link to="/auth" className="text-link">
              ← Back to Sign Up / Login
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
