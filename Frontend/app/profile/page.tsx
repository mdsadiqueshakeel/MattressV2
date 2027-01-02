"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Lock, Save } from "lucide-react";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useApp, useAuth } from "@/components/providers";
import { authApi } from "@/lib/services";
import { isValidPhone } from "@/lib/format";
import { isValidAvatarUrl, resolveMediaUrl } from "@/lib/media";

function ProfileInner() {
  const { user, role, accessToken, logout, refreshUser } = useAuth();
  const { notify } = useApp();

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");

  // 2-step password change (user role only)
  const [currentPwd, setCurrentPwd] = useState("");
  const [verified, setVerified] = useState(false);
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState("");
  const [pwdDone, setPwdDone] = useState("");

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name || "");
    setPhone(user.phone || "");
    setAvatarUrl(user.avatar_url || "");
  }, [user]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError("");
    if (fullName.trim().length < 2) {
      setProfileError("Full name must be at least 2 characters.");
      return;
    }
    if (phone.trim() && !isValidPhone(phone)) {
      setProfileError("Please enter a valid phone number.");
      return;
    }
    if (!isValidAvatarUrl(avatarUrl)) {
      setProfileError("Avatar URL must start with https:// or /media/.");
      return;
    }

    setProfileSaving(true);
    try {
      await authApi.updateProfile(
        {
          full_name: fullName.trim(),
          phone: phone.trim() || undefined,
          avatar_url: avatarUrl.trim(),
        },
        { token: accessToken, onUnauthorized: logout },
      );
      await refreshUser();
      notify("Profile updated.", "success");
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleVerifyPassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdError("");
    setPwdDone("");
    if (!currentPwd) {
      setPwdError("Enter your current password.");
      return;
    }
    setPwdBusy(true);
    try {
      await authApi.verifyPassword(currentPwd, { token: accessToken, onUnauthorized: logout });
      setVerified(true);
      notify("Current password verified.", "success");
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : "Incorrect current password.");
    } finally {
      setPwdBusy(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdError("");
    setPwdDone("");
    if (newPwd.length < 8) {
      setPwdError("New password must be at least 8 characters.");
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError("Passwords do not match.");
      return;
    }
    setPwdBusy(true);
    try {
      const res = await authApi.changePassword(
        {
          current_password: user?.has_password ? currentPwd : undefined,
          new_password: newPwd,
        },
        { token: accessToken, onUnauthorized: logout },
      );
      setPwdDone(res.message || "Password updated.");
      setCurrentPwd("");
      setNewPwd("");
      setConfirmPwd("");
      setVerified(false);
      await refreshUser();
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setPwdBusy(false);
    }
  }

  const avatarSrc = resolveMediaUrl(user?.avatar_url);

  return (
    <section className="diy-page-narrow">
      <div className="diy-page-head">
        <div>
          <div className="eyebrow">ACCOUNT SETTINGS</div>
          <h1>Your profile</h1>
          <p>Keep your contact details up to date for seamless delivery.</p>
        </div>
        <Link href="/account" className="diy-btn">
          Back to account
        </Link>
      </div>

      <div className="diy-card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 20 }}>
          {avatarSrc ? (
            <img src={avatarSrc} alt={user?.full_name || "Avatar"} className="diy-avatar" />
          ) : (
            <div className="diy-avatar" aria-hidden="true">
              {(user?.full_name || "U").slice(0, 1).toUpperCase()}
            </div>
          )}
          <div>
            <div style={{ fontWeight: 700, fontSize: 18 }}>{user?.full_name}</div>
            <div style={{ color: "var(--muted)", fontSize: 13.5 }}>
              {user?.email} · {user?.auth_provider} account
            </div>
          </div>
        </div>

        {profileError && (
          <div className="diy-alert diy-alert-error" role="alert">
            <span>{profileError}</span>
          </div>
        )}

        <form onSubmit={handleSaveProfile} noValidate>
          <div className="diy-form-grid">
            <div className="diy-field">
              <label htmlFor="pf-name">Full name</label>
              <input id="pf-name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div className="diy-field">
              <label htmlFor="pf-phone">Phone number</label>
              <input id="pf-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div className="diy-field">
            <label htmlFor="pf-avatar">Avatar URL (optional)</label>
            <input
              id="pf-avatar"
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://... or /media/..."
            />
            <small>Only https:// URLs or /media/ paths are permitted.</small>
          </div>
          <button type="submit" className="diy-btn diy-btn-primary" disabled={profileSaving}>
            <Save size={15} /> {profileSaving ? "Saving…" : "Save changes"}
          </button>
        </form>
      </div>

      <div className="diy-card">
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <Lock size={18} />
          <h2 style={{ margin: 0, fontFamily: "var(--serif)", fontSize: 22 }}>Password &amp; security</h2>
        </div>

        {role !== "user" ? (
          <p style={{ color: "var(--muted)", marginBottom: 0 }}>
            Password changes for <strong>{role}</strong> accounts are managed by your administrator.
          </p>
        ) : (
          <>
            {pwdError && (
              <div className="diy-alert diy-alert-error" role="alert">
                <span>{pwdError}</span>
              </div>
            )}
            {pwdDone && (
              <div className="diy-alert diy-alert-success" role="status">
                <span>{pwdDone}</span>
              </div>
            )}

            {user?.has_password && !verified ? (
              <form onSubmit={handleVerifyPassword} noValidate>
                <p style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 0 }}>
                  Step 1 of 2: Verify your current password to unlock changing it.
                </p>
                <div className="diy-field">
                  <label htmlFor="pf-cur">Current password</label>
                  <div className="diy-pwd-wrap">
                    <input
                      id="pf-cur"
                      type={showPwd ? "text" : "password"}
                      autoComplete="current-password"
                      value={currentPwd}
                      onChange={(e) => setCurrentPwd(e.target.value)}
                    />
                    <button
                      type="button"
                      className="diy-pwd-toggle"
                      aria-label={showPwd ? "Hide password" : "Show password"}
                      onClick={() => setShowPwd((v) => !v)}
                    >
                      {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <button type="submit" className="diy-btn diy-btn-primary" disabled={pwdBusy}>
                  {pwdBusy ? "Verifying…" : "Verify current password"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleChangePassword} noValidate>
                <p style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 0 }}>
                  {user?.has_password
                    ? "Step 2 of 2: Choose your new password."
                    : "You signed in with Google. You can optionally set a local password below."}
                </p>
                <div className="diy-form-grid">
                  <div className="diy-field">
                    <label htmlFor="pf-new">New password</label>
                    <input
                      id="pf-new"
                      type={showPwd ? "text" : "password"}
                      autoComplete="new-password"
                      value={newPwd}
                      onChange={(e) => setNewPwd(e.target.value)}
                      placeholder="Minimum 8 characters"
                    />
                  </div>
                  <div className="diy-field">
                    <label htmlFor="pf-confirm">Confirm new password</label>
                    <input
                      id="pf-confirm"
                      type={showPwd ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmPwd}
                      onChange={(e) => setConfirmPwd(e.target.value)}
                    />
                  </div>
                </div>
                <div className="diy-btn-row">
                  <button type="submit" className="diy-btn diy-btn-primary" disabled={pwdBusy}>
                    {pwdBusy ? "Updating…" : "Save new password"}
                  </button>
                  {user?.has_password && (
                    <button
                      type="button"
                      className="diy-btn"
                      onClick={() => {
                        setVerified(false);
                        setCurrentPwd("");
                        setNewPwd("");
                        setConfirmPwd("");
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export default function ProfilePage() {
  return (
    <ProtectedRoute>
      <ProfileInner />
    </ProtectedRoute>
  );
}
