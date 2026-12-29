import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import {
  buildApiUrl,
  clearUrlHash,
  getHomeRouteForRole,
  parseHashParams,
} from '../lib/auth.js';

const PENDING_OAUTH_TOKEN_KEY = 'diy_mattress_pending_oauth_token';

const ERROR_MESSAGES = {
  oauth_denied: 'Google sign-in was canceled or denied.',
  missing_oauth_params: 'Missing OAuth parameters from provider.',
  invalid_or_expired_state: 'Sign-in session expired. Please try again.',
  token_exchange_failed: 'Could not complete token exchange with Google.',
  userinfo_failed: 'Could not load your Google profile.',
  email_not_verified: 'Your Google account email must be verified.',
  account_deactivated: 'This account has been deactivated.',
  invalid_email: 'Google did not return a valid email address.',
};

export default function OAuthCallbackPage() {
  const navigate = useNavigate();
  const { loginWithSession } = useAuth();
  const [error, setError] = useState('');

  useEffect(() => {
    const params = parseHashParams();
    const hashToken = params.get('access_token');
    const hashError = params.get('error');

    // Persist access token briefly across React StrictMode remounts, then strip URL hash immediately.
    if (hashToken) {
      sessionStorage.setItem(PENDING_OAUTH_TOKEN_KEY, hashToken);
      clearUrlHash();
    } else if (hashError) {
      sessionStorage.removeItem(PENDING_OAUTH_TOKEN_KEY);
      clearUrlHash();
      setError(
        ERROR_MESSAGES[hashError] || 'Google sign-in failed. Please try again.'
      );
      return;
    }

    const accessToken =
      hashToken || sessionStorage.getItem(PENDING_OAUTH_TOKEN_KEY);
    if (!accessToken) {
      setError((prev) => prev || 'No access token received from sign-in.');
      return;
    }

    let cancelled = false;

    async function loadUser() {
      try {
        const res = await fetch(buildApiUrl('/api/v1/auth/me'), {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;

        sessionStorage.removeItem(PENDING_OAUTH_TOKEN_KEY);
        if (!res.ok) {
          setError(data.error || 'Failed to verify your session.');
          return;
        }
        loginWithSession(accessToken, data);
        navigate(getHomeRouteForRole(data.role), { replace: true });
      } catch {
        if (!cancelled) {
          setError('Unable to reach the backend server.');
        }
      }
    }

    loadUser();
    return () => {
      cancelled = true;
    };
  }, [navigate, loginWithSession]);

  return (
    <section className="page-hero">
      <span className="eyebrow">Google OAuth</span>
      <h1 className="big-headline">{error ? 'Sign-In Issue' : 'Signing In'}</h1>
      {error ? (
        <>
          <p className="subtitle">{error}</p>
          <div>
            <Link to="/auth" className="btn btn-primary">
              Back to Login
            </Link>
          </div>
        </>
      ) : (
        <p className="subtitle">Verifying your account and role...</p>
      )}
    </section>
  );
}
