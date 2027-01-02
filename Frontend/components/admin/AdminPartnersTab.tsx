"use client";

import { useCallback, useEffect, useState } from "react";
import { ImagePlus, KeyRound, Pencil, Plus, Power, X } from "lucide-react";
import { adminApi } from "@/lib/services";
import { useApp, useAuth } from "@/components/providers";
import { formatDate, formatMoney, humanizeStatus, isValidEmail, isValidPhone } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import type { DeliveryPartnerDetail, PaginatedResponse, UserResponse } from "@/lib/types";

export default function AdminPartnersTab() {
  const { accessToken, logout } = useAuth();
  const { notify } = useApp();

  const [data, setData] = useState<PaginatedResponse<UserResponse>>({
    items: [],
    page: 1,
    per_page: 12,
    total: 0,
    total_pages: 0,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserResponse | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [detail, setDetail] = useState<DeliveryPartnerDetail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminApi.listPartners(
        { page, per_page: 12, search: search.trim() || undefined },
        { token: accessToken, onUnauthorized: logout },
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load delivery partners.");
    } finally {
      setLoading(false);
    }
  }, [page, search, accessToken, logout]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setFullName("");
    setEmail("");
    setPhone("");
    setPassword("");
    setFormError("");
    setModalOpen(true);
  }

  function openEdit(p: UserResponse) {
    setEditing(p);
    setFullName(p.full_name);
    setEmail(p.email);
    setPhone(p.phone || "");
    setPassword("");
    setFormError("");
    setModalOpen(true);
  }

  async function openDetail(id: string) {
    setDetailError("");
    setNewPwd("");
    try {
      const res = await adminApi.getPartner(id, { token: accessToken, onUnauthorized: logout });
      setDetail(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not load partner details.", "error");
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (fullName.trim().length < 2) {
      setFormError("Full name must be at least 2 characters.");
      return;
    }
    if (!isValidEmail(email)) {
      setFormError("Enter a valid email address.");
      return;
    }
    if (!isValidPhone(phone)) {
      setFormError("Enter a valid phone number.");
      return;
    }
    if (!editing && password.length < 8) {
      setFormError("Password must be at least 8 characters.");
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await adminApi.updatePartner(
          editing.id,
          { full_name: fullName.trim(), email: email.trim(), phone: phone.trim() },
          { token: accessToken, onUnauthorized: logout },
        );
        notify("Partner updated.", "success");
      } else {
        await adminApi.createPartner(
          { full_name: fullName.trim(), email: email.trim(), phone: phone.trim(), password },
          { token: accessToken, onUnauthorized: logout },
        );
        notify("Delivery partner created.", "success");
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save partner.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="diy-page-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="eyebrow">LOGISTICS</div>
          <h1 style={{ fontSize: 30 }}>Delivery partners ({data.total})</h1>
        </div>
        <button type="button" className="diy-btn diy-btn-primary diy-btn-sm" onClick={openCreate}>
          <Plus size={15} /> Add partner
        </button>
      </div>

      <div className="diy-toolbar">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search partners…"
        />
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="diy-skeleton" style={{ height: 220 }} />
      ) : (
        <div className="diy-table-wrap">
          <table className="diy-table">
            <thead>
              <tr>
                <th>Partner</th>
                <th>Phone</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((p) => {
                const avatar = resolveMediaUrl(p.avatar_url);
                return (
                  <tr key={p.id}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {avatar ? (
                          <img src={avatar} alt="" style={{ width: 38, height: 38, borderRadius: 999, objectFit: "cover" }} />
                        ) : (
                          <div className="diy-avatar" style={{ width: 38, height: 38, fontSize: 14 }}>
                            {p.full_name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <strong>{p.full_name}</strong>
                          <div style={{ fontSize: 12, color: "var(--muted)" }}>{p.email}</div>
                        </div>
                      </div>
                    </td>
                    <td>{p.phone || "—"}</td>
                    <td>
                      <span className={`diy-badge ${p.is_active ? "diy-badge-ok" : "diy-badge-err"}`}>
                        {p.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <div className="diy-btn-row">
                        <button type="button" className="diy-btn diy-btn-sm" onClick={() => void openDetail(p.id)}>
                          Manage
                        </button>
                        <button type="button" className="diy-btn diy-btn-sm" onClick={() => openEdit(p)}>
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="diy-btn diy-btn-sm"
                          onClick={async () => {
                            try {
                              await adminApi.updatePartnerStatus(p.id, !p.is_active, {
                                token: accessToken,
                                onUnauthorized: logout,
                              });
                              notify(p.is_active ? "Partner deactivated." : "Partner activated.", "info");
                              await load();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : "Status update failed.", "error");
                            }
                          }}
                        >
                          <Power size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="diy-modal-backdrop" role="dialog" aria-modal="true">
          <div className="diy-modal">
            <div className="diy-modal-head">
              <h2>{editing ? `Edit ${editing.full_name}` : "New delivery partner"}</h2>
              <button type="button" className="diy-btn diy-btn-sm" disabled={saving} onClick={() => setModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            {formError && (
              <div className="diy-alert diy-alert-error" role="alert">
                <span>{formError}</span>
              </div>
            )}
            <form onSubmit={handleSave} noValidate>
              <div className="diy-form-grid">
                <div className="diy-field">
                  <label>Full name</label>
                  <input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                </div>
                <div className="diy-field">
                  <label>Email</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <div className="diy-field">
                  <label>Phone</label>
                  <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
                </div>
                {!editing && (
                  <div className="diy-field">
                    <label>Initial password</label>
                    <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  </div>
                )}
              </div>
              <div className="diy-btn-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="diy-btn" disabled={saving} onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="diy-btn diy-btn-primary" disabled={saving}>
                  {saving ? "Saving…" : "Save partner"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {detail && (
        <div className="diy-modal-backdrop" role="dialog" aria-modal="true">
          <div className="diy-modal">
            <div className="diy-modal-head">
              <h2>{detail.full_name}</h2>
              <button type="button" className="diy-btn diy-btn-sm" disabled={busy} onClick={() => setDetail(null)}>
                <X size={15} />
              </button>
            </div>
            {detailError && (
              <div className="diy-alert diy-alert-error" role="alert">
                <span>{detailError}</span>
              </div>
            )}

            <div className="diy-btn-row" style={{ marginBottom: 16 }}>
              <label className="diy-btn diy-btn-sm" style={{ cursor: busy ? "not-allowed" : "pointer" }}>
                <ImagePlus size={14} /> Upload avatar
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  disabled={busy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setBusy(true);
                    try {
                      await adminApi.uploadPartnerAvatar(detail.id, file, {
                        token: accessToken,
                        onUnauthorized: logout,
                      });
                      notify("Avatar updated.", "success");
                      await openDetail(detail.id);
                      await load();
                    } catch (err) {
                      setDetailError(err instanceof Error ? err.message : "Upload failed.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </label>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setDetailError("");
                if (newPwd.length < 8) {
                  setDetailError("New password must be at least 8 characters.");
                  return;
                }
                setBusy(true);
                try {
                  await adminApi.resetPartnerPassword(detail.id, newPwd, {
                    token: accessToken,
                    onUnauthorized: logout,
                  });
                  setNewPwd("");
                  notify("Password reset.", "success");
                } catch (err) {
                  setDetailError(err instanceof Error ? err.message : "Password reset failed.");
                } finally {
                  setBusy(false);
                }
              }}
              style={{ display: "flex", gap: 8, marginBottom: 20 }}
            >
              <input
                type="password"
                placeholder="Reset password (min 8 chars)"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: "1px solid var(--line)",
                  background: "var(--paper)",
                  color: "var(--ink)",
                }}
              />
              <button type="submit" className="diy-btn diy-btn-sm" disabled={busy}>
                <KeyRound size={13} /> Reset password
              </button>
            </form>

            <h3 style={{ margin: "0 0 10px", fontFamily: "var(--serif)" }}>
              Active assigned orders ({detail.assigned_orders.length})
            </h3>
            {detail.assigned_orders.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No active assignments.</p>
            ) : (
              <div className="diy-table-wrap">
                <table className="diy-table" style={{ minWidth: 480 }}>
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Date</th>
                      <th>Total</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.assigned_orders.map((o) => (
                      <tr key={o.id}>
                        <td>{o.order_number}</td>
                        <td>{o.customer_name}</td>
                        <td>{formatDate(o.created_at)}</td>
                        <td>{formatMoney(o.total_minor, o.currency)}</td>
                        <td>
                          <span className="diy-badge">{humanizeStatus(o.delivery_status)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
