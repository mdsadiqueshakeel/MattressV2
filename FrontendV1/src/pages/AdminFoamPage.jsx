import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Edit3,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { foamService } from '../services/admin/foamService.js';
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
  PRICING_STRATEGY_LABELS,
  formatBytes,
  paiseToRupeesInput,
  resolveMediaUrl,
  rupeesToPaise,
} from '../lib/format.js';

const EMPTY_FORM = {
  name: '',
  category: '',
  description: '',
  base_sheet_length_ft: '6',
  base_sheet_width_ft: '3',
  pricing_strategy: 'density_range',
  available_thickness_mm: [],
  density_ranges: [],
  density_prices: [],
  thickness_prices: [],
  is_active: true,
};

function hasOverlap(ranges) {
  const sorted = [...ranges].sort((a, b) => a.min_density - b.min_density);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].min_density < sorted[i - 1].max_density) {
      return `Range "${sorted[i].range_name}" overlaps with "${sorted[i - 1].range_name}".`;
    }
  }
  return null;
}

export default function AdminFoamPage() {
  const apiOpts = useAdminApiOpts();
  const toast = useToast();

  const [data, setData] = useState({ items: [], page: 1, per_page: 12, total: 0, total_pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [strategyFilter, setStrategyFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [thicknessInput, setThicknessInput] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [imgFoam, setImgFoam] = useState(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [imgBusyId, setImgBusyId] = useState(null);
  const replaceInputRef = useRef(null);
  const replaceTargetRef = useRef(null);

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

  const loadFoam = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const res = await foamService.list(
          {
            page,
            per_page: 12,
            search: search || undefined,
            pricing_strategy: strategyFilter || undefined,
            is_active: statusFilter === '' ? undefined : statusFilter === 'active',
          },
          { ...apiOpts, signal }
        );
        setData(res);
      } catch (err) {
        if (err?.name !== 'AbortError') setError(err.message || 'Failed to load foam materials.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [apiOpts, page, search, strategyFilter, statusFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadFoam(controller.signal);
    return () => controller.abort();
  }, [loadFoam]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setThicknessInput('');
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(foam) {
    setEditing(foam);
    setForm({
      name: foam.name || '',
      category: foam.category || '',
      description: foam.description || '',
      base_sheet_length_ft: String(foam.base_sheet_length_ft ?? 6),
      base_sheet_width_ft: String(foam.base_sheet_width_ft ?? 3),
      pricing_strategy: foam.pricing_strategy || 'density_range',
      available_thickness_mm: [...(foam.available_thickness_mm || [])],
      density_ranges: (foam.density_ranges || []).map((r) => ({
        range_name: r.range_name,
        min_density: String(r.min_density),
        max_density: String(r.max_density),
        price_per_mm: paiseToRupeesInput(r.price_per_mm_minor),
      })),
      density_prices: (foam.density_prices || []).map((p) => ({
        density: String(p.density),
        price_per_mm: paiseToRupeesInput(p.price_per_mm_minor),
      })),
      thickness_prices: (foam.thickness_prices || []).map((p) => ({
        thickness_mm: String(p.thickness_mm),
        fixed_price: paiseToRupeesInput(p.fixed_price_minor),
      })),
      is_active: Boolean(foam.is_active),
    });
    setThicknessInput('');
    setFormError('');
    setFormOpen(true);
  }

  function addThickness() {
    const val = Number(thicknessInput);
    if (!Number.isInteger(val) || val <= 0) {
      setFormError('Thickness must be a positive whole number in mm.');
      return;
    }
    setFormError('');
    setForm((prev) => ({
      ...prev,
      available_thickness_mm: prev.available_thickness_mm.includes(val)
        ? prev.available_thickness_mm
        : [...prev.available_thickness_mm, val].sort((a, b) => a - b),
    }));
    setThicknessInput('');
  }

  async function handleSave(e) {
    e.preventDefault();
    setFormError('');

    if (form.name.trim().length < 2) {
      setFormError('Foam name must be at least 2 characters.');
      return;
    }
    if (!form.category.trim()) {
      setFormError('Category code is required (e.g. MEMORY, REBOND).');
      return;
    }
    const len = Number(form.base_sheet_length_ft);
    const wid = Number(form.base_sheet_width_ft);
    if (!Number.isFinite(len) || len <= 0 || !Number.isFinite(wid) || wid <= 0) {
      setFormError('Base sheet length and width must be positive numbers.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      category: form.category.trim().toUpperCase(),
      description: form.description.trim() || '',
      base_sheet_length_ft: len,
      base_sheet_width_ft: wid,
      pricing_strategy: form.pricing_strategy,
      available_thickness_mm: form.available_thickness_mm,
      is_active: form.is_active,
    };

    if (form.pricing_strategy === 'density_range') {
      const parsedRanges = [];
      for (const r of form.density_ranges) {
        const minD = Number(r.min_density);
        const maxD = Number(r.max_density);
        const priceMinor = rupeesToPaise(r.price_per_mm);
        if (!r.range_name.trim()) {
          setFormError('Every density range must have a name.');
          return;
        }
        if (!Number.isFinite(minD) || !Number.isFinite(maxD) || minD < 0 || maxD <= minD) {
          setFormError(`Invalid bounds for range "${r.range_name}": require 0 <= min < max.`);
          return;
        }
        if (priceMinor === null || Number.isNaN(priceMinor)) {
          setFormError(`Enter a valid non-negative price/mm for range "${r.range_name}".`);
          return;
        }
        parsedRanges.push({
          range_name: r.range_name.trim(),
          min_density: minD,
          max_density: maxD,
          price_per_mm_minor: priceMinor,
        });
      }
      const overlap = hasOverlap(parsedRanges);
      if (overlap) {
        setFormError(overlap);
        return;
      }
      payload.density_ranges = parsedRanges;
      payload.density_prices = [];
      payload.thickness_prices = [];
    } else if (form.pricing_strategy === 'per_density') {
      const parsedPrices = [];
      for (const p of form.density_prices) {
        const d = Number(p.density);
        const priceMinor = rupeesToPaise(p.price_per_mm);
        if (!Number.isFinite(d) || d <= 0) {
          setFormError('Density must be a positive number.');
          return;
        }
        if (priceMinor === null || Number.isNaN(priceMinor)) {
          setFormError('Enter a valid non-negative price per mm.');
          return;
        }
        parsedPrices.push({ density: d, price_per_mm_minor: priceMinor });
      }
      payload.density_prices = parsedPrices;
      payload.density_ranges = [];
      payload.thickness_prices = [];
    } else if (form.pricing_strategy === 'fixed_thickness') {
      const parsedFixed = [];
      for (const p of form.thickness_prices) {
        const mm = Number(p.thickness_mm);
        const priceMinor = rupeesToPaise(p.fixed_price);
        if (!Number.isInteger(mm) || mm <= 0) {
          setFormError('Thickness must be a positive integer in mm.');
          return;
        }
        if (priceMinor === null || Number.isNaN(priceMinor)) {
          setFormError('Enter a valid non-negative fixed price.');
          return;
        }
        parsedFixed.push({ thickness_mm: mm, fixed_price_minor: priceMinor });
      }
      payload.thickness_prices = parsedFixed;
      payload.density_ranges = [];
      payload.density_prices = [];
    }

    setSaving(true);
    try {
      if (editing) {
        await foamService.update(editing.id, payload, apiOpts);
        toast.success('Foam material updated.');
      } else {
        await foamService.create(payload, apiOpts);
        toast.success('Foam material created.');
      }
      setFormOpen(false);
      await loadFoam();
    } catch (err) {
      setFormError(err.message || 'Could not save foam material.');
      toast.error(err.message || 'Could not save foam material.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteFoam() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await foamService.remove(deleteTarget.id, apiOpts);
      toast.success('Foam material archived.');
      setDeleteTarget(null);
      await loadFoam();
    } catch (err) {
      toast.error(err.message || 'Could not archive foam material.');
    } finally {
      setDeleting(false);
    }
  }

  async function refreshImageModal(foamId) {
    const fresh = await foamService.get(foamId, apiOpts);
    setImgFoam(fresh);
    setData((prev) => ({
      ...prev,
      items: prev.items.map((f) => (f.id === foamId ? fresh : f)),
    }));
  }

  async function handleUploadImage(file, replaceId = null) {
    if (!imgFoam) return;
    setUploadingImg(true);
    try {
      await foamService.uploadImage(
        imgFoam.id,
        file,
        replaceId ? { replace_image_id: replaceId } : {},
        apiOpts
      );
      toast.success(replaceId ? 'Foam image replaced.' : 'Foam image uploaded (WebP).');
      await refreshImageModal(imgFoam.id);
    } catch (err) {
      toast.error(err.message || 'Upload failed.');
    } finally {
      setUploadingImg(false);
    }
  }

  async function handleDeleteImage(imageId) {
    if (!imgFoam) return;
    setImgBusyId(imageId);
    try {
      await foamService.deleteImage(imgFoam.id, imageId, apiOpts);
      toast.success('Foam image deleted.');
      await refreshImageModal(imgFoam.id);
    } catch (err) {
      toast.error(err.message || 'Delete failed.');
    } finally {
      setImgBusyId(null);
    }
  }

  const foamImages = imgFoam?.images || [];

  return (
    <>
      <AdminPageHeader
        title="Foam Materials"
        subtitle="Configure foam categories, sheet dimensions, thickness options, and pricing strategies."
        actions={
          <button type="button" className="adm-btn adm-btn-primary" onClick={openCreate}>
            <Plus size={16} /> Add Foam
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => loadFoam()} />

      <div className="adm-panel">
        <div className="adm-toolbar">
          <div className="adm-search-wrap">
            <Search size={15} className="adm-search-icon" />
            <input
              type="text"
              className="adm-input"
              placeholder="Search foam name..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <select
            className="adm-select"
            value={strategyFilter}
            onChange={(e) => {
              setPage(1);
              setStrategyFilter(e.target.value);
            }}
          >
            <option value="">All Pricing Strategies</option>
            <option value="density_range">Density Range</option>
            <option value="per_density">Per Density</option>
            <option value="fixed_thickness">Fixed Thickness</option>
          </select>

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
            onClick={() => loadFoam()}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {loading ? (
          <TableSkeleton rows={5} cols={7} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No foam materials found"
            description="Add memory foam, latex, or rebond materials with dynamic pricing rules."
            action={
              <button type="button" className="adm-btn adm-btn-primary" onClick={openCreate}>
                <Plus size={15} /> Add Foam
              </button>
            }
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Material</th>
                  <th>Category</th>
                  <th>Sheet Size (ft)</th>
                  <th>Pricing Method</th>
                  <th>Thicknesses (mm)</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((foam) => (
                  <tr key={foam.id}>
                    <td>
                      <div className="adm-item-cell">
                        {foam.texture_image_url ? (
                          <img
                            src={resolveMediaUrl(foam.texture_image_url)}
                            alt={foam.name}
                            className="adm-thumb"
                          />
                        ) : (
                          <div className="adm-thumb-placeholder">
                            <ImageIcon size={16} />
                          </div>
                        )}
                        <div>
                          <div className="adm-cell-primary">{foam.name}</div>
                          <span className="adm-cell-sub">
                            {foam.images?.length || 0} / 4 images
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={foam.category} tone="neutral" label={foam.category} />
                    </td>
                    <td className="adm-cell-num">
                      {foam.base_sheet_length_ft} × {foam.base_sheet_width_ft} ft
                    </td>
                    <td>
                      <StatusBadge
                        status={foam.pricing_strategy}
                        tone="accent"
                        label={PRICING_STRATEGY_LABELS[foam.pricing_strategy] || foam.pricing_strategy}
                      />
                    </td>
                    <td className="adm-cell-num">
                      {foam.available_thickness_mm?.length
                        ? foam.available_thickness_mm.join(', ')
                        : '—'}
                    </td>
                    <td>
                      <StatusBadge
                        status={foam.is_active ? 'active' : 'inactive'}
                        label={foam.is_active ? 'Active' : 'Inactive'}
                      />
                    </td>
                    <td>
                      <div className="adm-row-actions">
                        <button
                          type="button"
                          className="adm-icon-btn"
                          title="Manage foam texture & images"
                          onClick={() => setImgFoam(foam)}
                        >
                          <ImagePlus size={15} />
                        </button>
                        <button
                          type="button"
                          className="adm-icon-btn"
                          title="Edit foam"
                          onClick={() => openEdit(foam)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="adm-icon-btn danger"
                          title="Archive foam"
                          onClick={() => setDeleteTarget(foam)}
                        >
                          <Archive size={15} />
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

      {/* Add / Edit Foam Modal */}
      <Modal
        open={formOpen}
        title={editing ? 'Edit Foam Material' : 'Add Foam Material'}
        size="lg"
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
              form="foam-form"
              className="adm-btn adm-btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Foam'}
            </button>
          </>
        }
      >
        <form id="foam-form" className="adm-form" onSubmit={handleSave}>
          {formError && <div className="adm-error-box">{formError}</div>}

          <div className="adm-form-grid">
            <label className="adm-field">
              <span className="adm-field-label">
                Foam Name<span className="adm-req">*</span>
              </span>
              <input
                type="text"
                className="adm-input"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="High Resilience Rebond"
              />
            </label>

            <label className="adm-field">
              <span className="adm-field-label">
                Category Code<span className="adm-req">*</span>
              </span>
              <input
                type="text"
                className="adm-input"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                placeholder="MEMORY / REBOND / LATEX"
              />
            </label>

            <label className="adm-field">
              <span className="adm-field-label">Base Sheet Length (ft)</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                className="adm-input"
                value={form.base_sheet_length_ft}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, base_sheet_length_ft: e.target.value }))
                }
              />
            </label>

            <label className="adm-field">
              <span className="adm-field-label">Base Sheet Width (ft)</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                className="adm-input"
                value={form.base_sheet_width_ft}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, base_sheet_width_ft: e.target.value }))
                }
              />
            </label>
          </div>

          <label className="adm-field">
            <span className="adm-field-label">Description</span>
            <textarea
              className="adm-textarea"
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Feel, breathability, ideal layer usage..."
            />
          </label>

          {/* Thickness Options */}
          <div className="adm-section-box">
            <div className="adm-section-head">
              <h4>Available Thickness Options (mm)</h4>
            </div>
            <div className="adm-inline-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <input
                type="number"
                min="1"
                step="1"
                className="adm-input"
                placeholder="Enter thickness in mm (e.g. 25, 50, 75)"
                value={thicknessInput}
                onChange={(e) => setThicknessInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addThickness();
                  }
                }}
              />
              <button type="button" className="adm-btn adm-btn-secondary" onClick={addThickness}>
                <Plus size={14} /> Add
              </button>
            </div>
            {form.available_thickness_mm.length > 0 && (
              <div className="adm-chips">
                {form.available_thickness_mm.map((mm) => (
                  <span key={mm} className="adm-chip">
                    {mm} mm
                    <button
                      type="button"
                      aria-label={`Remove ${mm} mm`}
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          available_thickness_mm: prev.available_thickness_mm.filter((v) => v !== mm),
                        }))
                      }
                    >
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Pricing Strategy Selector */}
          <label className="adm-field">
            <span className="adm-field-label">Pricing Strategy</span>
            <select
              className="adm-select"
              value={form.pricing_strategy}
              onChange={(e) => setForm((prev) => ({ ...prev, pricing_strategy: e.target.value }))}
            >
              <option value="density_range">Density Range Pricing (Soft / Medium / Firm)</option>
              <option value="per_density">Per-Density Pricing</option>
              <option value="fixed_thickness">Fixed Price by Thickness</option>
            </select>
          </label>

          {/* Strategy A: Density Range */}
          {form.pricing_strategy === 'density_range' && (
            <div className="adm-section-box">
              <div className="adm-section-head">
                <h4>Density Ranges (non-overlapping [min, max))</h4>
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      density_ranges: [
                        ...prev.density_ranges,
                        { range_name: '', min_density: '', max_density: '', price_per_mm: '' },
                      ],
                    }))
                  }
                >
                  <Plus size={13} /> Add Range
                </button>
              </div>
              {form.density_ranges.length === 0 ? (
                <span className="adm-field-hint">
                  Optional — add ranges like Soft (60–80), Medium (80–100), Firm (100–120).
                </span>
              ) : (
                form.density_ranges.map((r, idx) => (
                  <div
                    key={idx}
                    className="adm-inline-row"
                    style={{ gridTemplateColumns: '1.2fr 0.8fr 0.8fr 1fr auto' }}
                  >
                    <label className="adm-field">
                      <span className="adm-field-hint">Name</span>
                      <input
                        type="text"
                        className="adm-input"
                        placeholder="Soft"
                        value={r.range_name}
                        onChange={(e) => {
                          const next = [...form.density_ranges];
                          next[idx] = { ...next[idx], range_name: e.target.value };
                          setForm((prev) => ({ ...prev, density_ranges: next }));
                        }}
                      />
                    </label>
                    <label className="adm-field">
                      <span className="adm-field-hint">Min</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className="adm-input"
                        value={r.min_density}
                        onChange={(e) => {
                          const next = [...form.density_ranges];
                          next[idx] = { ...next[idx], min_density: e.target.value };
                          setForm((prev) => ({ ...prev, density_ranges: next }));
                        }}
                      />
                    </label>
                    <label className="adm-field">
                      <span className="adm-field-hint">Max</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className="adm-input"
                        value={r.max_density}
                        onChange={(e) => {
                          const next = [...form.density_ranges];
                          next[idx] = { ...next[idx], max_density: e.target.value };
                          setForm((prev) => ({ ...prev, density_ranges: next }));
                        }}
                      />
                    </label>
                    <label className="adm-field">
                      <span className="adm-field-hint">₹ / mm</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="adm-input"
                        value={r.price_per_mm}
                        onChange={(e) => {
                          const next = [...form.density_ranges];
                          next[idx] = { ...next[idx], price_per_mm: e.target.value };
                          setForm((prev) => ({ ...prev, density_ranges: next }));
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="adm-icon-btn danger"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          density_ranges: prev.density_ranges.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Strategy B: Per Density */}
          {form.pricing_strategy === 'per_density' && (
            <div className="adm-section-box">
              <div className="adm-section-head">
                <h4>Per-Density Pricing</h4>
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      density_prices: [...prev.density_prices, { density: '', price_per_mm: '' }],
                    }))
                  }
                >
                  <Plus size={13} /> Add Density
                </button>
              </div>
              {form.density_prices.length === 0 ? (
                <span className="adm-field-hint">Optional — define exact density prices per mm.</span>
              ) : (
                form.density_prices.map((p, idx) => (
                  <div
                    key={idx}
                    className="adm-inline-row"
                    style={{ gridTemplateColumns: '1fr 1fr auto' }}
                  >
                    <label className="adm-field">
                      <span className="adm-field-hint">Density</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        className="adm-input"
                        value={p.density}
                        onChange={(e) => {
                          const next = [...form.density_prices];
                          next[idx] = { ...next[idx], density: e.target.value };
                          setForm((prev) => ({ ...prev, density_prices: next }));
                        }}
                      />
                    </label>
                    <label className="adm-field">
                      <span className="adm-field-hint">₹ / mm</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="adm-input"
                        value={p.price_per_mm}
                        onChange={(e) => {
                          const next = [...form.density_prices];
                          next[idx] = { ...next[idx], price_per_mm: e.target.value };
                          setForm((prev) => ({ ...prev, density_prices: next }));
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="adm-icon-btn danger"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          density_prices: prev.density_prices.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Strategy C: Fixed by Thickness */}
          {form.pricing_strategy === 'fixed_thickness' && (
            <div className="adm-section-box">
              <div className="adm-section-head">
                <h4>Fixed Price by Thickness</h4>
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      thickness_prices: [
                        ...prev.thickness_prices,
                        { thickness_mm: '', fixed_price: '' },
                      ],
                    }))
                  }
                >
                  <Plus size={13} /> Add Thickness Price
                </button>
              </div>
              {form.thickness_prices.length === 0 ? (
                <span className="adm-field-hint">
                  Optional — define fixed sheet prices for specific thicknesses.
                </span>
              ) : (
                form.thickness_prices.map((p, idx) => (
                  <div
                    key={idx}
                    className="adm-inline-row"
                    style={{ gridTemplateColumns: '1fr 1fr auto' }}
                  >
                    <label className="adm-field">
                      <span className="adm-field-hint">Thickness (mm)</span>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        className="adm-input"
                        value={p.thickness_mm}
                        onChange={(e) => {
                          const next = [...form.thickness_prices];
                          next[idx] = { ...next[idx], thickness_mm: e.target.value };
                          setForm((prev) => ({ ...prev, thickness_prices: next }));
                        }}
                      />
                    </label>
                    <label className="adm-field">
                      <span className="adm-field-hint">Fixed Price (₹)</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="adm-input"
                        value={p.fixed_price}
                        onChange={(e) => {
                          const next = [...form.thickness_prices];
                          next[idx] = { ...next[idx], fixed_price: e.target.value };
                          setForm((prev) => ({ ...prev, thickness_prices: next }));
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="adm-icon-btn danger"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          thickness_prices: prev.thickness_prices.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
            />
            <span>Active material</span>
          </label>
        </form>
      </Modal>

      {/* Foam Images Modal (Max 4 including primary texture) */}
      <Modal
        open={Boolean(imgFoam)}
        title={imgFoam ? `Foam Images — ${imgFoam.name}` : 'Foam Images'}
        size="lg"
        onClose={() => !uploadingImg && setImgFoam(null)}
      >
        <input
          ref={replaceInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && replaceTargetRef.current) {
              handleUploadImage(file, replaceTargetRef.current);
            }
          }}
        />
        <div className="adm-form">
          <div className="adm-field-hint">
            Uploaded {foamImages.length} / 4 images (primary image is automatically used as the
            foam texture URL).
          </div>
          {foamImages.length < 4 && (
            <ImageUploader uploading={uploadingImg} onSelectFile={(f) => handleUploadImage(f, null)} />
          )}
          {foamImages.length === 0 ? (
            <EmptyState
              icon={ImageIcon}
              title="No foam images yet"
              description="Upload a texture image and up to 3 additional photos."
            />
          ) : (
            <div className="adm-image-grid">
              {foamImages.map((img) => (
                <div
                  key={img.id}
                  className={img.is_primary ? 'adm-image-card primary' : 'adm-image-card'}
                >
                  <img src={resolveMediaUrl(img.image_url)} alt="Foam texture" />
                  <div className="adm-image-meta">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      {img.is_primary ? (
                        <StatusBadge status="primary" tone="accent" label="Texture" />
                      ) : (
                        <span>Image #{img.display_order}</span>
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
                          replaceTargetRef.current = img.id;
                          replaceInputRef.current?.click();
                        }}
                      >
                        <RefreshCw size={13} />
                      </button>
                      <button
                        type="button"
                        className="adm-icon-btn danger"
                        disabled={imgBusyId === img.id}
                        title="Delete image"
                        onClick={() => handleDeleteImage(img.id)}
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Archive Foam Material"
        message={`Archive "${deleteTarget?.name}"? It will be soft-deleted from active catalogs.`}
        confirmLabel="Archive"
        danger
        busy={deleting}
        onConfirm={handleDeleteFoam}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
