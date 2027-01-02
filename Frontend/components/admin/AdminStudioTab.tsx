"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Save } from "lucide-react";
import { adminApi, studioApi } from "@/lib/services";
import { useApp, useAuth } from "@/components/providers";
import type { StudioCatalogResponse, StudioPolicyRules } from "@/lib/types";

export default function AdminStudioTab() {
  const { accessToken, logout } = useAuth();
  const { notify } = useApp();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [purchasing, setPurchasing] = useState(false);
  const [version, setVersion] = useState<number | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [rulesJson, setRulesJson] = useState("{}");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [settings, catalog] = await Promise.all([
        adminApi.getStudio({ token: accessToken, onUnauthorized: logout }),
        studioApi.materials(),
      ]);
      setPurchasing(Boolean(settings.purchasing));
      if (settings.saved) {
        setVersion(settings.saved.version);
        setEnabled(Boolean(settings.saved.enabled));
        setRulesJson(JSON.stringify(settings.saved.rules, null, 2));
      } else {
        setVersion(null);
        setEnabled(false);
        setRulesJson(JSON.stringify(buildStarterPolicy(catalog), null, 2));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load studio policy.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, logout]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    let rules: StudioPolicyRules;
    try {
      rules = JSON.parse(rulesJson) as StudioPolicyRules;
    } catch {
      setError("Policy rules contain invalid JSON.");
      return;
    }
    setSaving(true);
    try {
      const res = await adminApi.saveStudio(
        { version, enabled, rules },
        { token: accessToken, onUnauthorized: logout },
      );
      setVersion(res.version);
      notify(`Studio policy saved (v${res.version}).`, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save policy.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="diy-page-head" style={{ marginBottom: 16 }}>
        <div>
          <div className="eyebrow">3D STUDIO RULES</div>
          <h1 style={{ fontSize: 30 }}>Studio policy</h1>
          <p>
            Optimistic version: <strong>{version !== null ? `v${version}` : "Unpublished"}</strong> · Env flag{" "}
            <code>STUDIO_PURCHASES_ENABLED</code>:{" "}
            <strong>{purchasing ? "true" : "false"}</strong>
          </p>
        </div>
        <button type="button" className="diy-btn diy-btn-sm" onClick={() => void load()}>
          <RefreshCw size={14} /> Reload
        </button>
      </div>

      {error && (
        <div className="diy-alert diy-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="diy-skeleton" style={{ height: 320 }} />
      ) : (
        <form onSubmit={handleSave} className="diy-card">
          <label className="diy-inline-check" style={{ marginBottom: 14 }}>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Publish policy (enables live server quotes)
          </label>
          <div className="diy-field">
            <label htmlFor="studio-policy-json">Policy rules JSON (validated strictly by Backend)</label>
            <textarea
              id="studio-policy-json"
              className="diy-code-editor"
              style={{ minHeight: 420 }}
              value={rulesJson}
              onChange={(e) => setRulesJson(e.target.value)}
            />
          </div>
          <button type="submit" className="diy-btn diy-btn-primary" disabled={saving}>
            <Save size={15} /> {saving ? "Saving…" : "Save studio policy"}
          </button>
        </form>
      )}
    </div>
  );
}

function buildStarterPolicy(catalog: StudioCatalogResponse) {
  const foams: Record<string, unknown> = {};
  for (const f of catalog.foams) {
    const mm = f.options.flatMap((o) => o.thicknesses).filter((n) => Number.isFinite(n));
    foams[f.id] = {
      sku: `FOAM-${f.id.slice(0, 6).toUpperCase()}`,
      firmness: f.category || "Medium",
      thickness_mm: mm.length > 0 ? [Math.min(...mm), Math.max(...mm)] : [25, 100],
      billing: {
        method: "proportional_area",
        rate_minor: null,
        density_x100: null,
        waste_bps: 500,
      },
    };
  }
  const fabrics: Record<string, unknown> = {};
  for (const fab of catalog.fabrics) {
    if (!fabrics[fab.fabric_id]) {
      fabrics[fab.fabric_id] = {
        sku: `FAB-${fab.fabric_id.slice(0, 6).toUpperCase()}`,
        billing: {
          square_metre_rate_minor: null,
          orientation: "lengthwise",
          seam_mm: 20,
          quilt_mm: 40,
          repeat_mm: 1,
          round_mm: 10,
          waste_bps: 500,
        },
      };
    }
  }
  return {
    version: "1",
    length_mm: [1500, 2400],
    width_mm: [700, 2200],
    height_mm: [50, 400],
    currency: "INR",
    max_layers: 10,
    sizes: catalog.sizes.slice(0, 4),
    foams,
    fabrics,
    stacks: [],
    covers: [],
    finishes: [{ name: "Classic Knit", quilt: "diamond", piping: true, charge_minor: 0 }],
    pricing: {
      labour: { basis: "fixed", amount: 0 },
      stitching: { basis: "fixed", amount: 0 },
      quilting: { basis: "fixed", amount: 0 },
      packaging: { basis: "fixed", amount: 0 },
      finishing: { basis: "fixed", amount: 0 },
      markup_bps: 0,
      tax_bps: 1800,
    },
  };
}
