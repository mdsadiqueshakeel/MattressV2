import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  buildApiUrl,
  clearUrlHash,
  getHomeRouteForRole,
  parseHashParams,
  saveSession,
} from '../lib/auth.js';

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
  const [error, setError] = useState('');

  useEffect(() => {
    const params = parseHashParams();
    const accessToken = params.get('access_token');
    const oauthError = params.get('error');

    // Immediately strip sensitive tokens from the URL fragment.
    clearUrlHash();

    if (oauthError) {
      setError(ERROR_MESSAGES[oauthError] || 'Google sign-in failed. Please try again.');
      return;
    }

    if (!accessToken) {
      setError('No access token received from sign-in.');
      return;
    }

    let cancelled = false;

    async function loadUser() {
      try {
        const res = await fetch(buildApiUrl('/api/v1/auth/me'), {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) {
            setError(data.error || 'Failed to verify your session.');
          }
          return;
        }
        saveSession(accessToken, data);
        if (!cancelled) {
          navigate(getHomeRouteForRole(data.role), { replace: true });
        }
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
  }, [navigate]);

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
