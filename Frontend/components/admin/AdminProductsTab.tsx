"use client";

import { useCallback, useEffect, useState } from "react";
import { ImagePlus, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { adminApi } from "@/lib/services";
import { useApp, useAuth } from "@/components/providers";
import {
  formatBytes,
  formatMoney,
  getPrimaryImageUrl,
  paiseToRupeesInput,
  rupeesToPaise,
  slugify,
} from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import type { PaginatedResponse, ProductDetail } from "@/lib/types";

interface SpecRow {
  id: string;
  key: string;
  rawValue: string;
}

function specsToRows(specs: Record<string, unknown> | undefined): SpecRow[] {
  if (!specs || typeof specs !== "object" || Array.isArray(specs)) return [];
  return Object.entries(specs)
    .filter(([k]) => k !== "available_sizes")
    .map(([key, val], idx) => ({
      id: `${key}-${idx}`,
      key,
      rawValue: typeof val === "string" ? val : JSON.stringify(val),
    }));
}

function parseTypedSpecValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  if ((trimmed.startsWith("[") && trimmed.endsWith("]")) || (trimmed.startsWith("{") && trimmed.endsWith("}"))) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function sizesToInput(specs: Record<string, unknown> | undefined): string {
  const raw = specs?.available_sizes;
  if (Array.isArray(raw)) return raw.join(", ");
  if (typeof raw === "string") return raw;
  return "";
}

const EMPTY_FORM = {
  name: "",
  slug: "",
  category: "Mattresses",
  short_description: "",
  description: "",
  actual_price: "",
  discounted_price: "",
  currency: "INR",
  stock_quantity: "10",
  is_active: true,
  is_featured: false,
  sizes_csv: "",
};

export default function AdminProductsTab() {
  const { accessToken, logout } = useAuth();
  const { notify } = useApp();

  const [data, setData] = useState<PaginatedResponse<ProductDetail>>({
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
  const [editing, setEditing] = useState<ProductDetail | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [specRows, setSpecRows] = useState<SpecRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [imageModal, setImageModal] = useState<ProductDetail | null>(null);
  const [imgBusy, setImgBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminApi.listProducts(
        { page, per_page: 12, search: search.trim() || undefined },
        { token: accessToken, onUnauthorized: logout },
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load products.");
    } finally {
      setLoading(false);
    }
  }, [page, search, accessToken, logout]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setSpecRows([]);
    setFormError("");
    setModalOpen(true);
  }

  function openEdit(p: ProductDetail) {
    setEditing(p);
    setForm({
      name: p.name,
      slug: p.slug,
      category: p.category,
      short_description: p.short_description || "",
      description: p.description || "",
      actual_price: paiseToRupeesInput(p.actual_price_minor),
      discounted_price: paiseToRupeesInput(p.discounted_price_minor),
      currency: p.currency || "INR",
      stock_quantity: String(p.stock_quantity),
      is_active: p.is_active,
      is_featured: p.is_featured,
      sizes_csv: sizesToInput(p.specifications),
    });
    setSpecRows(specsToRows(p.specifications));
    setFormError("");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const actualPaise = rupeesToPaise(form.actual_price);
    const discountPaise = rupeesToPaise(form.discounted_price);
    if (!form.name.trim() || !form.category.trim()) {
      setFormError("Name and category are required.");
      return;
    }
    if (actualPaise === null || Number.isNaN(actualPaise) || actualPaise <= 0) {
      setFormError("Enter a valid actual price.");
      return;
    }
    if (discountPaise !== null && (Number.isNaN(discountPaise) || discountPaise >= actualPaise)) {
      setFormError("Discounted price must be lower than actual price.");
      return;
    }

    // Preserve typed spec values (arrays, booleans, numbers) rather than stringifying them!
    const specifications: Record<string, unknown> = {};
    for (const row of specRows) {
      const k = row.key.trim();
      if (k) specifications[k] = parseTypedSpecValue(row.rawValue);
    }
    const sizesArr = form.sizes_csv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (sizesArr.length > 0) specifications.available_sizes = sizesArr;

    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      slug: form.slug.trim() || slugify(form.name),
      category: form.category.trim(),
      short_description: form.short_description.trim() || null,
      description: form.description.trim() || null,
      actual_price_minor: actualPaise,
      discounted_price_minor: discountPaise === null ? null : discountPaise,
      currency: form.currency.trim().toUpperCase() || "INR",
      stock_quantity: Math.max(0, parseInt(form.stock_quantity || "0", 10) || 0),
      is_active: form.is_active,
      is_featured: form.is_featured,
      specifications,
    };
    if (editing && discountPaise === null && editing.discounted_price_minor !== null) {
      payload.clear_discount = true;
    }

    setSaving(true);
    try {
      if (editing) {
        await adminApi.updateProduct(editing.id, payload, { token: accessToken, onUnauthorized: logout });
        notify("Product updated.", "success");
      } else {
        await adminApi.createProduct(payload, { token: accessToken, onUnauthorized: logout });
        notify("Product created.", "success");
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save product.");
    } finally {
      setSaving(false);
    }
  }

  async function refreshImageModal(productId: string) {
    const fresh = await adminApi.getProduct(productId, { token: accessToken, onUnauthorized: logout });
    setImageModal((cur) => (cur && cur.id === productId ? fresh : cur));
    await load();
  }

  return (
    <div>
      <div className="diy-page-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="eyebrow">CATALOG</div>
          <h1 style={{ fontSize: 30 }}>Products ({data.total})</h1>
        </div>
        <button type="button" className="diy-btn diy-btn-primary diy-btn-sm" onClick={openCreate}>
          <Plus size={15} /> Add product
        </button>
      </div>

      <div className="diy-toolbar">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search products…"
          aria-label="Search products"
        />
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="diy-skeleton" style={{ height: 280 }} />
      ) : (
        <div className="diy-table-wrap">
          <table className="diy-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Featured</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((p) => {
                const thumb = getPrimaryImageUrl(p);
                return (
                  <tr key={p.id}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {thumb ? (
                          <img src={thumb} alt="" style={{ width: 42, height: 42, borderRadius: 8, objectFit: "cover" }} />
                        ) : (
                          <div style={{ width: 42, height: 42, borderRadius: 8, background: "var(--surface-2)" }} />
                        )}
                        <div>
                          <strong>{p.name}</strong>
                          <div style={{ fontSize: 12, color: "var(--muted)" }}>{p.slug}</div>
                        </div>
                      </div>
                    </td>
                    <td>{p.category}</td>
                    <td>
                      <strong>{formatMoney(p.selling_price_minor, p.currency)}</strong>
                      {p.discounted_price_minor !== null && (
                        <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          <del>{formatMoney(p.actual_price_minor, p.currency)}</del>
                        </div>
                      )}
                    </td>
                    <td>{p.stock_quantity}</td>
                    <td>
                      <span className={`diy-badge ${p.is_active ? "diy-badge-ok" : "diy-badge-err"}`}>
                        {p.is_active ? "Active" : "Hidden"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="diy-btn diy-btn-sm"
                        aria-label="Toggle featured"
                        onClick={async () => {
                          try {
                            await adminApi.toggleFeatured(p.id, !p.is_featured, {
                              token: accessToken,
                              onUnauthorized: logout,
                            });
                            await load();
                          } catch (err) {
                            notify(err instanceof Error ? err.message : "Could not toggle featured.", "error");
                          }
                        }}
                      >
                        <Star size={14} fill={p.is_featured ? "currentColor" : "none"} />
                      </button>
                    </td>
                    <td>
                      <div className="diy-btn-row">
                        <button type="button" className="diy-btn diy-btn-sm" onClick={() => setImageModal(p)}>
                          <ImagePlus size={13} />
                        </button>
                        <button type="button" className="diy-btn diy-btn-sm" onClick={() => openEdit(p)}>
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="diy-btn diy-btn-danger diy-btn-sm"
                          onClick={async () => {
                            if (!window.confirm(`Delete product "${p.name}"?`)) return;
                            try {
                              await adminApi.deleteProduct(p.id, { token: accessToken, onUnauthorized: logout });
                              notify("Product deleted.", "info");
                              await load();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : "Delete failed.", "error");
                            }
                          }}
                        >
                          <Trash2 size={13} />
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

      {data.total_pages > 1 && (
        <div className="diy-pagination">
          <button type="button" className="diy-btn diy-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span>
            Page {data.page} of {data.total_pages}
          </span>
          <button
            type="button"
            className="diy-btn diy-btn-sm"
            disabled={page >= data.total_pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="diy-modal-backdrop" role="dialog" aria-modal="true">
          <div className="diy-modal">
            <div className="diy-modal-head">
              <h2>{editing ? `Edit ${editing.name}` : "New product"}</h2>
              <button type="button" className="diy-btn diy-btn-sm" disabled={saving} onClick={() => setModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            {formError && (
              <div className="diy-alert diy-alert-error" role="alert">
                <span>{formError}</span>
              </div>
            )}
            <form onSubmit={handleSave}>
              <div className="diy-form-grid">
                <div className="diy-field">
                  <label>Name</label>
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                </div>
                <div className="diy-field">
                  <label>Slug</label>
                  <input
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder={slugify(form.name)}
                  />
                </div>
                <div className="diy-field">
                  <label>Category</label>
                  <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} required />
                </div>
                <div className="diy-field">
                  <label>Stock quantity</label>
                  <input
                    type="number"
                    min={0}
                    value={form.stock_quantity}
                    onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
                  />
                </div>
                <div className="diy-field">
                  <label>Actual price ({form.currency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.actual_price}
                    onChange={(e) => setForm({ ...form, actual_price: e.target.value })}
                    required
                  />
                </div>
                <div className="diy-field">
                  <label>Discounted price (optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.discounted_price}
                    onChange={(e) => setForm({ ...form, discounted_price: e.target.value })}
                  />
                </div>
              </div>

              <div className="diy-field">
                <label>Available sizes (comma-separated array)</label>
                <input
                  value={form.sizes_csv}
                  onChange={(e) => setForm({ ...form, sizes_csv: e.target.value })}
                  placeholder="Single, Queen, King"
                />
              </div>

              <div className="diy-field">
                <label>Short description</label>
                <input
                  value={form.short_description}
                  onChange={(e) => setForm({ ...form, short_description: e.target.value })}
                />
              </div>
              <div className="diy-field">
                <label>Description</label>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>

              <div className="diy-btn-row" style={{ marginBottom: 14 }}>
                <label className="diy-inline-check">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  />
                  Active
                </label>
                <label className="diy-inline-check">
                  <input
                    type="checkbox"
                    checked={form.is_featured}
                    onChange={(e) => setForm({ ...form, is_featured: e.target.checked })}
                  />
                  Featured on Home
                </label>
              </div>

              <div className="diy-field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label>Additional specifications (preserves JSON arrays, numbers &amp; booleans)</label>
                  <button
                    type="button"
                    className="diy-btn diy-btn-sm"
                    onClick={() =>
                      setSpecRows((rows) => [...rows, { id: `new-${Date.now()}-${Math.random()}`, key: "", rawValue: "" }])
                    }
                  >
                    + Add spec
                  </button>
                </div>
                {specRows.map((row) => (
                  <div key={row.id} style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr auto", gap: 8, marginTop: 6 }}>
                    <input
                      placeholder="key (e.g. firmness)"
                      value={row.key}
                      onChange={(e) =>
                        setSpecRows((rows) => rows.map((r) => (r.id === row.id ? { ...r, key: e.target.value } : r)))
                      }
                    />
                    <input
                      placeholder='value (e.g. Firm, 8, true, ["a","b"])'
                      value={row.rawValue}
                      onChange={(e) =>
                        setSpecRows((rows) => rows.map((r) => (r.id === row.id ? { ...r, rawValue: e.target.value } : r)))
                      }
                    />
                    <button
                      type="button"
                      className="diy-btn diy-btn-danger diy-btn-sm"
                      onClick={() => setSpecRows((rows) => rows.filter((r) => r.id !== row.id))}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="diy-btn-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="diy-btn" disabled={saving} onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="diy-btn diy-btn-primary" disabled={saving}>
                  {saving ? "Saving…" : editing ? "Save changes" : "Create product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Images Modal */}
      {imageModal && (
        <div className="diy-modal-backdrop" role="dialog" aria-modal="true">
          <div className="diy-modal">
            <div className="diy-modal-head">
              <h2>Images · {imageModal.name}</h2>
              <button type="button" className="diy-btn diy-btn-sm" disabled={imgBusy} onClick={() => setImageModal(null)}>
                <X size={15} />
              </button>
            </div>
            <label className="diy-btn diy-btn-primary diy-btn-sm" style={{ cursor: imgBusy ? "not-allowed" : "pointer" }}>
              <ImagePlus size={14} /> {imgBusy ? "Uploading…" : "Upload image"}
              <input
                type="file"
                accept="image/*"
                hidden
                disabled={imgBusy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setImgBusy(true);
                  try {
                    await adminApi.uploadProductImage(
                      imageModal.id,
                      file,
                      { is_primary: imageModal.images.length === 0 },
                      { token: accessToken, onUnauthorized: logout },
                    );
                    notify("Image uploaded.", "success");
                    await refreshImageModal(imageModal.id);
                  } catch (err) {
                    notify(err instanceof Error ? err.message : "Upload failed.", "error");
                  } finally {
                    setImgBusy(false);
                  }
                }}
              />
            </label>

            <div className="diy-img-grid">
              {imageModal.images.map((img) => (
                <div key={img.id} className="diy-img-tile">
                  <img src={resolveMediaUrl(img.image_url)} alt="" />
                  <small style={{ color: "var(--muted)", fontSize: 11 }}>{formatBytes(img.size_bytes)}</small>
                  <div className="diy-btn-row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="diy-btn diy-btn-sm"
                      disabled={imgBusy || img.is_primary}
                      onClick={async () => {
                        setImgBusy(true);
                        try {
                          await adminApi.updateProductImage(
                            imageModal.id,
                            img.id,
                            { is_primary: true },
                            { token: accessToken, onUnauthorized: logout },
                          );
                          await refreshImageModal(imageModal.id);
                        } catch (err) {
                          notify(err instanceof Error ? err.message : "Failed to set primary.", "error");
                        } finally {
                          setImgBusy(false);
                        }
                      }}
                    >
                      {img.is_primary ? "Primary" : "Set"}
                    </button>
                    <button
                      type="button"
                      className="diy-btn diy-btn-danger diy-btn-sm"
                      disabled={imgBusy}
                      onClick={async () => {
                        setImgBusy(true);
                        try {
                          await adminApi.deleteProductImage(imageModal.id, img.id, {
                            token: accessToken,
                            onUnauthorized: logout,
                          });
                          await refreshImageModal(imageModal.id);
                        } catch (err) {
                          notify(err instanceof Error ? err.message : "Delete failed.", "error");
                        } finally {
                          setImgBusy(false);
                        }
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
