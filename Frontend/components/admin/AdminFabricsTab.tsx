"use client";

import { useCallback, useEffect, useState } from "react";
import { ImagePlus, Palette, Pencil, Plus, Trash2, X } from "lucide-react";
import { adminApi } from "@/lib/services";
import { useApp, useAuth } from "@/components/providers";
import { formatMoney, paiseToRupeesInput, rupeesToPaise } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import type { FabricDetail, PaginatedResponse } from "@/lib/types";

export default function AdminFabricsTab() {
  const { accessToken, logout } = useAuth();
  const { notify } = useApp();

  const [data, setData] = useState<PaginatedResponse<FabricDetail>>({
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
  const [editing, setEditing] = useState<FabricDetail | null>(null);
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [description, setDescription] = useState("");
  const [pricePerMeter, setPricePerMeter] = useState("");
  const [rollWidthFt, setRollWidthFt] = useState("7");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [colorModal, setColorModal] = useState<FabricDetail | null>(null);
  const [editingColorId, setEditingColorId] = useState<string | null>(null);
  const [colorName, setColorName] = useState("");
  const [hexColor, setHexColor] = useState("#E9DFD0");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminApi.listFabrics(
        { page, per_page: 12, search: search.trim() || undefined },
        { token: accessToken, onUnauthorized: logout },
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load fabrics.");
    } finally {
      setLoading(false);
    }
  }, [page, search, accessToken, logout]);

  useEffect(() => {
    void load();
  }, [load]);

  async function refreshSingle(id: string) {
    const fresh = await adminApi.getFabric(id, { token: accessToken, onUnauthorized: logout });
    setColorModal((cur) => (cur && cur.id === id ? fresh : cur));
    await load();
  }

  function openCreate() {
    setEditing(null);
    setName("");
    setBrand("");
    setDescription("");
    setPricePerMeter("");
    setRollWidthFt("7");
    setIsActive(true);
    setFormError("");
    setModalOpen(true);
  }

  function openEdit(f: FabricDetail) {
    setEditing(f);
    setName(f.name);
    setBrand(f.brand || "");
    setDescription(f.description || "");
    setPricePerMeter(paiseToRupeesInput(f.price_per_meter_minor));
    setRollWidthFt(String(f.roll_width_ft));
    setIsActive(f.is_active);
    setFormError("");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const paise = rupeesToPaise(pricePerMeter);
    if (!name.trim() || paise === null || Number.isNaN(paise) || paise <= 0) {
      setFormError("Enter a valid fabric name and price per metre.");
      return;
    }
    const payload = {
      name: name.trim(),
      brand: brand.trim() || null,
      description: description.trim() || null,
      price_per_meter_minor: paise,
      roll_width_ft: Number(rollWidthFt) || 7,
      is_active: isActive,
    };
    setSaving(true);
    try {
      if (editing) {
        await adminApi.updateFabric(editing.id, payload, { token: accessToken, onUnauthorized: logout });
        notify("Fabric updated.", "success");
      } else {
        await adminApi.createFabric(payload, { token: accessToken, onUnauthorized: logout });
        notify("Fabric created.", "success");
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save fabric.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveColor(e: React.FormEvent) {
    e.preventDefault();
    if (!colorModal || !colorName.trim()) return;
    setBusy(true);
    try {
      if (editingColorId) {
        await adminApi.updateFabricColor(
          colorModal.id,
          editingColorId,
          { color_name: colorName.trim(), hex_color: hexColor.trim().toUpperCase() },
          { token: accessToken, onUnauthorized: logout },
        );
        notify("Color updated.", "success");
      } else {
        await adminApi.createFabricColor(
          colorModal.id,
          { color_name: colorName.trim(), hex_color: hexColor.trim().toUpperCase() },
          { token: accessToken, onUnauthorized: logout },
        );
        notify("Color added.", "success");
      }
      setEditingColorId(null);
      setColorName("");
      await refreshSingle(colorModal.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save color.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="diy-page-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="eyebrow">UPHOLSTERY</div>
          <h1 style={{ fontSize: 30 }}>Fabrics ({data.total})</h1>
        </div>
        <button type="button" className="diy-btn diy-btn-primary diy-btn-sm" onClick={openCreate}>
          <Plus size={15} /> Add fabric
        </button>
      </div>

      <div className="diy-toolbar">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search fabrics…"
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
                <th>Fabric</th>
                <th>Price / m</th>
                <th>Roll width</th>
                <th>Colors</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((f) => (
                <tr key={f.id}>
                  <td>
                    <strong>{f.name}</strong>
                    {f.brand && <div style={{ fontSize: 12, color: "var(--muted)" }}>{f.brand}</div>}
                  </td>
                  <td>{formatMoney(f.price_per_meter_minor, f.currency)}</td>
                  <td>{f.roll_width_ft} ft</td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {(f.colors || []).map((c) => (
                        <span
                          key={c.id}
                          className="diy-swatch-dot"
                          title={c.color_name}
                          style={{ background: c.hex_color, width: 18, height: 18 }}
                        />
                      ))}
                    </div>
                  </td>
                  <td>
                    <span className={`diy-badge ${f.is_active ? "diy-badge-ok" : "diy-badge-err"}`}>
                      {f.is_active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <div className="diy-btn-row">
                      <button
                        type="button"
                        className="diy-btn diy-btn-sm"
                        onClick={() => {
                          setColorModal(f);
                          setEditingColorId(null);
                          setColorName("");
                        }}
                      >
                        <Palette size={13} /> Colors &amp; Media
                      </button>
                      <button type="button" className="diy-btn diy-btn-sm" onClick={() => openEdit(f)}>
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="diy-btn diy-btn-danger diy-btn-sm"
                        onClick={async () => {
                          if (!window.confirm(`Delete fabric "${f.name}"?`)) return;
                          try {
                            await adminApi.deleteFabric(f.id, { token: accessToken, onUnauthorized: logout });
                            notify("Fabric deleted.", "info");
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
              <h2>{editing ? `Edit ${editing.name}` : "New fabric"}</h2>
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
                  <label>Brand</label>
                  <input value={brand} onChange={(e) => setBrand(e.target.value)} />
                </div>
                <div className="diy-field">
                  <label>Price per metre (INR)</label>
                  <input type="number" step="0.01" min={0} value={pricePerMeter} onChange={(e) => setPricePerMeter(e.target.value)} required />
                </div>
                <div className="diy-field">
                  <label>Roll width (ft)</label>
                  <input type="number" step="0.01" min={0} value={rollWidthFt} onChange={(e) => setRollWidthFt(e.target.value)} required />
                </div>
              </div>
              <div className="diy-field">
                <label>Description</label>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <label className="diy-inline-check" style={{ marginBottom: 14 }}>
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Active
              </label>
              <div className="diy-btn-row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="diy-btn" disabled={saving} onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="diy-btn diy-btn-primary" disabled={saving}>
                  {saving ? "Saving…" : "Save fabric"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {colorModal && (
        <div className="diy-modal-backdrop" role="dialog" aria-modal="true">
          <div className="diy-modal">
            <div className="diy-modal-head">
              <h2>Colors &amp; Media · {colorModal.name}</h2>
              <button type="button" className="diy-btn diy-btn-sm" disabled={busy} onClick={() => setColorModal(null)}>
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSaveColor} style={{ display: "grid", gridTemplateColumns: "1fr 120px auto", gap: 8, marginBottom: 16 }}>
              <input
                placeholder="Color name (e.g. Natural Ivory)"
                value={colorName}
                onChange={(e) => setColorName(e.target.value)}
                required
                style={{ padding: "8px 10px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
              />
              <input
                placeholder="#E9DFD0"
                value={hexColor}
                onChange={(e) => setHexColor(e.target.value)}
                required
                style={{ padding: "8px 10px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--paper)", color: "var(--ink)" }}
              />
              <button type="submit" className="diy-btn diy-btn-primary diy-btn-sm" disabled={busy}>
                {editingColorId ? "Update" : "Add color"}
              </button>
            </form>

            <div style={{ display: "grid", gap: 8, marginBottom: 18 }}>
              {(colorModal.colors || []).map((c) => (
                <div
                  key={c.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: 10,
                    border: "1px solid var(--line)",
                    borderRadius: 12,
                    background: "var(--paper)",
                  }}
                >
                  <span className="diy-swatch-dot" style={{ background: c.hex_color }} />
                  {c.texture_image_url && (
                    <img
                      src={resolveMediaUrl(c.texture_image_url)}
                      alt=""
                      style={{ width: 28, height: 28, borderRadius: 6, objectFit: "cover" }}
                    />
                  )}
                  <div style={{ flex: 1 }}>
                    <strong>{c.color_name}</strong>{" "}
                    <small style={{ color: "var(--muted)" }}>{c.hex_color}</small>
                  </div>
                  <label className="diy-btn diy-btn-sm" style={{ cursor: busy ? "not-allowed" : "pointer" }}>
                    <ImagePlus size={12} /> Texture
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
                          await adminApi.uploadFabricColorTexture(colorModal.id, c.id, file, {
                            token: accessToken,
                            onUnauthorized: logout,
                          });
                          notify("Texture uploaded.", "success");
                          await refreshSingle(colorModal.id);
                        } catch (err) {
                          notify(err instanceof Error ? err.message : "Upload failed.", "error");
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="diy-btn diy-btn-sm"
                    onClick={() => {
                      setEditingColorId(c.id);
                      setColorName(c.color_name);
                      setHexColor(c.hex_color);
                    }}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    className="diy-btn diy-btn-danger diy-btn-sm"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await adminApi.deleteFabricColor(colorModal.id, c.id, {
                          token: accessToken,
                          onUnauthorized: logout,
                        });
                        if (editingColorId === c.id) {
                          setEditingColorId(null);
                          setColorName("");
                        }
                        await refreshSingle(colorModal.id);
                      } catch (err) {
                        notify(err instanceof Error ? err.message : "Delete failed.", "error");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>

            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14 }}>
              <label className="diy-btn diy-btn-sm" style={{ cursor: busy ? "not-allowed" : "pointer" }}>
                <ImagePlus size={13} /> Upload fabric photo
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
                      await adminApi.uploadFabricImage(
                        colorModal.id,
                        file,
                        { is_primary: colorModal.images.length === 0 },
                        { token: accessToken, onUnauthorized: logout },
                      );
                      await refreshSingle(colorModal.id);
                    } catch (err) {
                      notify(err instanceof Error ? err.message : "Upload failed.", "error");
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </label>
              <div className="diy-img-grid">
                {colorModal.images.map((img) => (
                  <div key={img.id} className="diy-img-tile">
                    <img src={resolveMediaUrl(img.image_url)} alt="" />
                    <button
                      type="button"
                      className="diy-btn diy-btn-danger diy-btn-sm"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await adminApi.deleteFabricImage(colorModal.id, img.id, {
                            token: accessToken,
                            onUnauthorized: logout,
                          });
                          await refreshSingle(colorModal.id);
                        } catch (err) {
                          notify(err instanceof Error ? err.message : "Delete failed.", "error");
                        } finally {
                          setBusy(false);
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
        </div>
      )}
    </div>
  );
}
