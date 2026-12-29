import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Layers } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { buildApiUrl, getHomeRouteForRole } from '../lib/auth.js';
import '../styles/auth.css';

function isSafeInternalPath(path) {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//');
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export default function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isLoading, role, loginWithSession } = useAuth();
  const { itemCount, isGuestCart } = useCart();

  const [mode, setMode] = useState(() =>
    location.pathname === '/signup' ? 'signup' : 'login'
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (location.pathname === '/signup') setMode('signup');
    else if (location.pathname === '/login') setMode('login');
  }, [location.pathname]);

  const nextParam = searchParams.get('next');
  const safeNext = isSafeInternalPath(nextParam) ? nextParam : null;

  if (!isLoading && isAuthenticated) {
    return <Navigate to={safeNext || getHomeRouteForRole(role)} replace />;
  }

  function redirectAfterLogin(nextRole) {
    const requestedPath = safeNext || location.state?.from?.pathname;
    if (requestedPath && requestedPath !== '/auth' && requestedPath !== '/login') {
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

  async function handleSubmit(event, targetMode) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const endpoint =
        targetMode === 'signup' ? '/api/v1/auth/signup' : '/api/v1/auth/login';
      const body =
        targetMode === 'signup'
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

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
  }

  const isSignup = mode === 'signup';

  return (
    <section
      className="auth-split"
      data-mode={mode}
      aria-label="Account sign in and registration"
    >
      {/* Sliding Visual Marketing Panel (Left on Login, glides Right on Signup) */}
      <div className="auth-visual-slider">
        <img
          src="/images/exploded-mattress.jpg"
          alt="Exploded custom mattress showing organic cotton cover, natural wool, responsive foam, and pocketed coils"
          className="auth-visual-img"
        />
        <div className="auth-visual-scrim" aria-hidden="true" />

        <div className="auth-visual-top">
          <span className="auth-visual-badge">
            <Layers size={13} strokeWidth={1.8} aria-hidden="true" />
            3D Custom Mattress Studio
          </span>
        </div>

        <div className="auth-visual-bottom">
          <div key={mode} className="auth-visual-copy-fade">
            <h2 className="auth-visual-title">
              {isSignup ? (
                <>
                  Every layer,
                  <br />
                  your <em>choice.</em>
                </>
              ) : (
                <>
                  Build a mattress
                  <br />
                  made for <em>you.</em>
                </>
              )}
            </h2>
            <p className="auth-visual-sub">
              {isSignup
                ? 'Already part of DIY Mattress? Slide back to sign in and pick up right where you left off with your saved 3D builds.'
                : 'Save your custom foam layers, sync your shopping bag across devices, and track every order from our workshop to your door.'}
            </p>
          </div>

          <div className="auth-visual-perks">
            <span className="auth-perk-pill">Custom dimensions</span>
            <span className="auth-perk-pill">Organic cotton &amp; foam</span>
            <span className="auth-perk-pill">Saved 3D builds</span>
          </div>

          <div className="auth-visual-actions">
            <button
              type="button"
              className="auth-visual-cta"
              onClick={() => switchMode(isSignup ? 'login' : 'signup')}
            >
              <span>{isSignup ? 'Sign in instead' : 'Create account'}</span>
              <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <Link to="/customizer" className="auth-visual-ghost">
              Preview 3D Studio
            </Link>
          </div>
        </div>
      </div>

      {/* Dual Form Slots (Signup on Left, Login on Right) */}
      <div className="auth-slots">
        {/* LEFT SLOT — Create Account */}
        <div
          className="auth-slot auth-slot-signup"
          aria-hidden={!isSignup}
        >
          <div className="auth-form-head">
            <span className="ed-eyebrow">Join DIY Mattress</span>
            <h1 className="auth-form-title">
              Create your <em>account</em>
            </h1>
            <p className="auth-form-sub">
              Save custom 3D builds, checkout faster, and track every delivery.
            </p>
          </div>

          {isGuestCart && itemCount > 0 && isSignup && (
            <div className="cart-guest-note">
              You have <strong>{itemCount}</strong>{' '}
              {itemCount === 1 ? 'item' : 'items'} in your bag — they will merge
              automatically after you sign up.
            </div>
          )}

          <div className="auth-mode-switch" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              tabIndex={isSignup ? 0 : -1}
              aria-selected={false}
              className="auth-mode-btn"
              onClick={() => switchMode('login')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              tabIndex={isSignup ? 0 : -1}
              aria-selected={true}
              className="auth-mode-btn active"
              onClick={() => switchMode('signup')}
            >
              Create account
            </button>
          </div>

          <button
            type="button"
            tabIndex={isSignup ? 0 : -1}
            className="auth-google-btn"
            onClick={handleGoogleSignIn}
          >
            <GoogleIcon />
            <span>Continue with Google</span>
          </button>

          <div className="divider">
            <span>or with email</span>
          </div>

          <form className="auth-form" onSubmit={(e) => handleSubmit(e, 'signup')}>
            <div className="auth-two-col">
              <label className="field">
                <span>Full Name</span>
                <input
                  type="text"
                  autoComplete="name"
                  tabIndex={isSignup ? 0 : -1}
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                />
              </label>
              <label className="field">
                <span>Phone Number</span>
                <input
                  type="tel"
                  autoComplete="tel"
                  tabIndex={isSignup ? 0 : -1}
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </label>
            </div>

            <label className="field">
              <span>Email Address</span>
              <input
                type="email"
                autoComplete="email"
                tabIndex={isSignup ? 0 : -1}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>

            <label className="field">
              <span>Password</span>
              <div className="password-input-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  tabIndex={isSignup ? 0 : -1}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                />
                <button
                  type="button"
                  tabIndex={isSignup ? 0 : -1}
                  className="pw-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{ display: 'inline-flex', alignItems: 'center' }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>

            {error && isSignup && <p className="form-error">{error}</p>}

            <button
              type="submit"
              tabIndex={isSignup ? 0 : -1}
              className="btn btn-primary"
              disabled={submitting}
              style={{ padding: '13px 22px' }}
            >
              {submitting && isSignup ? 'Creating account...' : 'Create account'}
            </button>
          </form>

          <p className="auth-switch-hint">
            Already have an account?{' '}
            <button
              type="button"
              tabIndex={isSignup ? 0 : -1}
              onClick={() => switchMode('login')}
            >
              Sign in
            </button>
          </p>
        </div>

        {/* RIGHT SLOT — Sign In */}
        <div
          className="auth-slot auth-slot-login"
          aria-hidden={isSignup}
        >
          <div className="auth-form-head">
            <span className="ed-eyebrow">Account Access</span>
            <h1 className="auth-form-title">
              Welcome <em>back</em>
            </h1>
            <p className="auth-form-sub">
              Sign in with your email and password or continue with Google.
            </p>
          </div>

          {isGuestCart && itemCount > 0 && !isSignup && (
            <div className="cart-guest-note">
              You have <strong>{itemCount}</strong>{' '}
              {itemCount === 1 ? 'item' : 'items'} in your bag — they will merge
              automatically after you sign in.
            </div>
          )}

          <div className="auth-mode-switch" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              tabIndex={!isSignup ? 0 : -1}
              aria-selected={true}
              className="auth-mode-btn active"
              onClick={() => switchMode('login')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              tabIndex={!isSignup ? 0 : -1}
              aria-selected={false}
              className="auth-mode-btn"
              onClick={() => switchMode('signup')}
            >
              Create account
            </button>
          </div>

          <button
            type="button"
            tabIndex={!isSignup ? 0 : -1}
            className="auth-google-btn"
            onClick={handleGoogleSignIn}
          >
            <GoogleIcon />
            <span>Continue with Google</span>
          </button>

          <div className="divider">
            <span>or with email</span>
          </div>

          <form className="auth-form" onSubmit={(e) => handleSubmit(e, 'login')}>
            <label className="field">
              <span>Email Address</span>
              <input
                type="email"
                autoComplete="email"
                tabIndex={!isSignup ? 0 : -1}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>

            <label className="field">
              <span>Password</span>
              <div className="password-input-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  tabIndex={!isSignup ? 0 : -1}
                  required
                  minLength={1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                />
                <button
                  type="button"
                  tabIndex={!isSignup ? 0 : -1}
                  className="pw-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{ display: 'inline-flex', alignItems: 'center' }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>

            <div className="auth-helper-row">
              <Link
                to="/auth/forgot-password"
                tabIndex={!isSignup ? 0 : -1}
                className="text-link"
                style={{ fontSize: '0.84rem' }}
              >
                Forgot password?
              </Link>
            </div>

            {error && !isSignup && <p className="form-error">{error}</p>}

            <button
              type="submit"
              tabIndex={!isSignup ? 0 : -1}
              className="btn btn-primary"
              disabled={submitting}
              style={{ padding: '13px 22px' }}
            >
              {submitting && !isSignup ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p className="auth-switch-hint">
            New to DIY Mattress?{' '}
            <button
              type="button"
              tabIndex={!isSignup ? 0 : -1}
              onClick={() => switchMode('signup')}
            >
              Create an account
            </button>
          </p>

          <p className="auth-footnote">
            Your role (customer, admin, or delivery partner) is resolved securely
            after sign-in.
          </p>
        </div>
      </div>
    </section>
  );
}
