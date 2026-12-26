import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { buildApiUrl, getHomeRouteForRole } from '../lib/auth.js';

function isSafeInternalPath(path) {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//');
}

export default function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isLoading, role, loginWithSession } = useAuth();
  const { itemCount, isGuestCart } = useCart();
  const [mode, setMode] = useState('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const nextParam = searchParams.get('next');
  const safeNext = isSafeInternalPath(nextParam) ? nextParam : null;

  if (!isLoading && isAuthenticated) {
    return <Navigate to={safeNext || getHomeRouteForRole(role)} replace />;
  }

  function redirectAfterLogin(nextRole) {
    const requestedPath = safeNext || location.state?.from?.pathname;
    if (requestedPath && requestedPath !== '/auth' && requestedPath !== '/login') {
      // Only send users to requested admin/delivery paths if their role permits it.
      if (requestedPath.startsWith('/admin') && nextRole !== 'admin') {
        navigate(getHomeRouteForRole(nextRole), { replace: true });
        return;
      }
      if (
        requestedPath.startsWith('/delivery') &&
        nextRole !== 'delivery' &&
        nextRole !== 'admin'
      ) {
        navigate(getHomeRouteForRole(nextRole), { replace: true });
        return;
      }
      navigate(requestedPath, { replace: true });
      return;
    }
    navigate(getHomeRouteForRole(nextRole), { replace: true });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const endpoint =
        mode === 'signup' ? '/api/v1/auth/signup' : '/api/v1/auth/login';
      const body =
        mode === 'signup'
          ? { full_name: fullName, email, phone, password }
          : { email, password };

      const response = await fetch(buildApiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Authentication failed. Please try again.');
        return;
      }

      loginWithSession(data.access_token, data.user);
      redirectAfterLogin(data.user.role);
    } catch {
      setError('Unable to reach the server. Please check that the backend is running.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleGoogleSignIn() {
    window.location.href = buildApiUrl('/api/v1/auth/oauth/google');
  }

  return (
    <section className="page-hero">
      <span className="eyebrow">Account</span>
      <h1 className="big-headline">
        {mode === 'signup' ? (
          <>Create <em>account</em></>
        ) : (
          <>Welcome <em>back</em></>
        )}
      </h1>
      <p className="subtitle">
        Sign in with your email and password or continue with Google. Your
        access level is resolved automatically from your account.
      </p>

      <div className="auth-card">
        {isGuestCart && itemCount > 0 && (
          <div className="cart-guest-note" style={{ marginBottom: 12 }}>
            You have <strong>{itemCount}</strong>{' '}
            {itemCount === 1 ? 'item' : 'items'} in your cart — they will be
            merged automatically after you sign in.
          </div>
        )}
        <div className="role-pills" role="tablist" aria-label="Auth mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'role-pill selected' : 'role-pill'}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Login
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={mode === 'signup' ? 'role-pill selected' : 'role-pill'}
            onClick={() => {
              setMode('signup');
              setError('');
            }}
          >
            Sign Up
          </button>
        </div>

        <button
          type="button"
          className="btn btn-google"
          onClick={handleGoogleSignIn}
        >
          Continue with Google
        </button>

        <div className="divider">
          <span>or with email</span>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <>
              <label className="field">
                <span>Full Name</span>
                <input
                  type="text"
                  required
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
            </>
          )}

          <label className="field">
            <span>Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              required
              minLength={mode === 'signup' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
            />
          </label>

          {mode === 'login' && (
            <div className="auth-helper-row">
              <Link to="/auth/forgot-password" className="text-link">
                Forgot password? (Users only)
              </Link>
            </div>
          )}

          {error && <p className="form-error">{error}</p>}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting
              ? 'Please wait...'
              : mode === 'signup'
              ? 'Create Account'
              : 'Login'}
          </button>
        </form>
      </div>
    </section>
  );
}
