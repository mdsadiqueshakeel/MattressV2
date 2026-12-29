import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Edit3,
  Eye,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react';
import { deliveryPartnerService } from '../services/admin/deliveryPartnerService.js';
import { useToast } from '../components/admin/AdminToast.jsx';
import {
  AdminPageHeader,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  ImageUploader,
  Modal,
  Pagination,
  StatusBadge,
  TableSkeleton,
  useAdminApiOpts,
} from '../components/admin/AdminUI.jsx';
import { formatDateTime, formatINR, resolveMediaUrl } from '../lib/format.js';

const EMPTY_CREATE = {
  full_name: '',
  email: '',
  phone: '',
  password: '',
  confirm_password: '',
};

const EMPTY_EDIT = {
  full_name: '',
  email: '',
  phone: '',
};

export default function AdminDeliveryPartnersPage() {
  const apiOpts = useAdminApiOpts();
  const toast = useToast();

  const [data, setData] = useState({ items: [], page: 1, per_page: 12, total: 0, total_pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE);
  const [createAvatarFile, setCreateAvatarFile] = useState(null);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit Modal
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_EDIT);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');

  // Status Toggle Confirm
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusBusy, setStatusBusy] = useState(false);

  // Details Modal
  const [detailTarget, setDetailTarget] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === search) return undefined;
    const t = setTimeout(() => {
      setPage(1);
      setSearch(trimmed);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  const loadPartners = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const res = await deliveryPartnerService.list(
          {
            page,
            per_page: 12,
            search: search || undefined,
            is_active: statusFilter === '' ? undefined : statusFilter === 'active',
          },
          { ...apiOpts, signal }
        );
        setData(res);
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setError(err.message || 'Failed to load delivery partners.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [apiOpts, page, search, statusFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadPartners(controller.signal);
    return () => controller.abort();
  }, [loadPartners]);

  async function handleCreate(e) {
    e.preventDefault();
    setCreateError('');

    if (createForm.full_name.trim().length < 2) {
      setCreateError('Full name must be at least 2 characters.');
      return;
    }
    if (!createForm.email.trim().includes('@')) {
      setCreateError('Enter a valid email address.');
      return;
    }
    if (createForm.phone.replace(/\D/g, '').length < 10) {
      setCreateError('Enter a valid phone number (10–15 digits).');
      return;
    }
    if (createForm.password.length < 8) {
      setCreateError('Password must be at least 8 characters.');
      return;
    }
    if (createForm.password !== createForm.confirm_password) {
      setCreateError('Passwords do not match.');
      return;
    }

    setCreating(true);
    try {
      const created = await deliveryPartnerService.create(
        {
          full_name: createForm.full_name.trim(),
          email: createForm.email.trim(),
          phone: createForm.phone.trim(),
          password: createForm.password,
        },
        apiOpts
      );

      if (createAvatarFile) {
        try {
          await deliveryPartnerService.uploadAvatar(created.id, createAvatarFile, apiOpts);
        } catch (imgErr) {
          toast.error(`Partner created, but avatar upload failed: ${imgErr.message}`);
        }
      }

      toast.success('Delivery partner created.');
      setCreateOpen(false);
      setCreateForm(EMPTY_CREATE);
      setCreateAvatarFile(null);
      await loadPartners();
    } catch (err) {
      setCreateError(err.message || 'Could not create delivery partner.');
    } finally {
      setCreating(false);
    }
  }

  function openEdit(partner) {
    setEditing(partner);
    setEditForm({
      full_name: partner.full_name || '',
      email: partner.email || '',
      phone: partner.phone || '',
    });
    setEditError('');
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editing) return;
    setEditError('');

    if (editForm.full_name.trim().length < 2) {
      setEditError('Full name must be at least 2 characters.');
      return;
    }

    setSavingEdit(true);
    try {
      const updated = await deliveryPartnerService.update(
        editing.id,
        {
          full_name: editForm.full_name.trim(),
          email: editForm.email.trim(),
          phone: editForm.phone.trim(),
        },
        apiOpts
      );
      setEditing(updated);
      toast.success('Delivery partner updated.');
      await loadPartners();
    } catch (err) {
      setEditError(err.message || 'Could not update delivery partner.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleReplaceAvatar(file) {
    if (!editing) return;
    setUploadingAvatar(true);
    try {
      const updated = await deliveryPartnerService.uploadAvatar(editing.id, file, apiOpts);
      setEditing(updated);
      toast.success('Profile image updated (WebP).');
      await loadPartners();
    } catch (err) {
      toast.error(err.message || 'Avatar upload failed.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleToggleStatus() {
    if (!statusTarget) return;
    setStatusBusy(true);
    try {
      const nextActive = !statusTarget.is_active;
      await deliveryPartnerService.updateStatus(statusTarget.id, nextActive, apiOpts);
      toast.success(nextActive ? 'Partner activated.' : 'Partner deactivated.');
      setStatusTarget(null);
      await loadPartners();
    } catch (err) {
      toast.error(err.message || 'Could not update partner status.');
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError('');
    if (newPassword.length < 8) {
      setResetError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmResetPassword) {
      setResetError('Passwords do not match.');
      return;
    }

    setResetBusy(true);
    try {
      await deliveryPartnerService.resetPassword(resetTarget.id, newPassword, apiOpts);
      toast.success('Partner password reset successfully.');
      setResetTarget(null);
      setNewPassword('');
      setConfirmResetPassword('');
    } catch (err) {
      setResetError(err.message || 'Could not reset password.');
    } finally {
      setResetBusy(false);
    }
  }

  async function openDetails(partner) {
    setDetailTarget({ ...partner, assigned_orders: [] });
    setDetailLoading(true);
    try {
      const fresh = await deliveryPartnerService.get(partner.id, apiOpts);
      setDetailTarget(fresh);
    } catch (err) {
      toast.error(err.message || 'Could not load partner details.');
    } finally {
      setDetailLoading(false);
    }
  }

  function renderAvatar(partner, lg = false) {
    const src = resolveMediaUrl(partner?.avatar_url);
    const initials = (partner?.full_name || partner?.email || 'DP').trim().slice(0, 2).toUpperCase();
    return (
      <div className={lg ? 'adm-avatar lg' : 'adm-avatar'}>
        {src ? <img src={src} alt={partner.full_name} /> : initials}
      </div>
    );
  }

  return (
    <>
      <AdminPageHeader
        title="Delivery Partners"
        subtitle="Manage RBAC delivery accounts, profile avatars, status, and assigned orders."
        actions={
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            onClick={() => {
              setCreateForm(EMPTY_CREATE);
              setCreateAvatarFile(null);
              setCreateError('');
              setCreateOpen(true);
            }}
          >
            <Plus size={16} /> Add Partner
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => loadPartners()} />

      <div className="adm-panel">
        <div className="adm-toolbar">
          <div className="adm-search-wrap">
            <Search size={15} className="adm-search-icon" />
            <input
              type="text"
              className="adm-input"
              placeholder="Search name, email, or phone..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <select
            className="adm-select"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>

          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            onClick={() => loadPartners()}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No delivery partners found"
            description="Create a delivery partner account to assign orders."
            action={
              <button
                type="button"
                className="adm-btn adm-btn-primary"
                onClick={() => setCreateOpen(true)}
              >
                <Plus size={15} /> Add Partner
              </button>
            }
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Partner</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((partner) => (
                  <tr key={partner.id}>
                    <td>
                      <div className="adm-item-cell">
                        {renderAvatar(partner)}
                        <span className="adm-cell-primary">{partner.full_name}</span>
                      </div>
                    </td>
                    <td>{partner.email}</td>
                    <td className="adm-cell-num">{partner.phone || '—'}</td>
                    <td>
                      <StatusBadge
                        status={partner.is_active ? 'active' : 'inactive'}
                        label={partner.is_active ? 'Active' : 'Inactive'}
                      />
                    </td>
                    <td>
                      <div className="adm-row-actions">
                        <button
                          type="button"
                          className="adm-icon-btn"
                          title="View details & assigned orders"
                          onClick={() => openDetails(partner)}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className="adm-icon-btn"
                          title="Edit partner & avatar"
                          onClick={() => openEdit(partner)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="adm-icon-btn"
                          title="Reset password"
                          onClick={() => {
                            setResetTarget(partner);
                            setNewPassword('');
                            setConfirmResetPassword('');
                            setResetError('');
                          }}
                        >
                          <KeyRound size={15} />
                        </button>
                        <button
                          type="button"
                          className={`adm-icon-btn ${partner.is_active ? 'danger' : ''}`}
                          title={partner.is_active ? 'Deactivate partner' : 'Activate partner'}
                          onClick={() => setStatusTarget(partner)}
                        >
                          <Power size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          page={data.page}
          perPage={data.per_page}
          total={data.total}
          totalPages={data.total_pages}
          onPageChange={setPage}
        />
      </div>

      {/* Create Partner Modal */}
      <Modal
        open={createOpen}
        title="Add Delivery Partner"
        onClose={() => !creating && setCreateOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-partner-form"
              className="adm-btn adm-btn-primary"
              disabled={creating}
            >
              {creating ? 'Creating...' : 'Create Partner'}
            </button>
          </>
        }
      >
        <form id="create-partner-form" className="adm-form" onSubmit={handleCreate}>
          {createError && <div className="adm-error-box">{createError}</div>}
          <div className="adm-form-grid">
            <label className="adm-field">
              <span className="adm-field-label">
                Full Name<span className="adm-req">*</span>
              </span>
              <input
                type="text"
                className="adm-input"
                value={createForm.full_name}
                onChange={(e) => setCreateForm((p) => ({ ...p, full_name: e.target.value }))}
              />
            </label>
            <label className="adm-field">
              <span className="adm-field-label">
                Mobile Number<span className="adm-req">*</span>
              </span>
              <input
                type="tel"
                className="adm-input"
                value={createForm.phone}
                onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+91 98765 43210"
              />
            </label>
          </div>
          <label className="adm-field">
            <span className="adm-field-label">
              Email<span className="adm-req">*</span>
            </span>
            <input
              type="email"
              className="adm-input"
              value={createForm.email}
              onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
            />
          </label>
          <div className="adm-form-grid">
            <label className="adm-field">
              <span className="adm-field-label">
                Password<span className="adm-req">*</span>
              </span>
              <input
                type="password"
                className="adm-input"
                minLength={8}
                value={createForm.password}
                onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                placeholder="Min 8 characters"
              />
            </label>
            <label className="adm-field">
              <span className="adm-field-label">
                Confirm Password<span className="adm-req">*</span>
              </span>
              <input
                type="password"
                className="adm-input"
                minLength={8}
                value={createForm.confirm_password}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, confirm_password: e.target.value }))
                }
              />
            </label>
          </div>
          <div className="adm-field">
            <span className="adm-field-label">Profile Image (optional)</span>
            <ImageUploader
              label={
                createAvatarFile ? `Selected: ${createAvatarFile.name}` : 'Drop profile photo here'
              }
              sublabel="Converted to WebP after account creation"
              onSelectFile={(f) => setCreateAvatarFile(f)}
            />
          </div>
        </form>
      </Modal>

      {/* Edit Partner Modal */}
      <Modal
        open={Boolean(editing)}
        title={editing ? `Edit Partner — ${editing.full_name}` : 'Edit Partner'}
        onClose={() => !savingEdit && !uploadingAvatar && setEditing(null)}
        footer={
          <>
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              disabled={savingEdit}
              onClick={() => setEditing(null)}
            >
              Close
            </button>
            <button
              type="submit"
              form="edit-partner-form"
              className="adm-btn adm-btn-primary"
              disabled={savingEdit}
            >
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        {editing && (
          <div className="adm-form">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              {renderAvatar(editing, true)}
              <div style={{ flex: 1 }}>
                <ImageUploader
                  label="Replace profile image"
                  uploading={uploadingAvatar}
                  onSelectFile={handleReplaceAvatar}
                />
              </div>
            </div>

            <form id="edit-partner-form" className="adm-form" onSubmit={handleSaveEdit}>
              {editError && <div className="adm-error-box">{editError}</div>}
              <label className="adm-field">
                <span className="adm-field-label">Full Name</span>
                <input
                  type="text"
                  className="adm-input"
                  value={editForm.full_name}
                  onChange={(e) => setEditForm((p) => ({ ...p, full_name: e.target.value }))}
                />
              </label>
              <label className="adm-field">
                <span className="adm-field-label">Email</span>
                <input
                  type="email"
                  className="adm-input"
                  value={editForm.email}
                  onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                />
              </label>
              <label className="adm-field">
                <span className="adm-field-label">Mobile Number</span>
                <input
                  type="tel"
                  className="adm-input"
                  value={editForm.phone}
                  onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </label>
            </form>
          </div>
        )}
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        title={`Reset Password — ${resetTarget?.full_name || ''}`}
        size="sm"
        onClose={() => !resetBusy && setResetTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              disabled={resetBusy}
              onClick={() => setResetTarget(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reset-pw-form"
              className="adm-btn adm-btn-primary"
              disabled={resetBusy}
            >
              {resetBusy ? 'Updating...' : 'Reset Password'}
            </button>
          </>
        }
      >
        <form id="reset-pw-form" className="adm-form" onSubmit={handleResetPassword}>
          {resetError && <div className="adm-error-box">{resetError}</div>}
          <label className="adm-field">
            <span className="adm-field-label">New Password</span>
            <input
              type="password"
              className="adm-input"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-field-label">Confirm New Password</span>
            <input
              type="password"
              className="adm-input"
              minLength={8}
              value={confirmResetPassword}
              onChange={(e) => setConfirmResetPassword(e.target.value)}
            />
          </label>
        </form>
      </Modal>

      {/* Partner Details & Assigned Orders Modal */}
      <Modal
        open={Boolean(detailTarget)}
        title={detailTarget ? `Partner Details — ${detailTarget.full_name}` : 'Partner Details'}
        size="lg"
        onClose={() => setDetailTarget(null)}
      >
        {detailTarget && (
          <div className="adm-form">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              {renderAvatar(detailTarget, true)}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: '1.1rem' }}>{detailTarget.full_name}</strong>
                  <StatusBadge
                    status={detailTarget.is_active ? 'active' : 'inactive'}
                    label={detailTarget.is_active ? 'Active' : 'Inactive'}
                  />
                </div>
                <div className="adm-field-hint">
                  {detailTarget.email} · {detailTarget.phone || 'No phone'}
                </div>
              </div>
            </div>

            <div className="adm-panel">
              <div className="adm-panel-header">
                <h3 className="adm-panel-title">Active Assigned Orders</h3>
              </div>
              {detailLoading ? (
                <TableSkeleton rows={3} cols={5} />
              ) : !detailTarget.assigned_orders?.length ? (
                <div className="adm-panel-pad adm-field-hint">
                  No active orders currently assigned to this partner.
                </div>
              ) : (
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Customer</th>
                        <th>Date</th>
                        <th>Total</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailTarget.assigned_orders.map((order) => (
                        <tr key={order.id}>
                          <td className="adm-cell-primary">{order.order_number}</td>
                          <td>{order.customer_name}</td>
                          <td className="adm-cell-num">{formatDateTime(order.created_at)}</td>
                          <td className="adm-cell-num">{formatINR(order.total_minor)}</td>
                          <td>
                            <StatusBadge status={order.delivery_status} />
                          </td>
                          <td>
                            <Link
                              to={`/admin/orders/${order.id}`}
                              className="adm-btn adm-btn-secondary adm-btn-sm"
                              onClick={() => setDetailTarget(null)}
                            >
                              View
                            </Link>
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
      </Modal>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.is_active ? 'Deactivate Partner' : 'Activate Partner'}
        message={
          statusTarget?.is_active
            ? `Deactivate "${statusTarget?.full_name}"? They will immediately lose access to protected delivery routes.`
            : `Activate "${statusTarget?.full_name}" so they can log in and receive order assignments?`
        }
        confirmLabel={statusTarget?.is_active ? 'Deactivate' : 'Activate'}
        danger={Boolean(statusTarget?.is_active)}
        busy={statusBusy}
        onConfirm={handleToggleStatus}
        onCancel={() => setStatusTarget(null)}
      />
    </>
  );
}
