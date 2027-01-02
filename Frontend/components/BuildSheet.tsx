"use client";

import { Download } from "lucide-react";
import { formatMoney } from "@/lib/format";
import type { StudioSnapshot } from "@/lib/types";

export default function BuildSheet({
  snapshot,
  admin = false,
  quantity = 1,
  orderNumber,
}: {
  snapshot: Partial<StudioSnapshot> | Record<string, unknown> | null | undefined;
  admin?: boolean;
  quantity?: number;
  orderNumber?: string;
}) {
  if (!snapshot || typeof snapshot !== "object") return null;
  const s = snapshot as Partial<StudioSnapshot>;
  const design = s.design;
  const bomLayers = Array.isArray(s.bom?.layers) ? s.bom.layers : [];
  const bomPanels = Array.isArray(s.bom?.panels) ? s.bom.panels : [];
  const bomFinish = s.bom?.finish;
  const layerPrices = Array.isArray(s.layer_prices) ? s.layer_prices : [];
  const currency = typeof s.currency === "string" ? s.currency : "INR";

  if (!design && bomLayers.length === 0 && bomPanels.length === 0) return null;

  function exportJson() {
    const payload = {
      order_number: orderNumber || null,
      quantity,
      snapshot: s,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `custom-build-${orderNumber || "spec"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalHeightMm =
    typeof s.height_mm === "number"
      ? s.height_mm
      : design?.layers?.reduce((acc, l) => acc + (Number(l.mm) || 0), 0) || 0;

  return (
    <div className="diy-build-sheet">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h4>
          Custom 3D Build Sheet
          {s.selected_size ? ` · ${s.selected_size}` : ""}
        </h4>
        {admin && (
          <button type="button" className="diy-btn diy-btn-sm" onClick={exportJson}>
            <Download size={13} /> Export JSON
          </button>
        )}
      </div>

      <div className="diy-build-list">
        {design && (
          <div>
            <strong>Dimensions:</strong> {design.length_mm} × {design.width_mm} × {totalHeightMm} mm
            {design.finish ? ` · Finish: ${design.finish}` : ""}
            {bomFinish?.piping ? " (piped)" : ""}
          </div>
        )}

        {bomLayers.length > 0
          ? bomLayers.map((l, idx) => (
              <div key={`${l.foam || idx}-${l.option || idx}-${idx}`}>
                <strong>Layer {l.position || idx + 1}:</strong> {l.name || l.foam} · {l.grade || l.option} ·{" "}
                {l.mm} mm
                {typeof layerPrices[idx] === "number"
                  ? ` (${formatMoney(layerPrices[idx], currency)})`
                  : ""}
                {admin && l.sku ? ` · SKU: ${l.sku}` : ""}
                {admin && typeof l.micro_units === "number"
                  ? ` · ${Number((l.micro_units / 1e6).toFixed(4))} ${l.unit || "units"} × ${quantity}`
                  : ""}
              </div>
            ))
          : design?.layers?.map((l, idx) => (
              <div key={`${l.foam}-${l.option}-${idx}`}>
                <strong>Layer {idx + 1}:</strong> {l.mm} mm · {l.foam} / {l.option}
                {typeof layerPrices[idx] === "number"
                  ? ` (${formatMoney(layerPrices[idx], currency)})`
                  : ""}
              </div>
            ))}

        {bomPanels.length > 0 && (
          <div style={{ marginTop: 4 }}>
            <strong>Upholstery Panels:</strong>
            {bomPanels.map((p, idx) => (
              <div key={`${p.surface || idx}-${idx}`}>
                • {p.surface}: {p.name} ({p.color})
                {admin && p.sku ? ` · SKU: ${p.sku}` : ""}
                {admin && typeof p.cut_length_mm === "number" && typeof p.cut_width_mm === "number"
                  ? ` · Cut ${p.cut_length_mm}×${p.cut_width_mm} mm`
                  : ""}
                {admin && typeof p.consumption_mm === "number"
                  ? ` · Billed ${p.consumption_mm} mm × ${quantity}`
                  : ""}
              </div>
            ))}
          </div>
        )}

        {s.version !== undefined && (
          <div>
            <strong>Policy version:</strong> {String(s.version)}
          </div>
        )}
      </div>
    </div>
  );
}
