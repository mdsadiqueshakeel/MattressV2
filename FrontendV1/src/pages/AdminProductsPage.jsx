import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Edit3,
  Image as ImageIcon,
  ImagePlus,
  Package,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { productService } from '../services/admin/productService.js';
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
  formatDate,
  formatINR,
  paiseToRupeesInput,
  resolveMediaUrl,
  rupeesToPaise,
  slugify,
} from '../lib/format.js';

const EMPTY_FORM = {
  name: '',
  slug: '',
  category: '',
  short_description: '',
  description: '',
  actual_price: '',
  discounted_price: '',
  stock_quantity: '0',
  is_active: true,
  is_featured: false,
  specs: [],
};

function specsToArray(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  return Object.entries(obj).map(([key, value]) => ({
    key,
    value: typeof value === 'string' ? value : JSON.stringify(value),
  }));
}

function arrayToSpecs(rows) {
  const out = {};
  rows.forEach(({ key, value }) => {
    const k = String(key || '').trim();
    if (k) out[k] = String(value ?? '').trim();
  });
  return out;
}

export default function AdminProductsPage() {
  const apiOpts = useAdminApiOpts();
  const toast = useToast();

  const [data, setData] = useState({ items: [], page: 1, per_page: 12, total: 0, total_pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [featuredFilter, setFeaturedFilter] = useState('');
  const [featuringId, setFeaturingId] = useState(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);

  const [imgProduct, setImgProduct] = useState(null);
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

  const loadProducts = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const res = await productService.list(
          {
            page,
            per_page: 12,
            search: search || undefined,
            category: categoryFilter.trim() || undefined,
            is_active: statusFilter === '' ? undefined : statusFilter === 'active',
            is_featured: featuredFilter === '' ? undefined : featuredFilter === 'featured',
          },
          { ...apiOpts, signal }
        );
        setData(res);
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setError(err.message || 'Failed to load products.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [apiOpts, page, search, categoryFilter, statusFilter, featuredFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadProducts(controller.signal);
    return () => controller.abort();
  }, [loadProducts]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
    setSlugTouched(false);
    setFormOpen(true);
  }

  function openEdit(product) {
    setEditing(product);
    setForm({
      name: product.name || '',
      slug: product.slug || '',
      category: product.category || '',
      short_description: product.short_description || '',
      description: product.description || '',
      actual_price: paiseToRupeesInput(product.actual_price_minor),
      discounted_price: paiseToRupeesInput(product.discounted_price_minor),
      stock_quantity: String(product.stock_quantity ?? 0),
      is_active: Boolean(product.is_active),
      is_featured: Boolean(product.is_featured),
      specs: specsToArray(product.specifications),
    });
    setFormErrors({});
    setSlugTouched(true);
    setFormOpen(true);
  }

  function validateForm() {
    const errs = {};
    if (form.name.trim().length < 2) errs.name = 'Name must be at least 2 characters.';
    if (!form.category.trim()) errs.category = 'Category is required.';

    const actualMinor = rupeesToPaise(form.actual_price);
    if (actualMinor === null || Number.isNaN(actualMinor)) {
      errs.actual_price = 'Enter a valid non-negative MRP price.';
    }

    const discMinor = rupeesToPaise(form.discounted_price);
    if (Number.isNaN(discMinor)) {
      errs.discounted_price = 'Enter a valid non-negative selling price.';
    } else if (
      discMinor !== null &&
      actualMinor !== null &&
      !Number.isNaN(actualMinor) &&
      discMinor > actualMinor
    ) {
      errs.discounted_price = 'Selling price cannot exceed MRP.';
    }

    const stock = Number(form.stock_quantity);
    if (!Number.isInteger(stock) || stock < 0) {
      errs.stock_quantity = 'Stock must be a non-negative whole number.';
    }

    setFormErrors(errs);
    return Object.keys(errs).length === 0 ? { actualMinor, discMinor, stock } : null;
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    const parsed = validateForm();
    if (!parsed) return;

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        slug: form.slug.trim() || slugify(form.name),
        category: form.category.trim(),
        short_description: form.short_description.trim() || '',
        description: form.description.trim() || '',
        actual_price_minor: parsed.actualMinor,
        discounted_price_minor: parsed.discMinor !== null ? parsed.discMinor : undefined,
        stock_quantity: parsed.stock,
        is_active: form.is_active,
        is_featured: form.is_featured,
        specifications: arrayToSpecs(form.specs),
      };

      if (editing) {
        if (parsed.discMinor === null) payload.clear_discount = true;
        await productService.update(editing.id, payload, apiOpts);
        toast.success('Product updated successfully.');
      } else {
        await productService.create(payload, apiOpts);
        toast.success('Product created successfully.');
      }

      setFormOpen(false);
      await loadProducts();
    } catch (err) {
      toast.error(err.message || 'Could not save product.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleFeatured(product) {
    setFeaturingId(product.id);
    try {
      const nextValue = !product.is_featured;
      const updated = await productService.toggleFeatured(product.id, nextValue, apiOpts);
      setData((prev) => ({
        ...prev,
        items: prev.items.map((p) => (p.id === product.id ? updated : p)),
      }));
      toast.success(
        nextValue
          ? `"${product.name}" is now Featured on Home.`
          : `"${product.name}" removed from Featured.`
      );
    } catch (err) {
      toast.error(err.message || 'Could not update featured status.');
    } finally {
      setFeaturingId(null);
    }
  }

  async function handleDeleteProduct() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await productService.remove(deleteTarget.id, apiOpts);
      toast.success('Product archived successfully.');
      setDeleteTarget(null);
      await loadProducts();
    } catch (err) {
      toast.error(err.message || 'Could not archive product.');
    } finally {
      setDeleting(false);
    }
  }

  async function refreshImageModal(productId) {
    const fresh = await productService.get(productId, apiOpts);
    setImgProduct(fresh);
    setData((prev) => ({
      ...prev,
      items: prev.items.map((p) => (p.id === productId ? fresh : p)),
    }));
  }

  async function handleUploadImage(file, replaceId = null) {
    if (!imgProduct) return;
    setUploadingImg(true);
    try {
      await productService.uploadImage(
        imgProduct.id,
        file,
        replaceId ? { replace_image_id: replaceId } : {},
        apiOpts
      );
      toast.success(replaceId ? 'Image replaced (WebP optimized).' : 'Image uploaded (WebP optimized).');
      await refreshImageModal(imgProduct.id);
    } catch (err) {
      toast.error(err.message || 'Image upload failed.');
    } finally {
      setUploadingImg(false);
    }
  }

  async function handleSetPrimary(imageId) {
    if (!imgProduct) return;
    setImgBusyId(imageId);
    try {
      await productService.updateImage(imgProduct.id, imageId, { is_primary: true }, apiOpts);
      toast.success('Primary image updated.');
      await refreshImageModal(imgProduct.id);
    } catch (err) {
      toast.error(err.message || 'Could not update primary image.');
    } finally {
      setImgBusyId(null);
    }
  }

  async function handleDeleteImage(imageId) {
    if (!imgProduct) return;
    setImgBusyId(imageId);
    try {
      await productService.deleteImage(imgProduct.id, imageId, apiOpts);
      toast.success('Image deleted.');
      await refreshImageModal(imgProduct.id);
    } catch (err) {
      toast.error(err.message || 'Could not delete image.');
    } finally {
      setImgBusyId(null);
    }
  }

  const productImages = imgProduct?.images || [];

  return (
    <>
      <AdminPageHeader
        title="Products"
        subtitle="Manage catalog items, pricing (INR), stock, and up to 4 WebP images per product."
        actions={
          <button type="button" className="adm-btn adm-btn-primary" onClick={openCreate}>
            <Plus size={16} /> Add Product
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => loadProducts()} />

      <div className="adm-panel">
        <div className="adm-toolbar">
          <div className="adm-search-wrap">
            <Search size={15} className="adm-search-icon" />
            <input
              type="text"
              className="adm-input"
              placeholder="Search by name or slug..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <input
            type="text"
            className="adm-input"
            style={{ width: 170 }}
            placeholder="Category filter..."
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value);
            }}
          />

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

          <select
            className="adm-select"
            value={featuredFilter}
            onChange={(e) => {
              setPage(1);
              setFeaturedFilter(e.target.value);
            }}
          >
            <option value="">All Featured</option>
            <option value="featured">Featured Only</option>
            <option value="standard">Not Featured</option>
          </select>

          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            onClick={() => loadProducts()}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={8} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No products found"
            description="Create your first product or adjust your search/filter criteria."
            action={
              <button type="button" className="adm-btn adm-btn-primary" onClick={openCreate}>
                <Plus size={15} /> Add Product
              </button>
            }
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>MRP</th>
                  <th>Selling Price</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((product) => {
                  const primaryImg =
                    product.images?.find((i) => i.is_primary) || product.images?.[0];
                  return (
                    <tr key={product.id}>
                      <td>
                        <div className="adm-item-cell">
                          {primaryImg ? (
                            <img
                              src={resolveMediaUrl(primaryImg.image_url)}
                              alt={product.name}
                              className="adm-thumb"
                            />
                          ) : (
                            <div className="adm-thumb-placeholder">
                              <ImageIcon size={16} />
                            </div>
                          )}
                          <div>
                            <div className="adm-cell-primary" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span>{product.name}</span>
                              {product.is_featured && (
                                <StatusBadge status="featured" tone="accent" label="Featured" />
                              )}
                            </div>
                            <span className="adm-cell-sub">{product.slug}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={product.category} tone="neutral" label={product.category} />
                      </td>
                      <td className="adm-cell-num">{formatINR(product.actual_price_minor)}</td>
                      <td className="adm-cell-num adm-cell-primary">
                        {formatINR(product.selling_price_minor)}
                      </td>
                      <td className="adm-cell-num">
                        <StatusBadge
                          status={product.stock_quantity > 0 ? 'in_stock' : 'out'}
                          tone={product.stock_quantity > 0 ? 'success' : 'danger'}
                          label={`${product.stock_quantity}`}
                        />
                      </td>
                      <td>
                        <StatusBadge
                          status={product.is_active ? 'active' : 'inactive'}
                          label={product.is_active ? 'Active' : 'Inactive'}
                        />
                      </td>
                      <td className="adm-cell-num">{formatDate(product.created_at)}</td>
                      <td>
                        <div className="adm-row-actions">
                          <button
                            type="button"
                            className={`adm-btn adm-btn-sm ${
                              product.is_featured ? 'adm-btn-primary' : 'adm-btn-secondary'
                            }`}
                            disabled={featuringId === product.id}
                            title={
                              product.is_featured
                                ? 'Remove from Featured'
                                : 'Mark as Featured on Home'
                            }
                            onClick={() => handleToggleFeatured(product)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <Star
                              size={13}
                              fill={product.is_featured ? 'currentColor' : 'none'}
                            />
                            <span>{product.is_featured ? 'Unfeature' : 'Feature'}</span>
                          </button>
                          <button
                            type="button"
                            className="adm-icon-btn"
                            title="Manage images"
                            onClick={() => setImgProduct(product)}
                          >
                            <ImagePlus size={15} />
                          </button>
                          <button
                            type="button"
                            className="adm-icon-btn"
                            title="Edit product"
                            onClick={() => openEdit(product)}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="adm-icon-btn danger"
                            title="Archive product"
                            onClick={() => setDeleteTarget(product)}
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

      <Modal
        open={formOpen}
        title={editing ? 'Edit Product' : 'Add Product'}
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
              form="product-form"
              className="adm-btn adm-btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Product'}
            </button>
          </>
        }
      >
        <form id="product-form" className="adm-form" onSubmit={handleSaveProduct}>
          <div className="adm-form-grid">
            <label className="adm-field">
              <span className="adm-field-label">
                Product Name<span className="adm-req">*</span>
              </span>
              <input
                type="text"
                className="adm-input"
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    name,
                    slug: slugTouched ? prev.slug : slugify(name),
                  }));
                }}
                placeholder="Cloud Ortho Pro"
              />
              {formErrors.name && <span className="adm-field-error">{formErrors.name}</span>}
            </label>

            <label className="adm-field">
              <span className="adm-field-label">Slug (URL identifier)</span>
              <input
                type="text"
                className="adm-input"
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setForm((prev) => ({ ...prev, slug: e.target.value }));
                }}
                placeholder="cloud-ortho-pro"
              />
            </label>

            <label className="adm-field">
              <span className="adm-field-label">
                Category<span className="adm-req">*</span>
              </span>
              <input
                type="text"
                className="adm-input"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                placeholder="ortho / hybrid / latex"
              />
              {formErrors.category && <span className="adm-field-error">{formErrors.category}</span>}
            </label>

            <label className="adm-field">
              <span className="adm-field-label">Stock Quantity</span>
              <input
                type="number"
                min="0"
                step="1"
                className="adm-input"
                value={form.stock_quantity}
                onChange={(e) => setForm((prev) => ({ ...prev, stock_quantity: e.target.value }))}
              />
              {formErrors.stock_quantity && (
                <span className="adm-field-error">{formErrors.stock_quantity}</span>
              )}
            </label>

            <label className="adm-field">
              <span className="adm-field-label">
                Actual / MRP Price (₹)<span className="adm-req">*</span>
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                className="adm-input"
                value={form.actual_price}
                onChange={(e) => setForm((prev) => ({ ...prev, actual_price: e.target.value }))}
                placeholder="15000"
              />
              {formErrors.actual_price && (
                <span className="adm-field-error">{formErrors.actual_price}</span>
              )}
            </label>

            <label className="adm-field">
              <span className="adm-field-label">Discounted / Selling Price (₹)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                className="adm-input"
                value={form.discounted_price}
                onChange={(e) => setForm((prev) => ({ ...prev, discounted_price: e.target.value }))}
                placeholder="Leave blank to use MRP"
              />
              {formErrors.discounted_price && (
                <span className="adm-field-error">{formErrors.discounted_price}</span>
              )}
            </label>
          </div>

          <label className="adm-field">
            <span className="adm-field-label">Short Description</span>
            <input
              type="text"
              className="adm-input"
              value={form.short_description}
              onChange={(e) => setForm((prev) => ({ ...prev, short_description: e.target.value }))}
              placeholder="Concise one-line tagline"
            />
          </label>

          <label className="adm-field">
            <span className="adm-field-label">Full Description</span>
            <textarea
              className="adm-textarea"
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Detailed construction, feel, and warranty details..."
            />
          </label>

          <div className="adm-section-box">
            <div className="adm-section-head">
              <h4>Specifications</h4>
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                onClick={() =>
                  setForm((prev) => ({ ...prev, specs: [...prev.specs, { key: '', value: '' }] }))
                }
              >
                <Plus size={13} /> Add Field
              </button>
            </div>
            {form.specs.length === 0 ? (
              <span className="adm-field-hint">
                Optional key-value specs (e.g. Warranty: 10 Years, Firmness: Medium-Firm).
              </span>
            ) : (
              form.specs.map((row, idx) => (
                <div
                  key={idx}
                  className="adm-inline-row"
                  style={{ gridTemplateColumns: '1fr 1fr auto' }}
                >
                  <input
                    type="text"
                    className="adm-input"
                    placeholder="Key"
                    value={row.key}
                    onChange={(e) => {
                      const next = [...form.specs];
                      next[idx] = { ...next[idx], key: e.target.value };
                      setForm((prev) => ({ ...prev, specs: next }));
                    }}
                  />
                  <input
                    type="text"
                    className="adm-input"
                    placeholder="Value"
                    value={row.value}
                    onChange={(e) => {
                      const next = [...form.specs];
                      next[idx] = { ...next[idx], value: e.target.value };
                      setForm((prev) => ({ ...prev, specs: next }));
                    }}
                  />
                  <button
                    type="button"
                    className="adm-icon-btn danger"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        specs: prev.specs.filter((_, i) => i !== idx),
                      }))
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
            />
            <span>Active (visible in catalog)</span>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.is_featured}
              onChange={(e) => setForm((prev) => ({ ...prev, is_featured: e.target.checked }))}
            />
            <span>Featured (highlight on Home page)</span>
          </label>
        </form>
      </Modal>

      <Modal
        open={Boolean(imgProduct)}
        title={imgProduct ? `Images — ${imgProduct.name}` : 'Product Images'}
        size="lg"
        onClose={() => !uploadingImg && setImgProduct(null)}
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
            Uploaded {productImages.length} / 4 images (1 primary + up to 3 additional). Backend
            converts all uploads to compressed WebP.
          </div>

          {productImages.length < 4 && (
            <ImageUploader uploading={uploadingImg} onSelectFile={(f) => handleUploadImage(f, null)} />
          )}

          {productImages.length === 0 ? (
            <EmptyState
              icon={ImageIcon}
              title="No images uploaded"
              description="Upload up to 4 product images above."
            />
          ) : (
            <div className="adm-image-grid">
              {productImages.map((img) => (
                <div
                  key={img.id}
                  className={img.is_primary ? 'adm-image-card primary' : 'adm-image-card'}
                >
                  <img src={resolveMediaUrl(img.image_url)} alt="Product" />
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
                      {!img.is_primary && (
                        <button
                          type="button"
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          disabled={imgBusyId === img.id}
                          onClick={() => handleSetPrimary(img.id)}
                          title="Set as primary"
                        >
                          <Star size={12} /> Primary
                        </button>
                      )}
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
        title="Archive Product"
        message={`Archive "${deleteTarget?.name}"? It will be soft-deleted so existing order history stays intact.`}
        confirmLabel="Archive"
        danger
        busy={deleting}
        onConfirm={handleDeleteProduct}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
