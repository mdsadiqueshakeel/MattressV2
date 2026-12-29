import { useState } from 'react';
import { Link } from 'react-router-dom';
import { buildApiUrl } from '../lib/auth.js';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      const response = await fetch(
        buildApiUrl('/api/v1/auth/forgot-password'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        }
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          data.error || 'Could not process your request. Please try again.'
        );
        return;
      }

      setSuccess(
        data.message ||
          'If an account exists for that email, a password reset link has been sent.'
      );
    } catch {
      setError('Unable to reach the server. Please check that the backend is running.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page-hero">
      <span className="eyebrow">Account Recovery · User Accounts Only</span>
      <h1 className="big-headline">Forgot Password</h1>
      <p className="subtitle">
        Enter your account email to receive a single-use password reset link
        (valid for 5 minutes). Self-service reset is disabled for Admin and
        Delivery Partner accounts.
      </p>

      <div className="auth-card">
        <form className="auth-form" onSubmit={handleSubmit}>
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

          {error && <p className="form-error">{error}</p>}
          {success && <p className="form-success">{success}</p>}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Sending...' : 'Send Reset Link'}
          </button>
        </form>

        <div className="auth-helper-row">
          <Link to="/auth" className="text-link">
            ← Back to Sign Up / Login
          </Link>
        </div>
      </div>
    </section>
  );
}
