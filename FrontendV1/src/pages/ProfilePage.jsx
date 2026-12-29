import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { ROLES, authFetch, getRoleLabel } from '../lib/auth.js';

export default function ProfilePage() {
  const { user, role, accessToken, loginWithSession, refreshUser, logout } =
    useAuth();

  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url ?? '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [oldPasswordVerified, setOldPasswordVerified] = useState(false);
  const [verifyingOld, setVerifyingOld] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  const canChangePassword = role === ROLES.USER;
  // Safe default: treat missing/undefined `has_password` as true so Step 1 is never bypassed.
  const hasPassword =
    user?.has_password === undefined
      ? user?.auth_provider !== 'google'
      : Boolean(user.has_password);

  useEffect(() => {
    setFullName(user?.full_name ?? '');
    setPhone(user?.phone ?? '');
    setAvatarUrl(user?.avatar_url ?? '');
  }, [user?.full_name, user?.phone, user?.avatar_url]);

  async function handleProfileSubmit(event) {
    event.preventDefault();
    setProfileError('');
    setProfileSuccess('');
    setProfileSaving(true);

    try {
      const res = await authFetch(
        '/api/v1/auth/profile',
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            full_name: fullName,
            phone,
            avatar_url: avatarUrl,
          }),
        },
        accessToken
      );

      if (res.status === 401) {
        logout();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProfileError(
          res.status === 404
            ? 'Profile API route not found — please restart the backend server.'
            : data.error || 'Could not update your profile.'
        );
        return;
      }

      loginWithSession(accessToken, data);
      setProfileSuccess('Profile updated successfully.');
    } catch {
      setProfileError('Unable to reach the server. Please try again.');
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleVerifyOldPassword(event) {
    event.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }

    setVerifyingOld(true);
    try {
      const res = await authFetch(
        '/api/v1/auth/verify-password',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ current_password: currentPassword }),
        },
        accessToken
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOldPasswordVerified(false);
        setPasswordError(
          res.status === 404
            ? 'Verify password route not found — please restart the backend server.'
            : data.error || 'Current password is incorrect.'
        );
        return;
      }

      setOldPasswordVerified(true);
    } catch {
      setPasswordError('Unable to reach the server. Please try again.');
    } finally {
      setVerifyingOld(false);
    }
  }

  function handleResetStep() {
    setOldPasswordVerified(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setPasswordError('');
    setPasswordSuccess('');
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (hasPassword && !oldPasswordVerified) {
      setPasswordError('Please verify your current password first.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (hasPassword && newPassword === currentPassword) {
      setPasswordError(
        'New password must be different from your current password.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setPasswordSaving(true);
    try {
      const body = hasPassword
        ? { current_password: currentPassword, new_password: newPassword }
        : { new_password: newPassword };

      const res = await authFetch(
        '/api/v1/auth/change-password',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        accessToken
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPasswordError(
          res.status === 404
            ? 'Change password route not found — please restart the backend server.'
            : data.error || 'Could not update your password.'
        );
        return;
      }

      setOldPasswordVerified(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setPasswordSuccess(data.message || 'Password updated successfully.');
      await refreshUser(accessToken);
    } catch {
      setPasswordError('Unable to reach the server. Please try again.');
    } finally {
      setPasswordSaving(false);
    }
  }

  const initials = (user?.full_name || user?.email || 'U')
    .trim()
    .slice(0, 2)
    .toUpperCase();

  const showNewPasswordForm = !hasPassword || oldPasswordVerified;

  return (
    <section className="page-hero">
      <span className="eyebrow">Account Settings · {getRoleLabel(role)}</span>
      <h1 className="big-headline">
        Your <em>profile</em>
      </h1>

      <div className="profile-header">
        {user?.avatar_url ? (
          <img
            src={user.avatar_url}
            alt={user.full_name || 'User avatar'}
            className="avatar-img"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="avatar-circle" aria-hidden="true">
            {initials}
          </div>
        )}
        <div className="profile-meta">
          <div className="profile-meta-top">
            <strong>{user?.full_name || 'Account'}</strong>
            <span className={`role-badge role-${role}`}>
              {getRoleLabel(role)}
            </span>
          </div>
          <span className="profile-email">{user?.email}</span>
          <span className="profile-sub">
            Sign-in method:{' '}
            {user?.auth_provider === 'google' ? 'Google OAuth' : 'Email & Password'}
          </span>
        </div>
      </div>

      <div className="profile-grid">
        <div className="auth-card profile-card">
          <h2 className="card-heading">Update Profile</h2>
          <p className="card-sub">
            Only you can update your personal details. Email and role are
            managed securely by the backend.
          </p>

          <form className="auth-form" onSubmit={handleProfileSubmit}>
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

            <label className="field">
              <span>Avatar URL (optional)</span>
              <input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://example.com/photo.jpg"
              />
            </label>

            {profileError && <p className="form-error">{profileError}</p>}
            {profileSuccess && <p className="form-success">{profileSuccess}</p>}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={profileSaving}
            >
              {profileSaving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        </div>

        <div className="auth-card profile-card">
          <h2 className="card-heading">
            {!canChangePassword
              ? 'Password Security'
              : hasPassword
              ? 'Change Password'
              : 'Set Local Password'}
          </h2>

          {!canChangePassword ? (
            <>
              <p className="card-sub">
                Self-service password changes are disabled for{' '}
                <strong>{getRoleLabel(role)}</strong> accounts.
              </p>
              <div className="note-box">
                <strong>Restricted by RBAC:</strong> Admin and Delivery Partner
                accounts cannot change or reset passwords from the portal.
                Please contact the system administrator if your credentials need
                to be updated.
              </div>
            </>
          ) : (
            <>
              {hasPassword && (
            <div className="step-indicator" aria-label="Change password steps">
              <span
                className={
                  !oldPasswordVerified ? 'step-pill active' : 'step-pill done'
                }
              >
                1. Verify old password
              </span>
              <span
                className={
                  oldPasswordVerified ? 'step-pill active' : 'step-pill'
                }
              >
                2. New password
              </span>
            </div>
          )}

          <p className="card-sub">
            {!hasPassword
              ? 'Your account uses Google Sign-In. Set a local password to also sign in with email and password.'
              : oldPasswordVerified
              ? 'Current password verified. Choose a new password (at least 8 characters).'
              : 'Enter your current password to unlock the new password form.'}
          </p>

          {!showNewPasswordForm ? (
            <form className="auth-form" onSubmit={handleVerifyOldPassword}>
              <label className="field">
                <span>Current Password</span>
                <div className="password-input-wrap">
                  <input
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter your current password"
                  />
                  <button
                    type="button"
                    className="pw-toggle"
                    onClick={() => setShowCurrent((v) => !v)}
                  >
                    {showCurrent ? 'Hide' : 'Show'}
                  </button>
                </div>
              </label>

              {passwordError && <p className="form-error">{passwordError}</p>}
              {passwordSuccess && <p className="form-success">{passwordSuccess}</p>}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={verifyingOld}
              >
                {verifyingOld ? 'Verifying...' : 'Verify Current Password'}
              </button>
            </form>
          ) : (
            <form className="auth-form" onSubmit={handlePasswordSubmit}>
              {hasPassword && (
                <div className="verified-row">
                  <span className="form-success verified-chip">
                    Current password verified
                  </span>
                  <button
                    type="button"
                    className="text-link link-btn"
                    onClick={handleResetStep}
                  >
                    Change
                  </button>
                </div>
              )}

              <label className="field">
                <span>New Password</span>
                <div className="password-input-wrap">
                  <input
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                  />
                  <button
                    type="button"
                    className="pw-toggle"
                    onClick={() => setShowNew((v) => !v)}
                  >
                    {showNew ? 'Hide' : 'Show'}
                  </button>
                </div>
              </label>

              <label className="field">
                <span>Confirm New Password</span>
                <input
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                />
              </label>

              {passwordError && <p className="form-error">{passwordError}</p>}
              {passwordSuccess && <p className="form-success">{passwordSuccess}</p>}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={passwordSaving}
              >
                {passwordSaving
                  ? 'Updating...'
                  : hasPassword
                  ? 'Update Password'
                  : 'Set Password'}
              </button>
            </form>
          )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
