import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import {
  buildApiUrl,
  clearOnboardingToken,
  clearUrlHash,
  getHomeRouteForRole,
  getOnboardingToken,
  parseHashParams,
  saveOnboardingToken,
} from '../lib/auth.js';

export default function CompleteProfilePage() {
  const navigate = useNavigate();
  const { loginWithSession } = useAuth();
  const [token, setToken] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const params = parseHashParams();
    const hashToken = params.get('onboarding_token');
    const hashName = params.get('full_name');

    if (hashToken) {
      saveOnboardingToken(hashToken);
      setToken(hashToken);
      if (hashName) setFullName(hashName);
      clearUrlHash();
      return;
    }

    const stored = getOnboardingToken();
    if (stored) {
      setToken(stored);
    } else {
      setError('Onboarding session expired or missing. Please sign in with Google again.');
    }
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!token) return;

    setError('');
    setSubmitting(true);

    try {
      const response = await fetch(
        buildApiUrl('/api/v1/auth/oauth/complete-profile'),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            phone,
            full_name: fullName.trim() || undefined,
          }),
        }
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Could not save your phone number.');
        return;
      }

      clearOnboardingToken();
      loginWithSession(data.access_token, data.user);
      navigate(getHomeRouteForRole(data.user.role), { replace: true });
    } catch {
      setError('Unable to reach the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page-hero">
      <span className="eyebrow">Google OAuth · Final Step</span>
      <h1 className="big-headline">Complete Profile</h1>
      <p className="subtitle">
        Add your phone number to finish setting up your DIY Mattress account.
      </p>

      <div className="auth-card">
        {token ? (
          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="field">
              <span>Full Name</span>
              <input
                type="text"
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
              />
            </label>

            <label className="field">
              <span>Phone Number</span>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </label>

            {error && <p className="form-error">{error}</p>}

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Finish Account Setup'}
            </button>
          </form>
        ) : (
          <>
            <p className="form-error">{error}</p>
            <Link to="/auth" className="btn btn-primary">
              Back to Login
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
