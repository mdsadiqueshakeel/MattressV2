import type { ProductDetail } from "./types";
import { resolveMediaUrl } from "./media";

export function formatMoney(minorUnits: number | null | undefined, currency = "INR"): string {
  const numeric = typeof minorUnits === "number" ? minorUnits : Number(minorUnits || 0);
  if (!Number.isFinite(numeric)) return "₹0.00";
  const code = /^[A-Z]{3}$/.test(currency || "") ? currency : "INR";
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: code,
      minimumFractionDigits: numeric % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(numeric / 100);
  } catch {
    return `${code} ${(numeric / 100).toFixed(2)}`;
  }
}

export function formatCount(value: number | null | undefined): string {
  const n = Number(value || 0);
  return Number.isFinite(n) ? new Intl.NumberFormat("en-IN").format(n) : "0";
}

export function paiseToRupeesInput(minorUnits: number | null | undefined): string {
  if (minorUnits === null || minorUnits === undefined) return "";
  const n = Number(minorUnits);
  if (!Number.isFinite(n)) return "";
  return (n / 100).toFixed(2).replace(/\.00$/, "");
}

export function rupeesToPaise(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return Number.NaN;
  return Math.round(num * 100);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatBytes(bytes: number | null | undefined): string {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function slugify(text: string): string {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-_]+/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function humanizeStatus(status: string | null | undefined): string {
  if (!status) return "Unknown";
  return String(status)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getPrimaryImageUrl(product: Pick<ProductDetail, "images"> | null | undefined): string {
  if (!product?.images?.length) return "";
  const sorted = [...product.images].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return (a.display_order || 0) - (b.display_order || 0);
  });
  return resolveMediaUrl(sorted[0].image_url);
}

export function extractProductSizes(product: Pick<ProductDetail, "specifications"> | null | undefined): string[] {
  const raw = product?.specifications?.available_sizes;
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || "").trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((x) => String(x || "").trim()).filter(Boolean);
      } catch {
        // Fallback to comma split
      }
    }
    return trimmed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function getSpecString(product: Pick<ProductDetail, "specifications"> | null | undefined, key: string): string {
  const val = product?.specifications?.[key];
  if (val === null || val === undefined) return "";
  if (Array.isArray(val)) return val.join(", ");
  if (typeof val === "boolean") return val ? "Yes" : "No";
  return String(val);
}

/** Exact mirror of Backend/src/utils/order_status.rs::can_admin_transition */
export const ADMIN_ALLOWED_TRANSITIONS: Record<string, string[]> = {
  ordered: ["confirmed", "cancelled"],
  confirmed: ["processing", "ready_for_dispatch", "cancelled"],
  processing: ["ready_for_dispatch", "cancelled"],
  ready_for_dispatch: ["out_for_delivery", "cancelled"],
  out_for_delivery: ["delivered", "failed_delivery"],
  failed_delivery: ["ready_for_dispatch", "out_for_delivery", "cancelled"],
  delivered: [],
  cancelled: [],
};

/** Exact mirror of Backend/src/utils/order_status.rs::can_delivery_partner_transition */
export const DELIVERY_ALLOWED_TRANSITIONS: Record<string, string[]> = {
  ready_for_dispatch: ["out_for_delivery"],
  out_for_delivery: ["delivered", "failed_delivery"],
  failed_delivery: ["out_for_delivery"],
  ordered: [],
  confirmed: [],
  processing: [],
  delivered: [],
  cancelled: [],
};

export const ORDER_TIMELINE_STEPS = [
  "ordered",
  "confirmed",
  "processing",
  "ready_for_dispatch",
  "out_for_delivery",
  "delivered",
] as const;

export const PRICING_STRATEGY_LABELS: Record<string, string> = {
  density_range: "Density Range Pricing",
  per_density: "Per-Density Pricing",
  fixed_thickness: "Fixed by Thickness",
};

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[^\d]/g, "");
  return digits.length >= 10 && digits.length <= 15;
}
