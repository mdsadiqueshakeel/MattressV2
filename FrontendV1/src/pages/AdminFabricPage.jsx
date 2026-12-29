import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Edit3,
  Image as ImageIcon,
  ImagePlus,
  Palette,
  Plus,
  RefreshCw,
  Search,
  SwatchBook,
  Trash2,
  Upload,
} from 'lucide-react';
import { fabricService } from '../services/admin/fabricService.js';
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
import {
  formatBytes,
  formatINR,
  paiseToRupeesInput,
  resolveMediaUrl,
  rupeesToPaise,
} from '../lib/format.js';

const EMPTY_FABRIC_FORM = {
  name: '',
  brand: '',
  description: '',
  price_per_meter: '',
  roll_width_ft: '',
  is_active: true,
};

const EMPTY_COLOR_FORM = {
  color_name: '',
  hex_color: '#990022',
  display_order: '0',
};

export default function AdminFabricPage() {
  const apiOpts = useAdminApiOpts();
  const toast = useToast();

  const [data, setData] = useState({ items: [], page: 1, per_page: 12, total: 0, total_pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Fabric Add/Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FABRIC_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // General Images modal (max 4, separate from color textures)
  const [imgFabric, setImgFabric] = useState(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [imgBusyId, setImgBusyId] = useState(null);
  const replaceImgRef = useRef(null);
  const replaceImgTargetRef = useRef(null);

  // Color Variants & Texture modal
  const [colorFabric, setColorFabric] = useState(null);
  const [colorForm, setColorForm] = useState(EMPTY_COLOR_FORM);
  const [editingColorId, setEditingColorId] = useState(null);
  const [colorSaving, setColorSaving] = useState(false);
  const [colorError, setColorError] = useState('');
  const [texUploadingId, setTexUploadingId] = useState(null);
  const texInputRef = useRef(null);
  const texTargetColorRef = useRef(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === search) return undefined;
    const t = setTimeout(() => {
      setPage(1);
      setSearch(trimmed);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  const loadFabrics = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const res = await fabricService.list(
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
        if (err?.name !== 'AbortError') setError(err.message || 'Failed to load fabrics.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [apiOpts, page, search, statusFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadFabrics(controller.signal);
    return () => controller.abort();
  }, [loadFabrics]);

  async function refreshSingleFabric(fabricId) {
    const fresh = await fabricService.get(fabricId, apiOpts);
    if (imgFabric?.id === fabricId) setImgFabric(fresh);
    if (colorFabric?.id === fabricId) setColorFabric(fresh);
    setData((prev) => ({
      ...prev,
      items: prev.items.map((f) => (f.id === fabricId ? fresh : f)),
    }));
  }

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FABRIC_FORM);
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(fabric) {
    setEditing(fabric);
    setForm({
      name: fabric.name || '',
      brand: fabric.brand || '',
      description: fabric.description || '',
      price_per_meter: paiseToRupeesInput(fabric.price_per_meter_minor),
      roll_width_ft: String(fabric.roll_width_ft ?? ''),
      is_active: Boolean(fabric.is_active),
    });
    setFormError('');
    setFormOpen(true);
  }

  async function handleSaveFabric(e) {
    e.preventDefault();
    setFormError('');
    if (form.name.trim().length < 2) {
      setFormError('Fabric name must be at least 2 characters.');
      return;
    }
    const priceMinor = rupeesToPaise(form.price_per_meter);
    if (priceMinor === null || Number.isNaN(priceMinor)) {
      setFormError('Enter a valid non-negative price per meter.');
      return;
    }
    const rollWidth = Number(form.roll_width_ft);
    if (!Number.isFinite(rollWidth) || rollWidth <= 0) {
      setFormError('Roll width must be greater than 0 feet.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        brand: form.brand.trim() || '',
        description: form.description.trim() || '',
        price_per_meter_minor: priceMinor,
        roll_width_ft: rollWidth,
        is_active: form.is_active,
      };
      if (editing) {
        await fabricService.update(editing.id, payload, apiOpts);
        toast.success('Fabric updated.');
      } else {
        await fabricService.create(payload, apiOpts);
        toast.success('Fabric created.');
      }
      setFormOpen(false);
      await loadFabrics();
    } catch (err) {
      setFormError(err.message || 'Could not save fabric.');
      toast.error(err.message || 'Could not save fabric.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteFabric() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await fabricService.remove(deleteTarget.id, apiOpts);
      toast.success('Fabric archived.');
      setDeleteTarget(null);
      await loadFabrics();
    } catch (err) {
      toast.error(err.message || 'Could not archive fabric.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleUploadGeneralImage(file, replaceId = null) {
    if (!imgFabric) return;
    setUploadingImg(true);
    try {
      await fabricService.uploadImage(
        imgFabric.id,
        file,
        replaceId ? { replace_image_id: replaceId } : {},
        apiOpts
      );
      toast.success(replaceId ? 'Fabric image replaced.' : 'Fabric image uploaded (WebP).');
      await refreshSingleFabric(imgFabric.id);
    } catch (err) {
      toast.error(err.message || 'Upload failed.');
    } finally {
      setUploadingImg(false);
    }
  }

  async function handleDeleteGeneralImage(imageId) {
    if (!imgFabric) return;
    setImgBusyId(imageId);
    try {
      await fabricService.deleteImage(imgFabric.id, imageId, apiOpts);
      toast.success('Fabric image deleted.');
      await refreshSingleFabric(imgFabric.id);
    } catch (err) {
      toast.error(err.message || 'Could not delete image.');
    } finally {
      setImgBusyId(null);
    }
  }

  async function handleSaveColor(e) {
    e.preventDefault();
    if (!colorFabric) return;
    setColorError('');

    if (!colorForm.color_name.trim()) {
      setColorError('Color name is required.');
      return;
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(colorForm.hex_color.trim())) {
      setColorError('Hex color must be in #RRGGBB format (e.g. #990022).');
      return;
    }
    const order = Number(colorForm.display_order || 0);
    if (!Number.isInteger(order) || order < 0) {
      setColorError('Display order must be a non-negative integer.');
      return;
    }

    setColorSaving(true);
    try {
      const payload = {
        color_name: colorForm.color_name.trim(),
        hex_color: colorForm.hex_color.trim().toUpperCase(),
        display_order: order,
      };
      if (editingColorId) {
        await fabricService.updateColor(colorFabric.id, editingColorId, payload, apiOpts);
        toast.success('Color variant updated.');
      } else {
        await fabricService.createColor(colorFabric.id, payload, apiOpts);
        toast.success('Color variant added.');
      }
      setEditingColorId(null);
      setColorForm({
        ...EMPTY_COLOR_FORM,
        display_order: String((colorFabric.colors?.length || 0) + (editingColorId ? 0 : 1)),
      });
      await refreshSingleFabric(colorFabric.id);
    } catch (err) {
      setColorError(err.message || 'Could not save color variant.');
    } finally {
      setColorSaving(false);
    }
  }

  async function handleDeleteColor(colorId) {
    if (!colorFabric) return;
    try {
      await fabricService.deleteColor(colorFabric.id, colorId, apiOpts);
      toast.success('Color variant deleted.');
      await refreshSingleFabric(colorFabric.id);
    } catch (err) {
      toast.error(err.message || 'Could not delete color.');
    }
  }

  async function handleUploadColorTexture(colorId, file) {
    if (!colorFabric || !file) return;
    setTexUploadingId(colorId);
    try {
      await fabricService.uploadColorTexture(colorFabric.id, colorId, file, apiOpts);
      toast.success('Color texture uploaded (WebP).');
      await refreshSingleFabric(colorFabric.id);
    } catch (err) {
      toast.error(err.message || 'Texture upload failed.');
    } finally {
      setTexUploadingId(null);
    }
  }

  const generalImages = imgFabric?.images || [];
  const colors = colorFabric?.colors || [];

  return (
    <>
      <AdminPageHeader
        title="Fabrics"
        subtitle="Manage outer cover fabrics, general images (max 4), and per-color WebP texture variants."
        actions={
          <button type="button" className="adm-btn adm-btn-primary" onClick={openCreate}>
            <Plus size={16} /> Add Fabric
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => loadFabrics()} />

      <div className="adm-panel">
        <div className="adm-toolbar">
          <div className="adm-search-wrap">
            <Search size={15} className="adm-search-icon" />
            <input
              type="text"
              className="adm-input"
              placeholder="Search name or brand..."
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
            onClick={() => loadFabrics()}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={7} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={SwatchBook}
            title="No fabrics found"
            description="Create fabric collections and attach independent color swatches and textures."
            action={
              <button type="button" className="adm-btn adm-btn-primary" onClick={openCreate}>
                <Plus size={15} /> Add Fabric
              </button>
            }
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Fabric</th>
                  <th>Brand</th>
                  <th>Price / Meter</th>
                  <th>Roll Width</th>
                  <th>Colors</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((fabric) => {
                  const primaryImg =
                    fabric.images?.find((i) => i.is_primary) || fabric.images?.[0];
                  return (
                    <tr key={fabric.id}>
                      <td>
                        <div className="adm-item-cell">
                          {primaryImg ? (
                            <img
                              src={resolveMediaUrl(primaryImg.image_url)}
                              alt={fabric.name}
                              className="adm-thumb"
                            />
                          ) : (
                            <div className="adm-thumb-placeholder">
                              <ImageIcon size={16} />
                            </div>
                          )}
                          <div>
                            <div className="adm-cell-primary">{fabric.name}</div>
                            <span className="adm-cell-sub">
                              {fabric.images?.length || 0} / 4 general images
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>{fabric.brand || '—'}</td>
                      <td className="adm-cell-num adm-cell-primary">
                        {formatINR(fabric.price_per_meter_minor)}
                      </td>
                      <td className="adm-cell-num">{fabric.roll_width_ft} ft</td>
                      <td>
                        <div className="adm-swatch-row">
                          <span className="adm-cell-num">{fabric.colors?.length || 0}</span>
                          {(fabric.colors || []).slice(0, 4).map((c) => (
                            <span
                              key={c.id}
                              className="adm-swatch"
                              title={`${c.color_name} (${c.hex_color})`}
                              style={{ backgroundColor: c.hex_color, width: 16, height: 16 }}
                            />
                          ))}
                        </div>
                      </td>
                      <td>
                        <StatusBadge
                          status={fabric.is_active ? 'active' : 'inactive'}
                          label={fabric.is_active ? 'Active' : 'Inactive'}
                        />
                      </td>
                      <td>
                        <div className="adm-row-actions">
                          <button
                            type="button"
                            className="adm-icon-btn"
                            title="Manage colors & textures"
                            onClick={() => {
                              setColorFabric(fabric);
                              setEditingColorId(null);
                              setColorError('');
                              setColorForm({
                                ...EMPTY_COLOR_FORM,
                                display_order: String(fabric.colors?.length || 0),
                              });
                            }}
                          >
                            <Palette size={15} />
                          </button>
                          <button
                            type="button"
                            className="adm-icon-btn"
                            title="Manage general images"
                            onClick={() => setImgFabric(fabric)}
                          >
                            <ImagePlus size={15} />
                          </button>
                          <button
                            type="button"
                            className="adm-icon-btn"
                            title="Edit fabric"
                            onClick={() => openEdit(fabric)}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="adm-icon-btn danger"
                            title="Archive fabric"
                            onClick={() => setDeleteTarget(fabric)}
                          >
                            <Archive size={15} />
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

        <Pagination
          page={data.page}
          perPage={data.per_page}
          total={data.total}
          totalPages={data.total_pages}
          onPageChange={setPage}
        />
      </div>

      {/* Add/Edit Fabric Modal */}
      <Modal
        open={formOpen}
        title={editing ? 'Edit Fabric' : 'Add Fabric'}
        onClose={() => !saving && setFormOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              disabled={saving}
              onClick={() => setFormOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="fabric-form"
              className="adm-btn adm-btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Fabric'}
            </button>
          </>
        }
      >
        <form id="fabric-form" className="adm-form" onSubmit={handleSaveFabric}>
          {formError && <div className="adm-error-box">{formError}</div>}
          <div className="adm-form-grid">
            <label className="adm-field">
              <span className="adm-field-label">
                Fabric Name<span className="adm-req">*</span>
              </span>
              <input
                type="text"
                className="adm-input"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="Organic Cotton Jacquard"
              />
            </label>
            <label className="adm-field">
              <span className="adm-field-label">Brand</span>
              <input
                type="text"
                className="adm-input"
                value={form.brand}
                onChange={(e) => setForm((prev) => ({ ...prev, brand: e.target.value }))}
                placeholder="DIY Loom"
              />
            </label>
            <label className="adm-field">
              <span className="adm-field-label">
                Price per Meter (₹)<span className="adm-req">*</span>
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                className="adm-input"
                value={form.price_per_meter}
                onChange={(e) => setForm((prev) => ({ ...prev, price_per_meter: e.target.value }))}
              />
            </label>
            <label className="adm-field">
              <span className="adm-field-label">
                Roll Width (ft)<span className="adm-req">*</span>
              </span>
              <input
                type="number"
                min="0.1"
                step="0.1"
                className="adm-input"
                value={form.roll_width_ft}
                onChange={(e) => setForm((prev) => ({ ...prev, roll_width_ft: e.target.value }))}
              />
            </label>
          </div>
          <label className="adm-field">
            <span className="adm-field-label">Description</span>
            <textarea
              className="adm-textarea"
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
            />
            <span>Active fabric</span>
          </label>
        </form>
      </Modal>

      {/* General Fabric Images Modal (Max 4) */}
      <Modal
        open={Boolean(imgFabric)}
        title={imgFabric ? `General Images — ${imgFabric.name}` : 'Fabric Images'}
        size="lg"
        onClose={() => !uploadingImg && setImgFabric(null)}
      >
        <input
          ref={replaceImgRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && replaceImgTargetRef.current) {
              handleUploadGeneralImage(file, replaceImgTargetRef.current);
            }
          }}
        />
        <div className="adm-form">
          <div className="adm-field-hint">
            Uploaded {generalImages.length} / 4 general images (separate from per-color textures).
          </div>
          {generalImages.length < 4 && (
            <ImageUploader
              uploading={uploadingImg}
              onSelectFile={(f) => handleUploadGeneralImage(f, null)}
            />
          )}
          {generalImages.length === 0 ? (
            <EmptyState
              icon={ImageIcon}
              title="No general images yet"
              description="Upload up to 4 fabric showcase photos."
            />
          ) : (
            <div className="adm-image-grid">
              {generalImages.map((img) => (
                <div
                  key={img.id}
                  className={img.is_primary ? 'adm-image-card primary' : 'adm-image-card'}
                >
                  <img src={resolveMediaUrl(img.image_url)} alt="Fabric" />
                  <div className="adm-image-meta">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      {img.is_primary ? (
                        <StatusBadge status="primary" tone="accent" label="Primary" />
                      ) : (
                        <span>Order #{img.display_order}</span>
                      )}
                      <span>{formatBytes(img.size_bytes)}</span>
                    </div>
                    <div className="adm-image-actions">
                      <button
                        type="button"
                        className="adm-icon-btn"
                        disabled={uploadingImg}
                        title="Replace image"
                        onClick={() => {
                          replaceImgTargetRef.current = img.id;
                          replaceImgRef.current?.click();
                        }}
                      >
                        <RefreshCw size={13} />
                      </button>
                      <button
                        type="button"
                        className="adm-icon-btn danger"
                        disabled={imgBusyId === img.id}
                        title="Delete image"
                        onClick={() => handleDeleteGeneralImage(img.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Colors & Independent Texture Uploads Modal */}
      <Modal
        open={Boolean(colorFabric)}
        title={colorFabric ? `Colors & Textures — ${colorFabric.name}` : 'Fabric Colors'}
        size="lg"
        onClose={() => !texUploadingId && setColorFabric(null)}
      >
        <input
          ref={texInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && texTargetColorRef.current) {
              handleUploadColorTexture(texTargetColorRef.current, file);
            }
          }}
        />
        <div className="adm-form">
          <form className="adm-section-box" onSubmit={handleSaveColor}>
            <div className="adm-section-head">
              <h4>{editingColorId ? 'Edit Color Variant' : 'Add Color Variant'}</h4>
              {editingColorId && (
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  onClick={() => {
                    setEditingColorId(null);
                    setColorForm(EMPTY_COLOR_FORM);
                  }}
                >
                  Cancel Edit
                </button>
              )}
            </div>
            {colorError && <span className="adm-field-error">{colorError}</span>}
            <div
              className="adm-inline-row"
              style={{ gridTemplateColumns: '1.3fr 1.1fr 0.6fr auto' }}
            >
              <label className="adm-field">
                <span className="adm-field-hint">Color Name</span>
                <input
                  type="text"
                  className="adm-input"
                  placeholder="Crimson"
                  value={colorForm.color_name}
                  onChange={(e) =>
                    setColorForm((prev) => ({ ...prev, color_name: e.target.value }))
                  }
                />
              </label>

              <label className="adm-field">
                <span className="adm-field-hint">Hex Color</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    type="color"
                    value={
                      /^#[0-9A-Fa-f]{6}$/.test(colorForm.hex_color)
                        ? colorForm.hex_color
                        : '#990022'
                    }
                    onChange={(e) =>
                      setColorForm((prev) => ({
                        ...prev,
                        hex_color: e.target.value.toUpperCase(),
                      }))
                    }
                    style={{
                      width: 38,
                      height: 36,
                      padding: 2,
                      borderRadius: 6,
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      cursor: 'pointer',
                    }}
                  />
                  <input
                    type="text"
                    className="adm-input"
                    value={colorForm.hex_color}
                    onChange={(e) =>
                      setColorForm((prev) => ({ ...prev, hex_color: e.target.value }))
                    }
                    placeholder="#990022"
                  />
                </div>
              </label>

              <label className="adm-field">
                <span className="adm-field-hint">Order</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="adm-input"
                  value={colorForm.display_order}
                  onChange={(e) =>
                    setColorForm((prev) => ({ ...prev, display_order: e.target.value }))
                  }
                />
              </label>

              <button type="submit" className="adm-btn adm-btn-primary" disabled={colorSaving}>
                {colorSaving ? 'Saving...' : editingColorId ? 'Update' : 'Add'}
              </button>
            </div>
          </form>

          {colors.length === 0 ? (
            <EmptyState
              icon={Palette}
              title="No colors added yet"
              description="Add colors above, then upload an independent WebP texture for each swatch."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {colors.map((c) => (
                <div key={c.id} className="adm-color-card">
                  {c.texture_image_url ? (
                    <img
                      src={resolveMediaUrl(c.texture_image_url)}
                      alt={`${c.color_name} texture`}
                      className="adm-color-tex"
                    />
                  ) : (
                    <div
                      className="adm-color-tex"
                      style={{
                        backgroundColor: c.hex_color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title="No texture uploaded yet"
                    />
                  )}

                  <div style={{ minWidth: 0 }}>
                    <div className="adm-swatch-row">
                      <span className="adm-swatch" style={{ backgroundColor: c.hex_color }} />
                      <strong style={{ fontSize: '0.95rem' }}>{c.color_name}</strong>
                      <span
                        style={{
                          fontFamily: 'ui-monospace, monospace',
                          fontSize: '0.78rem',
                          color: 'var(--muted)',
                        }}
                      >
                        {c.hex_color}
                      </span>
                    </div>
                    <div className="adm-field-hint" style={{ marginTop: 4 }}>
                      Order #{c.display_order} ·{' '}
                      {c.texture_image_url ? 'WebP texture uploaded' : 'No texture uploaded'}
                    </div>
                  </div>

                  <div className="adm-row-actions">
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      disabled={texUploadingId === c.id}
                      onClick={() => {
                        texTargetColorRef.current = c.id;
                        texInputRef.current?.click();
                      }}
                    >
                      <Upload size={13} />
                      {texUploadingId === c.id
                        ? 'Uploading...'
                        : c.texture_image_url
                        ? 'Replace Texture'
                        : 'Upload Texture'}
                    </button>
                    <button
                      type="button"
                      className="adm-icon-btn"
                      title="Edit color"
                      onClick={() => {
                        setEditingColorId(c.id);
                        setColorForm({
                          color_name: c.color_name,
                          hex_color: c.hex_color,
                          display_order: String(c.display_order ?? 0),
                        });
                      }}
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      className="adm-icon-btn danger"
                      title="Delete color"
                      onClick={() => handleDeleteColor(c.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Archive Fabric"
        message={`Archive "${deleteTarget?.name}"? It will be soft-deleted from active catalogs.`}
        confirmLabel="Archive"
        danger
        busy={deleting}
        onConfirm={handleDeleteFabric}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
