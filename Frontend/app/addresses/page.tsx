"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, MapPin, Pencil, Trash2 } from "lucide-react";
import ProtectedRoute from "@/components/ProtectedRoute";
import AddressPicker from "@/components/AddressPicker";
import { useApp, useAuth } from "@/components/providers";
import { addressesApi } from "@/lib/services";
import { isValidPhone } from "@/lib/format";
import type { Address, GeocodedLocation } from "@/lib/types";

const DEFAULT_LAT = 19.076;
const DEFAULT_LNG = 72.8777;

const EMPTY_FORM = {
  label: "Home",
  recipient_name: "",
  recipient_phone: "",
  house_no: "",
  floor: "",
  landmark: "",
  area_locality: "",
  city: "",
  state: "",
  pincode: "",
  country: "India",
  formatted_address: "",
  latitude: DEFAULT_LAT,
  longitude: DEFAULT_LNG,
  is_default: false,
};

function AddressesInner() {
  const { user, accessToken, logout } = useAuth();
  const { notify } = useApp();
  const searchParams = useSearchParams();
  const nextHref = searchParams.get("next");

  const [list, setList] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const items = await addressesApi.list({ token: accessToken, onUnauthorized: logout });
      setList(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load addresses.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, logout]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!editingId && user) {
      setForm((prev) => ({
        ...prev,
        recipient_name: prev.recipient_name || user.full_name || "",
        recipient_phone: prev.recipient_phone || user.phone || "",
      }));
    }
  }, [user, editingId]);

  const handleResolved = useCallback((loc: GeocodedLocation) => {
    setForm((prev) => ({
      ...prev,
      area_locality: loc.area_locality || "",
      city: loc.city || "",
      state: loc.state || "",
      pincode: loc.pincode || "",
      country: loc.country || "India",
      formatted_address: loc.formatted_address || prev.formatted_address,
      latitude: loc.latitude,
      longitude: loc.longitude,
    }));
  }, []);

  function startEdit(addr: Address) {
    setEditingId(addr.id);
    setForm({
      label: addr.label || "Home",
      recipient_name: addr.recipient_name,
      recipient_phone: addr.recipient_phone,
      house_no: addr.house_no,
      floor: addr.floor || "",
      landmark: addr.landmark || "",
      area_locality: addr.area_locality || "",
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      country: addr.country || "India",
      formatted_address: addr.formatted_address,
      latitude: Number.isFinite(addr.latitude) ? addr.latitude : DEFAULT_LAT,
      longitude: Number.isFinite(addr.longitude) ? addr.longitude : DEFAULT_LNG,
      is_default: addr.is_default,
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      recipient_name: user?.full_name || "",
      recipient_phone: user?.phone || "",
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (form.recipient_name.trim().length < 2 || !isValidPhone(form.recipient_phone)) {
      setError("Enter a valid recipient name and phone number.");
      return;
    }
    if (!form.house_no.trim() || !form.city.trim() || !form.state.trim() || !form.pincode.trim()) {
      setError("House/flat number, city, state, and pincode are required.");
      return;
    }

    const payload = {
      label: form.label || "Home",
      recipient_name: form.recipient_name.trim(),
      recipient_phone: form.recipient_phone.trim(),
      house_no: form.house_no.trim(),
      floor: form.floor.trim() || null,
      landmark: form.landmark.trim() || null,
      area_locality: form.area_locality.trim() || null,
      city: form.city.trim(),
      state: form.state.trim(),
      pincode: form.pincode.trim(),
      country: form.country.trim() || "India",
      formatted_address:
        form.formatted_address.trim() ||
        `${form.house_no.trim()}, ${form.area_locality ? `${form.area_locality}, ` : ""}${form.city.trim()}, ${form.state.trim()} ${form.pincode.trim()}`,
      latitude: form.latitude,
      longitude: form.longitude,
      is_default: form.is_default,
    };

    setSaving(true);
    try {
      if (editingId) {
        await addressesApi.update(editingId, payload, { token: accessToken, onUnauthorized: logout });
        notify("Address updated.", "success");
      } else {
        await addressesApi.create(payload, { token: accessToken, onUnauthorized: logout });
        notify("Address saved.", "success");
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save address.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="diy-page">
      <div className="diy-page-head">
        <div>
          <div className="eyebrow">DELIVERY LOCATIONS</div>
          <h1>Saved addresses</h1>
          <p>Pin your exact doorstep for smooth mattress delivery.</p>
        </div>
        {nextHref && nextHref.startsWith("/") && !nextHref.startsWith("//") && (
          <Link href={nextHref} className="diy-btn diy-btn-primary">
            Continue to checkout
          </Link>
        )}
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      <div className="diy-addr-layout">
        <div className="diy-card">
          <h2 style={{ margin: "0 0 14px", fontFamily: "var(--serif)", fontSize: 22 }}>
            {editingId ? "Edit address" : "Add new address"}
          </h2>

          <AddressPicker
            lat={form.latitude}
            lng={form.longitude}
            onChangeCoords={(latitude, longitude) => setForm((prev) => ({ ...prev, latitude, longitude }))}
            onResolved={handleResolved}
          />

          <form onSubmit={handleSave} style={{ marginTop: 18 }} noValidate>
            <div className="diy-form-grid">
              <div className="diy-field">
                <label htmlFor="ad-label">Label</label>
                <select id="ad-label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })}>
                  <option value="Home">Home</option>
                  <option value="Work">Work</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="diy-field">
                <label htmlFor="ad-name">Recipient name</label>
                <input
                  id="ad-name"
                  required
                  value={form.recipient_name}
                  onChange={(e) => setForm({ ...form, recipient_name: e.target.value })}
                />
              </div>
              <div className="diy-field">
                <label htmlFor="ad-phone">Phone</label>
                <input
                  id="ad-phone"
                  type="tel"
                  required
                  value={form.recipient_phone}
                  onChange={(e) => setForm({ ...form, recipient_phone: e.target.value })}
                />
              </div>
              <div className="diy-field">
                <label htmlFor="ad-house">House / Flat / Building</label>
                <input
                  id="ad-house"
                  required
                  value={form.house_no}
                  onChange={(e) => setForm({ ...form, house_no: e.target.value })}
                />
              </div>
              <div className="diy-field">
                <label htmlFor="ad-floor">Floor / Block / Wing</label>
                <input id="ad-floor" value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} />
              </div>
              <div className="diy-field">
                <label htmlFor="ad-landmark">Landmark</label>
                <input
                  id="ad-landmark"
                  value={form.landmark}
                  onChange={(e) => setForm({ ...form, landmark: e.target.value })}
                />
              </div>
              <div className="diy-field">
                <label htmlFor="ad-city">City</label>
                <input
                  id="ad-city"
                  required
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </div>
              <div className="diy-field">
                <label htmlFor="ad-state">State</label>
                <input
                  id="ad-state"
                  required
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                />
              </div>
              <div className="diy-field">
                <label htmlFor="ad-pin">Pincode</label>
                <input
                  id="ad-pin"
                  required
                  value={form.pincode}
                  onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                />
              </div>
              <div className="diy-field">
                <label htmlFor="ad-country">Country</label>
                <input
                  id="ad-country"
                  value={form.country}
                  onChange={(e) => setForm({ ...form, country: e.target.value })}
                />
              </div>
            </div>

            <div className="diy-field">
              <label htmlFor="ad-full">Formatted address</label>
              <textarea
                id="ad-full"
                value={form.formatted_address}
                onChange={(e) => setForm({ ...form, formatted_address: e.target.value })}
              />
            </div>

            <label className="diy-inline-check" style={{ marginBottom: 14 }}>
              <input
                type="checkbox"
                checked={form.is_default}
                onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
              />
              Set as default delivery address
            </label>

            <div className="diy-btn-row">
              <button type="submit" className="diy-btn diy-btn-primary" disabled={saving}>
                {saving ? "Saving…" : editingId ? "Update address" : "Save address"}
              </button>
              {editingId && (
                <button type="button" className="diy-btn" onClick={resetForm}>
                  Cancel edit
                </button>
              )}
            </div>
          </form>
        </div>

        <div className="diy-card">
          <h2 style={{ margin: "0 0 14px", fontFamily: "var(--serif)", fontSize: 22 }}>
            Your addresses ({list.length})
          </h2>
          {loading ? (
            <div className="diy-skeleton" style={{ height: 220 }} />
          ) : list.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>No addresses saved yet. Use the map to add one.</p>
          ) : (
            list.map((addr) => (
              <div
                key={addr.id}
                style={{
                  border: "1px solid var(--line)",
                  borderRadius: 14,
                  padding: 14,
                  marginBottom: 12,
                  background: "var(--paper)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <MapPin size={15} />
                    <strong>{addr.label}</strong>
                    {addr.is_default && <span className="diy-badge diy-badge-ok">Default</span>}
                  </div>
                  <div className="diy-btn-row">
                    {!addr.is_default && (
                      <button
                        type="button"
                        className="diy-btn diy-btn-sm"
                        onClick={async () => {
                          try {
                            await addressesApi.setDefault(addr.id, {
                              token: accessToken,
                              onUnauthorized: logout,
                            });
                            notify("Default address updated.", "success");
                            await load();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Could not update default.");
                          }
                        }}
                      >
                        <Check size={13} /> Default
                      </button>
                    )}
                    <button
                      type="button"
                      className="diy-btn diy-btn-sm"
                      aria-label="Edit address"
                      onClick={() => startEdit(addr)}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="diy-btn diy-btn-danger diy-btn-sm"
                      aria-label="Delete address"
                      onClick={async () => {
                        if (!window.confirm("Delete this saved address?")) return;
                        try {
                          await addressesApi.remove(addr.id, {
                            token: accessToken,
                            onUnauthorized: logout,
                          });
                          if (editingId === addr.id) resetForm();
                          notify("Address deleted.", "info");
                          await load();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : "Could not delete address.");
                        }
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <div style={{ marginTop: 6, fontSize: 13.5 }}>
                  <strong>{addr.recipient_name}</strong> · {addr.recipient_phone}
                </div>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
                  {addr.house_no}
                  {addr.floor ? `, ${addr.floor}` : ""}
                  {addr.landmark ? ` (Near ${addr.landmark})` : ""}
                  <br />
                  {addr.formatted_address}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

export default function AddressesPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <section className="diy-state-card">
            <div className="diy-spinner" aria-hidden="true" />
          </section>
        }
      >
        <AddressesInner />
      </Suspense>
    </ProtectedRoute>
  );
}
