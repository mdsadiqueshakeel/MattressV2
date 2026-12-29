import { useCallback, useEffect, useState } from 'react';
import AddressMapPicker from '../components/AddressMapPicker.jsx';
import PageSkeleton from '../components/PageSkeleton.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { authFetch } from '../lib/auth.js';

const LABELS = ['Home', 'Work', 'Other'];

function emptyForm(user) {
  return {
    label: 'Home',
    recipient_name: user?.full_name || '',
    recipient_phone: user?.phone || '',
    house_no: '',
    floor: '',
    landmark: '',
    area_locality: '',
    city: '',
    state: '',
    pincode: '',
    country: 'India',
    formatted_address: '',
    latitude: 12.9716,
    longitude: 77.5946,
    is_default: false,
  };
}

export default function AddressesPage() {
  const { user, accessToken, logout } = useAuth();
  const [addresses, setAddresses] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [mapInitialCoords, setMapInitialCoords] = useState(null);
  const [form, setForm] = useState(() => emptyForm(user));
  const [showManualGeo, setShowManualGeo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  const loadAddresses = useCallback(async () => {
    setLoadingList(true);
    setListError('');
    try {
      const res = await authFetch('/api/v1/addresses', {}, accessToken);
      if (res.status === 401) {
        logout();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setListError(
          res.status === 404
            ? 'Address API route not found — please restart the backend server.'
            : data.error || 'Could not load saved addresses.'
        );
        return;
      }
      setAddresses(Array.isArray(data) ? data : []);
    } catch {
      setListError('Unable to reach backend server.');
    } finally {
      setLoadingList(false);
    }
  }, [accessToken, logout]);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  const handleLocationResolved = useCallback((loc) => {
    setForm((prev) => ({
      ...prev,
      area_locality: loc.area_locality || '',
      city: loc.city || prev.city,
      state: loc.state || prev.state,
      pincode: loc.pincode || '',
      country: loc.country || 'India',
      formatted_address: loc.formatted_address || '',
      latitude: loc.latitude,
      longitude: loc.longitude,
    }));
    // Auto-expand geo fields if reverse geocoder missed a required field.
    if (!loc.city || !loc.state || !loc.pincode) {
      setShowManualGeo(true);
    }
  }, []);

  function startAddAddress() {
    setEditingId(null);
    setForm(emptyForm(user));
    setMapInitialCoords({ lat: 12.9716, lng: 77.5946, skipInitialLookup: false });
    setShowManualGeo(false);
    setFormError('');
    setFormSuccess('');
    setShowForm(true);
  }

  function startEditAddress(addr) {
    setEditingId(addr.id);
    setForm({
      label: addr.label,
      recipient_name: addr.recipient_name,
      recipient_phone: addr.recipient_phone,
      house_no: addr.house_no,
      floor: addr.floor || '',
      landmark: addr.landmark || '',
      area_locality: addr.area_locality || '',
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      country: addr.country || 'India',
      formatted_address: addr.formatted_address,
      latitude: addr.latitude,
      longitude: addr.longitude,
      is_default: addr.is_default,
    });
    setMapInitialCoords({
      lat: addr.latitude,
      lng: addr.longitude,
      skipInitialLookup: true,
    });
    setShowManualGeo(false);
    setFormError('');
    setFormSuccess('');
    setShowForm(true);
  }

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSave(event) {
    event.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (!form.house_no.trim()) {
      setFormError('Please enter your house / flat / building name.');
      return;
    }
    if (!form.city.trim() || !form.state.trim() || !form.pincode.trim()) {
      setShowManualGeo(true);
      setFormError(
        'City, state, and pincode are required — adjust the pin or fill them below.'
      );
      return;
    }

    setSaving(true);
    try {
      const path = editingId
        ? `/api/v1/addresses/${editingId}`
        : '/api/v1/addresses';
      const method = editingId ? 'PATCH' : 'POST';

      const res = await authFetch(
        path,
        {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            label: form.label,
            recipient_name: form.recipient_name,
            recipient_phone: form.recipient_phone,
            house_no: form.house_no,
            floor: form.floor,
            landmark: form.landmark,
            area_locality: form.area_locality,
            city: form.city,
            state: form.state,
            pincode: form.pincode,
            country: form.country,
            formatted_address:
              form.formatted_address ||
              `${form.area_locality}, ${form.city}, ${form.state} ${form.pincode}`,
            latitude: form.latitude,
            longitude: form.longitude,
            is_default: form.is_default,
          }),
        },
        accessToken
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || 'Could not save address.');
        return;
      }

      setFormSuccess(editingId ? 'Address updated.' : 'Address saved.');
      setShowForm(false);
      setEditingId(null);
      await loadAddresses();
    } catch {
      setFormError('Unable to reach backend server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSetDefault(id) {
    setListError('');
    try {
      const res = await authFetch(
        `/api/v1/addresses/${id}/default`,
        { method: 'PATCH' },
        accessToken
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setListError(data.error || 'Could not update default address.');
        return;
      }
      await loadAddresses();
    } catch {
      setListError('Unable to reach backend server.');
    }
  }

  async function handleDelete(id) {
    setListError('');
    try {
      const res = await authFetch(
        `/api/v1/addresses/${id}`,
        { method: 'DELETE' },
        accessToken
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setListError(data.error || 'Could not delete address.');
        return;
      }
      await loadAddresses();
    } catch {
      setListError('Unable to reach backend server.');
    }
  }

  return (
    <section className="page-hero">
      <div className="page-top-row">
        <div>
          <span className="eyebrow">Delivery Addresses</span>
          <h1 className="big-headline">Addresses</h1>
          <p className="subtitle">
            Pin your exact location on the map — we auto-fill the area, city,
            state, and pincode. Just enter your house name and floor.
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={startAddAddress}
          >
            + Add New Address
          </button>
        )}
      </div>

      {listError && <p className="form-error">{listError}</p>}
      {formSuccess && <p className="form-success">{formSuccess}</p>}

      {showForm && (
        <div className="address-builder">
          <div className="address-builder-header">
            <h2 className="card-heading">
              {editingId ? 'Edit Delivery Address' : 'Pin Delivery Location'}
            </h2>
            <button
              type="button"
              className="text-link link-btn"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </button>
          </div>

          <div className="address-builder-grid">
            <AddressMapPicker
              key={editingId || 'new'}
              initialCoords={mapInitialCoords}
              accessToken={accessToken}
              onLocationResolved={handleLocationResolved}
            />

            <form className="auth-form address-form" onSubmit={handleSave}>
              <div className="pinned-preview">
                <span className="pinned-badge">Pinned Location</span>
                <p className="pinned-text">
                  {form.formatted_address || 'Move the map pin to fetch your address...'}
                </p>
                <div className="pinned-meta">
                  <span>
                    {form.latitude.toFixed(5)}, {form.longitude.toFixed(5)}
                  </span>
                  <button
                    type="button"
                    className="text-link link-btn"
                    onClick={() => setShowManualGeo((v) => !v)}
                  >
                    {showManualGeo ? 'Hide area fields' : 'Edit city / pincode'}
                  </button>
                </div>
              </div>

              <label className="field">
                <span>House / Flat / Building Name *</span>
                <input
                  type="text"
                  required
                  value={form.house_no}
                  onChange={(e) => updateField('house_no', e.target.value)}
                  placeholder="e.g. Flat 402, Green Residency"
                />
              </label>

              <div className="two-col">
                <label className="field">
                  <span>Floor / Block / Wing</span>
                  <input
                    type="text"
                    value={form.floor}
                    onChange={(e) => updateField('floor', e.target.value)}
                    placeholder="e.g. 4th Floor, B-Block"
                  />
                </label>

                <label className="field">
                  <span>Landmark</span>
                  <input
                    type="text"
                    value={form.landmark}
                    onChange={(e) => updateField('landmark', e.target.value)}
                    placeholder="Near Metro / Temple"
                  />
                </label>
              </div>

              {showManualGeo && (
                <div className="manual-geo-box">
                  <label className="field">
                    <span>Area / Locality</span>
                    <input
                      type="text"
                      value={form.area_locality}
                      onChange={(e) => updateField('area_locality', e.target.value)}
                      placeholder="Street / Sector / Colony"
                    />
                  </label>
                  <div className="two-col">
                    <label className="field">
                      <span>City *</span>
                      <input
                        type="text"
                        required
                        value={form.city}
                        onChange={(e) => updateField('city', e.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span>State *</span>
                      <input
                        type="text"
                        required
                        value={form.state}
                        onChange={(e) => updateField('state', e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="field">
                    <span>Pincode *</span>
                    <input
                      type="text"
                      required
                      value={form.pincode}
                      onChange={(e) => updateField('pincode', e.target.value)}
                    />
                  </label>
                </div>
              )}

              <div className="field">
                <span>Save As</span>
                <div className="role-pills">
                  {LABELS.map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      className={
                        form.label === lbl ? 'role-pill selected' : 'role-pill'
                      }
                      onClick={() => updateField('label', lbl)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="two-col">
                <label className="field">
                  <span>Receiver Name *</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={form.recipient_name}
                    onChange={(e) => updateField('recipient_name', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Receiver Phone *</span>
                  <input
                    type="tel"
                    required
                    value={form.recipient_phone}
                    onChange={(e) => updateField('recipient_phone', e.target.value)}
                  />
                </label>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={form.is_default}
                  onChange={(e) => updateField('is_default', e.target.checked)}
                />
                <span>Set as default delivery address</span>
              </label>

              {formError && <p className="form-error">{formError}</p>}

              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving
                  ? 'Saving...'
                  : editingId
                  ? 'Update Address'
                  : 'Save Address'}
              </button>
            </form>
          </div>
        </div>
      )}

      {loadingList ? (
        <PageSkeleton variant="addresses" />
      ) : addresses.length === 0 ? (
        <div className="note-box">
          <strong>No saved addresses yet.</strong> Click{' '}
          <strong>+ Add New Address</strong> to pin your location on the map.
        </div>
      ) : (
        <div className="card-grid address-grid">
          {addresses.map((addr) => (
            <div key={addr.id} className="nav-card address-card">
              <div className="address-card-top">
                <span className="role-badge role-user">{addr.label}</span>
                {addr.is_default && (
                  <span className="role-badge role-admin">Default</span>
                )}
              </div>

              <strong className="address-title">
                {addr.house_no}
                {addr.floor ? `, ${addr.floor}` : ''}
              </strong>

              {addr.landmark && (
                <span className="nav-card-desc">Landmark: {addr.landmark}</span>
              )}

              <span className="nav-card-desc">{addr.formatted_address}</span>

              <span className="address-contact">
                {addr.recipient_name} · {addr.recipient_phone}
              </span>

              <div className="address-actions">
                {!addr.is_default && (
                  <button
                    type="button"
                    className="text-link link-btn"
                    onClick={() => handleSetDefault(addr.id)}
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  className="text-link link-btn"
                  onClick={() => startEditAddress(addr)}
                >
                  Edit
                </button>
                <a
                  href={`https://www.openstreetmap.org/?mlat=${addr.latitude}&mlon=${addr.longitude}#map=17/${addr.latitude}/${addr.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-link"
                >
                  Map ↗
                </a>
                <button
                  type="button"
                  className="danger-link link-btn"
                  onClick={() => handleDelete(addr.id)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
