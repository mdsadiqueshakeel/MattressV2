"use client";

import { useCallback, useEffect, useState } from "react";
import { ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { adminApi } from "@/lib/services";
import { useApp, useAuth } from "@/components/providers";
import { PRICING_STRATEGY_LABELS } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import type { FoamDetail, PaginatedResponse } from "@/lib/types";

export default function AdminFoamTab() {
  const { accessToken, logout } = useAuth();
  const { notify } = useApp();

  const [data, setData] = useState<PaginatedResponse<FoamDetail>>({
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
  const [editing, setEditing] = useState<FoamDetail | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Comfort");
  const [description, setDescription] = useState("");
  const [lenFt, setLenFt] = useState("6.5");
  const [widFt, setWidFt] = useState("5");
  const [strategy, setStrategy] = useState("density_range");
  const [thicknessCsv, setThicknessCsv] = useState("25, 50, 75, 100");
  const [isActive, setIsActive] = useState(true);
  const [rangesJson, setRangesJson] = useState("[]");
  const [densityPricesJson, setDensityPricesJson] = useState("[]");
  const [thicknessPricesJson, setThicknessPricesJson] = useState("[]");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [imageModal, setImageModal] = useState<FoamDetail | null>(null);
  const [imgBusy, setImgBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminApi.listFoam(
        { page, per_page: 12, search: search.trim() || undefined },
        { token: accessToken, onUnauthorized: logout },
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load foam materials.");
    } finally {
      setLoading(false);
    }
  }, [page, search, accessToken, logout]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setName("");
    setCategory("Comfort");
    setDescription("");
    setLenFt("6.5");
    setWidFt("5");
    setStrategy("density_range");
    setThicknessCsv("25, 50, 75, 100");
    setIsActive(true);
    setRangesJson("[]");
    setDensityPricesJson("[]");
    setThicknessPricesJson("[]");
    setFormError("");
    setModalOpen(true);
  }

  function openEdit(f: FoamDetail) {
    setEditing(f);
    setName(f.name);
    setCategory(f.category);
    setDescription(f.description || "");
    setLenFt(String(f.base_sheet_length_ft));
    setWidFt(String(f.base_sheet_width_ft));
    setStrategy(f.pricing_strategy);
    setThicknessCsv((f.available_thickness_mm || []).join(", "));
    setIsActive(f.is_active);
    setRangesJson(
      JSON.stringify(
        (f.density_ranges || []).map((r) => ({
          range_name: r.range_name,
          min_density: r.min_density,
          max_density: r.max_density,
          price_per_mm_minor: r.price_per_mm_minor,
        })),
        null,
        2,
      ),
    );
    setDensityPricesJson(
      JSON.stringify(
        (f.density_prices || []).map((d) => ({
          density: d.density,
          price_per_mm_minor: d.price_per_mm_minor,
        })),
        null,
        2,
      ),
    );
    setThicknessPricesJson(
      JSON.stringify(
        (f.thickness_prices || []).map((t) => ({
          thickness_mm: t.thickness_mm,
          fixed_price_minor: t.fixed_price_minor,
        })),
        null,
        2,
      ),
    );
    setFormError("");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    let density_ranges;
    let density_prices;
    let thickness_prices;
    try {
      density_ranges = JSON.parse(rangesJson || "[]");
      density_prices = JSON.parse(densityPricesJson || "[]");
      thickness_prices = JSON.parse(thicknessPricesJson || "[]");
    } catch {
      setFormError("One of the pricing JSON fields contains invalid JSON.");
      return;
    }

    const available_thickness_mm = thicknessCsv
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);

    const payload = {
      name: name.trim(),
      category: category.trim(),
      description: description.trim() || null,
      base_sheet_length_ft: Number(lenFt) || 6.5,
      base_sheet_width_ft: Number(widFt) || 5,
      pricing_strategy: strategy,
      available_thickness_mm,
      density_ranges,
      density_prices,
      thickness_prices,
      is_active: isActive,
    };

    setSaving(true);
    try {
      if (editing) {
        await adminApi.updateFoam(editing.id, payload, { token: accessToken, onUnauthorized: logout });
        notify("Foam material updated.", "success");
      } else {
        await adminApi.createFoam(payload, { token: accessToken, onUnauthorized: logout });
        notify("Foam material created.", "success");
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save foam material.");
    } finally {
      setSaving(false);
    }
  }

  async function refreshImages(id: string) {
    const fresh = await adminApi.getFoam(id, { token: accessToken, onUnauthorized: logout });
    setImageModal((cur) => (cur && cur.id === id ? fresh : cur));
    await load();
  }

  return (
    <div>
      <div className="diy-page-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="eyebrow">RAW MATERIALS</div>
          <h1 style={{ fontSize: 30 }}>Foam materials ({data.total})</h1>
        </div>
        <button type="button" className="diy-btn diy-btn-primary diy-btn-sm" onClick={openCreate}>
          <Plus size={15} /> Add foam
        </button>
      </div>

      <div className="diy-toolbar">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search foam…"
        />
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="diy-skeleton" style={{ height: 240 }} />
      ) : (
        <div className="diy-table-wrap">
          <table className="diy-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                <th>Strategy</th>
                <th>Thicknesses (mm)</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((f) => (
                <tr key={f.id}>
                  <td>
                    <strong>{f.name}</strong>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>
                      {f.base_sheet_length_ft}×{f.base_sheet_width_ft} ft
                    </div>
                  </td>
                  <td>{f.category}</td>
                  <td>{PRICING_STRATEGY_LABELS[f.pricing_strategy] || f.pricing_strategy}</td>
                  <td>{(f.available_thickness_mm || []).join(", ") || "—"}</td>
                  <td>
                    <span className={`diy-badge ${f.is_active ? "diy-badge-ok" : "diy-badge-err"}`}>
                      {f.is_active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <div className="diy-btn-row">
                      <button type="button" className="diy-btn diy-btn-sm" onClick={() => setImageModal(f)}>
                        <ImagePlus size={13} />
                      </button>
                      <button type="button" className="diy-btn diy-btn-sm" onClick={() => openEdit(f)}>
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="diy-btn diy-btn-danger diy-btn-sm"
                        onClick={async () => {
                          if (!window.confirm(`Delete foam "${f.name}"?`)) return;
                          try {
                            await adminApi.deleteFoam(f.id, { token: accessToken, onUnauthorized: logout });
                            notify("Foam deleted.", "info");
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
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="diy-modal-backdrop" role="dialog" aria-modal="true">
          <div className="diy-modal">
            <div className="diy-modal-head">
              <h2>{editing ? `Edit ${editing.name}` : "New foam material"}</h2>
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
                  <input value={name} onChange={(e) => setName(e.target.value)} required />
                </div>
                <div className="diy-field">
                  <label>Category</label>
                  <input value={category} onChange={(e) => setCategory(e.target.value)} required />
                </div>
                <div className="diy-field">
                  <label>Base sheet length (ft)</label>
                  <input type="number" step="0.01" value={lenFt} onChange={(e) => setLenFt(e.target.value)} />
                </div>
                <div className="diy-field">
                  <label>Base sheet width (ft)</label>
                  <input type="number" step="0.01" value={widFt} onChange={(e) => setWidFt(e.target.value)} />
                </div>
                <div className="diy-field">
                  <label>Pricing strategy</label>
                  <select value={strategy} onChange={(e) => setStrategy(e.target.value)}>
                    <option value="density_range">Density Range</option>
                    <option value="per_density">Per-Density</option>
                    <option value="fixed_thickness">Fixed by Thickness</option>
                  </select>
                </div>
                <div className="diy-field">
                  <label>Available thicknesses (mm, comma-separated)</label>
                  <input value={thicknessCsv} onChange={(e) => setThicknessCsv(e.target.value)} />
                </div>
              </div>
              <div className="diy-field">
                <label>Description</label>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>

              {strategy === "density_range" && (
                <div className="diy-field">
                  <label>Density ranges JSON</label>
                  <textarea className="diy-code-editor" value={rangesJson} onChange={(e) => setRangesJson(e.target.value)} />
                </div>
              )}
              {strategy === "per_density" && (
                <div className="diy-field">
                  <label>Per-density prices JSON</label>
                  <textarea
                    className="diy-code-editor"
                    value={densityPricesJson}
                    onChange={(e) => setDensityPricesJson(e.target.value)}
                  />
                </div>
              )}
              {strategy === "fixed_thickness" && (
                <div className="diy-field">
                  <label>Fixed thickness prices JSON</label>
                  <textarea
                    className="diy-code-editor"
                    value={thicknessPricesJson}
                    onChange={(e) => setThicknessPricesJson(e.target.value)}
                  />
                </div>
              )}

              <label className="diy-inline-check" style={{ marginBottom: 14 }}>
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Active
              </label>

              <div className="diy-btn-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="diy-btn" disabled={saving} onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="diy-btn diy-btn-primary" disabled={saving}>
                  {saving ? "Saving…" : "Save foam"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {imageModal && (
        <div className="diy-modal-backdrop" role="dialog" aria-modal="true">
          <div className="diy-modal">
            <div className="diy-modal-head">
              <h2>Textures &amp; Images · {imageModal.name}</h2>
              <button type="button" className="diy-btn diy-btn-sm" disabled={imgBusy} onClick={() => setImageModal(null)}>
                <X size={15} />
              </button>
            </div>
            <label className="diy-btn diy-btn-primary diy-btn-sm" style={{ cursor: imgBusy ? "not-allowed" : "pointer" }}>
              <ImagePlus size={14} /> {imgBusy ? "Uploading…" : "Upload texture/image"}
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
                    await adminApi.uploadFoamImage(
                      imageModal.id,
                      file,
                      { is_primary: imageModal.images.length === 0 },
                      { token: accessToken, onUnauthorized: logout },
                    );
                    notify("Foam image uploaded.", "success");
                    await refreshImages(imageModal.id);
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
                  <button
                    type="button"
                    className="diy-btn diy-btn-danger diy-btn-sm"
                    disabled={imgBusy}
                    onClick={async () => {
                      setImgBusy(true);
                      try {
                        await adminApi.deleteFoamImage(imageModal.id, img.id, {
                          token: accessToken,
                          onUnauthorized: logout,
                        });
                        await refreshImages(imageModal.id);
                      } catch (err) {
                        notify(err instanceof Error ? err.message : "Delete failed.", "error");
                      } finally {
                        setImgBusy(false);
                      }
                    }}
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
