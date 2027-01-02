"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Layers3,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useApp, useAuth, useCart } from "@/components/providers";
import BuildSheet from "@/components/BuildSheet";
import { studioApi } from "@/lib/services";
import { formatMoney } from "@/lib/format";
import type {
  StudioCatalogResponse,
  StudioDesign,
  StudioFoam,
  StudioLayerSpec,
  StudioPolicyRules,
  StudioSnapshot,
} from "@/lib/types";

const StudioCanvas = dynamic(() => import("@/components/StudioCanvas"), {
  ssr: false,
  loading: () => (
    <div className="diy-studio-viewport" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div className="diy-spinner" aria-hidden="true" />
    </div>
  ),
});

const SAVED_DESIGN_KEY = "diy-studio-design-v1";
const UNITS = { in: 25.4, cm: 10, mm: 1 } as const;
type Unit = keyof typeof UNITS;

const FOAM_PALETTE = ["#d4d7ae", "#f3d39f", "#d3bbdf", "#e8ddd3", "#a7cbd5"];
const inRange = (v: number, bounds?: [number, number]) =>
  !bounds || (Number.isInteger(v) && v >= bounds[0] && v <= bounds[1]);

function filterCustomerCatalog(data: StudioCatalogResponse): StudioCatalogResponse {
  const p = data.policy;
  if (!p) return data;
  const foams = data.foams
    .filter((f) => Boolean(p.foams?.[f.id]))
    .map((f) => ({
      ...f,
      options: f.options
        .map((o) => ({
          ...o,
          thicknesses: o.thicknesses.filter((v) => inRange(v, p.foams[f.id]?.thickness_mm)),
        }))
        .filter((o) => o.thicknesses.length > 0),
    }))
    .filter((f) => f.options.length > 0);
  const fabrics = data.fabrics.filter((f) => Boolean(p.fabrics?.[f.fabric_id]) && f.currency === p.currency);
  return { ...data, foams, fabrics };
}

function makeLayer(foam: StudioFoam, preferredMm = 50): StudioLayerSpec | null {
  const opt = foam.options[0];
  if (!opt || opt.thicknesses.length === 0) return null;
  return {
    foam: foam.id,
    option: opt.id,
    mm: opt.thicknesses.includes(preferredMm) ? preferredMm : opt.thicknesses[0],
  };
}

function buildInitialDesign(c: StudioCatalogResponse): StudioDesign {
  const p = c.policy;
  const size = c.sizes.find((s) => /queen/i.test(s.label)) || c.sizes[0];
  const stackFoams =
    p?.stacks
      ?.find((s) => s.every((id) => c.foams.some((f) => f.id === id)))
      ?.map((id) => c.foams.find((f) => f.id === id)!) ||
    c.foams.slice(0, Math.min(3, p?.max_layers || 10));

  const layers = stackFoams.map((f) => makeLayer(f)).filter((x): x is StudioLayerSpec => x !== null);
  const approvedCover = p?.covers?.find((triple) =>
    triple.every((id) => c.fabrics.some((f) => f.id === id)),
  );
  const fallbackFabricId = c.fabrics[0]?.id || "";
  const covers: [string, string, string] = approvedCover
    ? [approvedCover[0], approvedCover[1], approvedCover[2]]
    : [fallbackFabricId, fallbackFabricId, fallbackFabricId];

  return {
    length_mm: size?.length_mm ?? 1981,
    width_mm: size?.width_mm ?? 1524,
    layers,
    covers,
    finish: p?.finishes?.[0]?.name || "",
  };
}

function restoreSavedDesign(c: StudioCatalogResponse, raw: unknown): StudioDesign | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as StudioDesign;
  if (!Array.isArray(d.layers) || d.layers.length === 0 || d.layers.length > 10) return null;
  if (!Array.isArray(d.covers) || d.covers.length !== 3) return null;
  if (!Number.isInteger(d.length_mm) || d.length_mm <= 0) return null;
  if (!Number.isInteger(d.width_mm) || d.width_mm <= 0) return null;
  if (typeof d.finish !== "string") return null;
  if (c.policy?.finishes?.length && !c.policy.finishes.some((f) => f.name === d.finish)) {
    return null;
  }
  const layersValid = d.layers.every((l) => {
    const f = c.foams.find((x) => x.id === l.foam);
    return f?.options.some((o) => o.id === l.option && o.thicknesses.includes(l.mm));
  });
  const coversValid = d.covers.every((id) => typeof id === "string" && id.length > 0 && c.fabrics.some((f) => f.id === id));
  return layersValid && coversValid ? d : null;
}

function validateDesign(d: StudioDesign, p: StudioPolicyRules | null): string {
  if (!p) return "Studio pricing policy is not published yet. Configure it in Admin Workspace → Studio.";
  if (!inRange(d.length_mm, p.length_mm) || !inRange(d.width_mm, p.width_mm)) {
    return `Allowed size: Length ${p.length_mm[0]}–${p.length_mm[1]} mm, Width ${p.width_mm[0]}–${p.width_mm[1]} mm.`;
  }
  if (d.layers.length === 0) return "Add at least one foam layer.";
  if (d.layers.length > p.max_layers) return `Maximum ${p.max_layers} layers allowed.`;
  const height = d.layers.reduce((sum, l) => sum + l.mm, 0);
  if (!inRange(height, p.height_mm)) {
    return `Total height (${height} mm) must be between ${p.height_mm[0]}–${p.height_mm[1]} mm.`;
  }
  if (
    p.stacks.length > 0 &&
    !p.stacks.some(
      (stack) => stack.length === d.layers.length && stack.every((id, i) => id === d.layers[i].foam),
    )
  ) {
    return "Selected layer order is not in the approved stack list.";
  }
  if (d.covers.some((id) => !id)) return "Select a fabric color for Top, Border, and Bottom.";
  if (
    p.covers.length > 0 &&
    !p.covers.some((triple) => triple.every((id, idx) => id === d.covers[idx]))
  ) {
    return "Selected fabric cover combination is not in the approved cover list.";
  }
  if (p.finishes.length > 0 && !p.finishes.some((f) => f.name === d.finish)) {
    return "Please choose an approved finish.";
  }
  return "";
}

export default function StudioPage() {
  const { notify } = useApp();
  const { isAuthenticated } = useAuth();
  const { addStudioToCart } = useCart();
  const router = useRouter();

  const [rawCatalog, setRawCatalog] = useState<StudioCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const [design, setDesign] = useState<StudioDesign | null>(null);
  const [unit, setUnit] = useState<Unit>("in");
  const [selectedLayer, setSelectedLayer] = useState(0);
  const [activeSurface, setActiveSurface] = useState<0 | 1 | 2>(0);
  const [exploded, setExploded] = useState(false);
  const [explosion, setExplosion] = useState(1.1);
  const [cutaway, setCutaway] = useState(false);
  const [view, setView] = useState<"perspective" | "top" | "front" | "side">("perspective");
  const [autoRotate, setAutoRotate] = useState(false);

  const [quote, setQuote] = useState<StudioSnapshot | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [adding, setAdding] = useState(false);
  const [hasBookmark, setHasBookmark] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const catalogSignatureRef = useRef("");

  // Load & gently refresh studio catalog WITHOUT remounting the WebGL canvas.
  useEffect(() => {
    const ctrl = new AbortController();
    async function load() {
      try {
        const fresh = await studioApi.materials({ signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        const sig = JSON.stringify(fresh);
        if (sig !== catalogSignatureRef.current) {
          catalogSignatureRef.current = sig;
          setRawCatalog(fresh);
        }
        setLoadError("");
      } catch (err) {
        if (!ctrl.signal.aborted && !rawCatalog) {
          setLoadError(err instanceof Error ? err.message : "Could not load 3D Studio catalog.");
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    const onVis = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      ctrl.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const catalog = useMemo(() => (rawCatalog ? filterCustomerCatalog(rawCatalog) : null), [rawCatalog]);

  // Initialize design once catalog arrives, trying saved bookmark first.
  useEffect(() => {
    if (!catalog) return;
    try {
      setHasBookmark(Boolean(window.localStorage.getItem(SAVED_DESIGN_KEY)));
    } catch {}
    setDesign((prev) => {
      if (prev) return prev;
      try {
        const savedRaw = window.localStorage.getItem(SAVED_DESIGN_KEY);
        if (savedRaw) {
          const restored = restoreSavedDesign(catalog, JSON.parse(savedRaw));
          if (restored) return restored;
        }
      } catch {}
      return buildInitialDesign(catalog);
    });
  }, [catalog]);

  const validationError = useMemo(() => {
    if (!catalog || !design) return "";
    return validateDesign(design, catalog.policy);
  }, [catalog, design]);

  // Debounced live server quote (260 ms)
  useEffect(() => {
    if (!catalog || !design || !catalog.policy || validationError) {
      setQuote(null);
      setQuoteError("");
      setQuoting(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setQuoting(true);
      setQuoteError("");
      try {
        const nextQuote = await studioApi.quote(design, { signal: ctrl.signal });
        if (!ctrl.signal.aborted) setQuote(nextQuote);
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setQuote(null);
          setQuoteError(err instanceof Error ? err.message : "Could not calculate quote.");
        }
      } finally {
        if (!ctrl.signal.aborted) setQuoting(false);
      }
    }, 260);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [catalog, design, validationError]);

  const updateDesign = useCallback((fn: (prev: StudioDesign) => StudioDesign) => {
    setSavedNotice(false);
    setDesign((prev) => (prev ? fn(prev) : prev));
  }, []);

  const toDisplay = (mm: number) => {
    const raw = mm / UNITS[unit];
    if (unit === "in") {
      const nearest = Math.round(raw);
      if (Math.abs(raw - nearest) <= 0.02) return nearest;
    }
    return Number(raw.toFixed(2));
  };
  const totalHeightMm = design ? design.layers.reduce((sum, l) => sum + l.mm, 0) : 0;

  const layerVisuals = useMemo(() => {
    if (!catalog || !design) return [];
    return design.layers.map((l, idx) => {
      const foam = catalog.foams.find((f) => f.id === l.foam);
      const colorIdx = Math.max(0, catalog.foams.findIndex((f) => f.id === l.foam));
      return {
        key: `${l.foam}-${l.option}-${idx}`,
        mm: l.mm,
        color: FOAM_PALETTE[colorIdx % FOAM_PALETTE.length],
        selected: idx === selectedLayer,
        label: foam?.name || "Layer",
      };
    });
  }, [catalog, design, selectedLayer]);

  const colorHexFor = (id: string | undefined, fallback: string) =>
    catalog?.fabrics.find((f) => f.id === id)?.hex || fallback;

  async function handleAddToBag() {
    if (!quote) return;
    if (!isAuthenticated) {
      try {
        window.localStorage.setItem(SAVED_DESIGN_KEY, JSON.stringify(design));
      } catch {}
      router.push("/account?next=/studio");
      return;
    }
    setAdding(true);
    try {
      const ok = await addStudioToCart(quote);
      if (ok) router.push("/cart");
    } finally {
      setAdding(false);
    }
  }

  function handleSaveBookmark() {
    if (!design) return;
    try {
      window.localStorage.setItem(SAVED_DESIGN_KEY, JSON.stringify(design));
      setHasBookmark(true);
      setSavedNotice(true);
      notify("Build saved in this browser.", "success");
    } catch {
      notify("Could not save design locally.", "error");
    }
  }

  function handleRestoreBookmark() {
    if (!catalog) return;
    try {
      const raw = window.localStorage.getItem(SAVED_DESIGN_KEY);
      if (!raw) return;
      const restored = restoreSavedDesign(catalog, JSON.parse(raw));
      if (!restored) {
        notify("Saved build is incompatible with the current catalog.", "error");
        return;
      }
      setDesign(restored);
      setSavedNotice(false);
      notify("Saved build restored.", "info");
    } catch {
      notify("Could not restore saved build.", "error");
    }
  }

  if (loading) {
    return (
      <section className="diy-page">
        <div className="diy-skeleton" style={{ height: 520 }} />
      </section>
    );
  }

  if (loadError || !catalog || !design) {
    return (
      <section className="diy-state-card">
        <div className="eyebrow">3D STUDIO</div>
        <h1>Unable to load studio materials</h1>
        <p role="alert">{loadError || "Check that the backend API is running and seeded."}</p>
        <div className="diy-btn-row">
          <button type="button" className="diy-btn diy-btn-primary" onClick={() => setAttempt((a) => a + 1)}>
            <RefreshCw size={15} /> Retry
          </button>
          <Link href="/shop" className="diy-btn">
            Browse products
          </Link>
        </div>
      </section>
    );
  }

  const maxLayers = catalog.policy?.max_layers || 10;
  const fixtureBanner = process.env.NEXT_PUBLIC_STUDIO_FIXTURE === "true";

  return (
    <section className="diy-page">
      <div className="diy-page-head">
        <div>
          <div className="eyebrow">INTERACTIVE 3D MATTRESS STUDIO</div>
          <h1>Design your mattress</h1>
          <p>
            Configure real foam layers, fabrics, and exact dimensions with live server-verified pricing.
          </p>
        </div>
        <div className="diy-btn-row">
          {catalog.purchasing ? (
            <span className="diy-badge diy-badge-ok">Custom checkout open</span>
          ) : (
            <span className="diy-badge diy-badge-warn">Preview pricing only</span>
          )}
          {fixtureBanner && <span className="diy-badge diy-badge-info">Fixture Catalog</span>}
        </div>
      </div>

      {!catalog.policy && (
        <div className="diy-alert diy-alert-warn" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            No published studio policy exists yet. An admin can configure and publish it under{" "}
            <Link href="/workspace/admin" className="diy-link">
              Admin Workspace → Studio Policy
            </Link>
            .
          </span>
        </div>
      )}

      {catalog.foams.length === 0 || catalog.fabrics.length === 0 ? (
        <div className="diy-state-card">
          <h2>Studio materials aren&apos;t configured yet</h2>
          <p>
            Populate active foam grades, thicknesses, and fabric colors in Admin Workspace to enable
            the 3D builder.
          </p>
          <Link href="/shop" className="diy-btn diy-btn-primary">
            Browse ready-made mattresses
          </Link>
        </div>
      ) : (
        <div className="diy-studio-grid">
          <div>
            <div className="diy-toolbar" style={{ marginBottom: 10 }}>
              <div className="diy-tabs" style={{ marginBottom: 0 }}>
                {(["perspective", "top", "front", "side"] as const).map((v) => (
                  <button
                    type="button"
                    key={v}
                    className={view === v ? "active" : ""}
                    onClick={() => setView(v)}
                  >
                    {v === "perspective" ? "3D" : v[0].toUpperCase() + v.slice(1)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="diy-btn diy-btn-sm"
                aria-pressed={exploded}
                onClick={() => setExploded((v) => !v)}
              >
                <Layers3 size={14} /> {exploded ? "Assemble" : "Explode"}
              </button>
              <button
                type="button"
                className="diy-btn diy-btn-sm"
                aria-pressed={cutaway}
                onClick={() => setCutaway((v) => !v)}
              >
                <Scissors size={14} /> Cutaway
              </button>
              <button
                type="button"
                className="diy-btn diy-btn-sm"
                aria-pressed={autoRotate}
                onClick={() => setAutoRotate((v) => !v)}
              >
                {autoRotate ? <Pause size={14} /> : <Play size={14} />} Orbit
              </button>
              <button
                type="button"
                className="diy-btn diy-btn-sm"
                onClick={() => {
                  setView("perspective");
                  setExploded(false);
                  setCutaway(false);
                  setAutoRotate(false);
                  setExplosion(1.1);
                }}
              >
                <RotateCcw size={14} /> Reset
              </button>
            </div>

            <StudioCanvas
              lengthMm={design.length_mm}
              widthMm={design.width_mm}
              layers={layerVisuals}
              topColor={colorHexFor(design.covers[0], "#e9dfd0")}
              borderColor={colorHexFor(design.covers[1], "#c6ae91")}
              bottomColor={colorHexFor(design.covers[2], "#e9dfd0")}
              exploded={exploded}
              explosion={explosion}
              cutaway={cutaway}
              view={view}
              autoRotate={autoRotate}
              onSelectLayer={setSelectedLayer}
            />

            {exploded && (
              <div className="diy-card" style={{ marginTop: 12, padding: "12px 16px" }}>
                <label htmlFor="st-exp" style={{ fontSize: 12.5, fontWeight: 600 }}>
                  Layer separation ({explosion.toFixed(1)}×)
                </label>
                <input
                  id="st-exp"
                  type="range"
                  min={0.4}
                  max={2.2}
                  step={0.1}
                  value={explosion}
                  onChange={(e) => setExplosion(Number(e.target.value))}
                  style={{ width: "100%", marginTop: 6 }}
                />
              </div>
            )}

            {quote && <BuildSheet snapshot={quote} />}
          </div>

          <aside style={{ display: "grid", gap: 16 }}>
            {/* 1. Dimensions */}
            <div className="diy-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <h2 style={{ margin: 0, fontFamily: "var(--serif)", fontSize: 20 }}>1. Dimensions</h2>
                <div className="diy-tabs" style={{ marginBottom: 0 }}>
                  {(["in", "cm", "mm"] as const).map((u) => (
                    <button type="button" key={u} className={unit === u ? "active" : ""} onClick={() => setUnit(u)}>
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              {catalog.sizes.length > 0 && (
                <div className="diy-btn-row" style={{ marginBottom: 12 }}>
                  {catalog.sizes.map((s) => (
                    <button
                      type="button"
                      key={`${s.label}-${s.length_mm}x${s.width_mm}`}
                      className={`diy-btn diy-btn-sm ${
                        design.length_mm === s.length_mm && design.width_mm === s.width_mm
                          ? "diy-btn-primary"
                          : ""
                      }`}
                      onClick={() =>
                        updateDesign((prev) => ({
                          ...prev,
                          length_mm: s.length_mm,
                          width_mm: s.width_mm,
                        }))
                      }
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="diy-form-grid">
                <div className="diy-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="st-len">Length ({unit})</label>
                  <input
                    id="st-len"
                    type="number"
                    step={unit === "mm" ? 1 : 0.1}
                    value={toDisplay(design.length_mm)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (!raw.trim()) return;
                      const mm = Math.round(Number(raw) * UNITS[unit]);
                      if (Number.isFinite(mm) && mm > 0) {
                        updateDesign((prev) => ({ ...prev, length_mm: mm }));
                      }
                    }}
                  />
                </div>
                <div className="diy-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="st-wid">Width ({unit})</label>
                  <input
                    id="st-wid"
                    type="number"
                    step={unit === "mm" ? 1 : 0.1}
                    value={toDisplay(design.width_mm)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (!raw.trim()) return;
                      const mm = Math.round(Number(raw) * UNITS[unit]);
                      if (Number.isFinite(mm) && mm > 0) {
                        updateDesign((prev) => ({ ...prev, width_mm: mm }));
                      }
                    }}
                  />
                </div>
              </div>
              <small style={{ color: "var(--muted)", display: "block", marginTop: 8 }}>
                Canonical: {design.length_mm} × {design.width_mm} × {totalHeightMm} mm
              </small>
            </div>

            {/* 2. Foam layers */}
            <div className="diy-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <h2 style={{ margin: 0, fontFamily: "var(--serif)", fontSize: 20 }}>
                  2. Layers ({design.layers.length}/{maxLayers})
                </h2>
                <button
                  type="button"
                  className="diy-btn diy-btn-sm"
                  disabled={design.layers.length >= maxLayers}
                  onClick={() => {
                    const nextLayer = makeLayer(catalog.foams[0]);
                    if (!nextLayer) return;
                    updateDesign((prev) => ({ ...prev, layers: [...prev.layers, nextLayer] }));
                    setSelectedLayer(design.layers.length);
                  }}
                >
                  <Plus size={14} /> Add
                </button>
              </div>

              {design.layers.map((layer, idx) => {
                const foam = catalog.foams.find((f) => f.id === layer.foam) || catalog.foams[0];
                const option = foam?.options.find((o) => o.id === layer.option) || foam?.options[0];
                return (
                  <div
                    key={`${layer.foam}-${idx}`}
                    className={`diy-studio-layer ${selectedLayer === idx ? "selected" : ""}`}
                    onClick={() => setSelectedLayer(idx)}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 8 }}>
                      <strong style={{ fontSize: 13 }}>
                        Layer {idx + 1} · {layer.mm} mm
                        {typeof quote?.layer_prices?.[idx] === "number"
                          ? ` (${formatMoney(quote.layer_prices[idx], quote.currency)})`
                          : ""}
                      </strong>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button
                          type="button"
                          className="diy-btn diy-btn-sm"
                          aria-label="Move layer up"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateDesign((prev) => {
                              const arr = [...prev.layers];
                              [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                              return { ...prev, layers: arr };
                            });
                            setSelectedLayer(idx - 1);
                          }}
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          className="diy-btn diy-btn-sm"
                          aria-label="Move layer down"
                          disabled={idx === design.layers.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateDesign((prev) => {
                              const arr = [...prev.layers];
                              [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                              return { ...prev, layers: arr };
                            });
                            setSelectedLayer(idx + 1);
                          }}
                        >
                          <ArrowDown size={12} />
                        </button>
                        <button
                          type="button"
                          className="diy-btn diy-btn-danger diy-btn-sm"
                          aria-label="Remove layer"
                          disabled={design.layers.length <= 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateDesign((prev) => ({
                              ...prev,
                              layers: prev.layers.filter((_, i) => i !== idx),
                            }));
                            setSelectedLayer((s) => Math.max(0, s - 1));
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    <div className="diy-field" style={{ marginBottom: 6 }}>
                      <select
                        id={`st-foam-${idx}`}
                        name={`layer_${idx}_foam`}
                        aria-label={`Layer ${idx + 1} foam material`}
                        value={layer.foam}
                        onChange={(e) => {
                          const f = catalog.foams.find((x) => x.id === e.target.value);
                          const created = f ? makeLayer(f, layer.mm) : null;
                          if (!created) return;
                          updateDesign((prev) => {
                            const arr = [...prev.layers];
                            arr[idx] = created;
                            return { ...prev, layers: arr };
                          });
                        }}
                      >
                        {catalog.foams.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({f.category})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="diy-form-grid">
                      <select
                        id={`st-grade-${idx}`}
                        name={`layer_${idx}_grade`}
                        aria-label={`Layer ${idx + 1} grade`}
                        style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}
                        value={layer.option}
                        onChange={(e) => {
                          const nextOpt = foam?.options.find((o) => o.id === e.target.value);
                          if (!nextOpt || !nextOpt.thicknesses.length) return;
                          updateDesign((prev) => {
                            const arr = [...prev.layers];
                            arr[idx] = {
                              ...arr[idx],
                              option: nextOpt.id,
                              mm: nextOpt.thicknesses.includes(arr[idx].mm)
                                ? arr[idx].mm
                                : nextOpt.thicknesses[0],
                            };
                            return { ...prev, layers: arr };
                          });
                        }}
                      >
                        {(foam?.options || []).map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>

                      <select
                        id={`st-mm-${idx}`}
                        name={`layer_${idx}_mm`}
                        aria-label={`Layer ${idx + 1} thickness`}
                        style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }}
                        value={layer.mm}
                        onChange={(e) => {
                          const mm = Number(e.target.value);
                          updateDesign((prev) => {
                            const arr = [...prev.layers];
                            arr[idx] = { ...arr[idx], mm };
                            return { ...prev, layers: arr };
                          });
                        }}
                      >
                        {(option?.thicknesses || []).map((mm) => (
                          <option key={mm} value={mm}>
                            {mm} mm
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 3. Cover Fabrics & Finish */}
            <div className="diy-card">
              <h2 style={{ margin: "0 0 10px", fontFamily: "var(--serif)", fontSize: 20 }}>
                3. Upholstery &amp; finish
              </h2>
              <div className="diy-tabs">
                {(["Top", "Border", "Bottom"] as const).map((label, idx) => (
                  <button
                    type="button"
                    key={label}
                    className={activeSurface === idx ? "active" : ""}
                    onClick={() => setActiveSurface(idx as 0 | 1 | 2)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div style={{ display: "grid", gap: 6, maxHeight: 200, overflowY: "auto" }}>
                {catalog.fabrics.map((fab) => {
                  const chosen = design.covers[activeSurface] === fab.id;
                  return (
                    <button
                      type="button"
                      key={fab.id}
                      className={`diy-choice-card ${chosen ? "selected" : ""}`}
                      style={{ marginBottom: 0, padding: "9px 12px", display: "flex", alignItems: "center", gap: 10 }}
                      onClick={() =>
                        updateDesign((prev) => {
                          const nextCovers: [string, string, string] = [...prev.covers] as [string, string, string];
                          nextCovers[activeSurface] = fab.id;
                          return { ...prev, covers: nextCovers };
                        })
                      }
                    >
                      <span className="diy-swatch-dot" style={{ background: fab.hex }} aria-hidden="true" />
                      <span style={{ fontSize: 13 }}>
                        <strong>{fab.color}</strong> · {fab.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              {catalog.policy?.finishes && catalog.policy.finishes.length > 0 && (
                <div className="diy-field" style={{ marginTop: 12, marginBottom: 0 }}>
                  <label htmlFor="st-finish">Quilt / edge finish</label>
                  <select
                    id="st-finish"
                    value={design.finish}
                    onChange={(e) => updateDesign((prev) => ({ ...prev, finish: e.target.value }))}
                  >
                    {catalog.policy.finishes.map((f) => (
                      <option key={f.name} value={f.name}>
                        {f.name} ({f.quilt}
                        {f.piping ? ", piped" : ""})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* 4. Live Quote & Actions */}
            <div className="diy-card">
              <div className="eyebrow">SERVER-VERIFIED QUOTE</div>
              {validationError && (
                <div className="diy-alert diy-alert-warn" style={{ marginTop: 8 }}>
                  <AlertTriangle size={15} aria-hidden="true" />
                  <span>{validationError}</span>
                </div>
              )}
              {quoteError && (
                <div className="diy-alert diy-alert-error" style={{ marginTop: 8 }} role="alert">
                  <span>{quoteError}</span>
                </div>
              )}

              <div style={{ margin: "10px 0 14px" }}>
                {quoting ? (
                  <div style={{ color: "var(--muted)", fontSize: 14 }}>Calculating live quote…</div>
                ) : quote ? (
                  <>
                    <div style={{ fontSize: 30, fontWeight: 800, fontFamily: "var(--display)" }}>
                      {formatMoney(quote.price_minor, quote.currency)}
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                      {quote.selected_size} · Policy {String(quote.version)}
                    </div>
                  </>
                ) : (
                  <div style={{ color: "var(--muted)", fontSize: 13.5 }}>
                    Adjust selections above to fetch a quote.
                  </div>
                )}
              </div>

              <div style={{ display: "grid", gap: 8 }}>
                <button
                  type="button"
                  className="diy-btn diy-btn-primary"
                  style={{ width: "100%" }}
                  disabled={!quote || !catalog.purchasing || adding || quoting}
                  onClick={() => void handleAddToBag()}
                >
                  <ShoppingBag size={16} />
                  {!catalog.purchasing
                    ? "Custom purchases disabled"
                    : !isAuthenticated
                      ? "Sign in to add to bag"
                      : adding
                        ? "Adding…"
                        : "Add custom build to bag"}
                </button>
                <div className="diy-btn-row">
                  <button type="button" className="diy-btn diy-btn-sm" style={{ flex: 1 }} onClick={handleSaveBookmark}>
                    <Save size={14} /> {savedNotice ? "Saved" : "Save build"}
                  </button>
                  {hasBookmark && (
                    <button type="button" className="diy-btn diy-btn-sm" style={{ flex: 1 }} onClick={handleRestoreBookmark}>
                      Restore saved
                    </button>
                  )}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
