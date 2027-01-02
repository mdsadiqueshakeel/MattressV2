"use client";

import { useEffect, useState } from "react";
import { Boxes, Layers3, LayoutDashboard, Palette, ShoppingBag, Sparkles, Truck } from "lucide-react";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from "@/components/providers";
import { adminApi } from "@/lib/services";
import AdminDashboardTab from "@/components/admin/AdminDashboardTab";
import AdminProductsTab from "@/components/admin/AdminProductsTab";
import AdminFoamTab from "@/components/admin/AdminFoamTab";
import AdminFabricsTab from "@/components/admin/AdminFabricsTab";
import AdminPartnersTab from "@/components/admin/AdminPartnersTab";
import AdminOrdersTab from "@/components/admin/AdminOrdersTab";
import AdminStudioTab from "@/components/admin/AdminStudioTab";

type Tab = "dashboard" | "products" | "foam" | "fabrics" | "orders" | "partners" | "studio";

const NAV_ITEMS: Array<{ key: Tab; label: string; Icon: React.ComponentType<{ size?: number }> }> = [
  { key: "dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { key: "orders", label: "Orders", Icon: ShoppingBag },
  { key: "products", label: "Products", Icon: Boxes },
  { key: "foam", label: "Foam Materials", Icon: Layers3 },
  { key: "fabrics", label: "Fabrics & Colors", Icon: Palette },
  { key: "partners", label: "Delivery Partners", Icon: Truck },
  { key: "studio", label: "Studio Policy", Icon: Sparkles },
];

function AdminInner() {
  const { accessToken, logout } = useAuth();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  const [probeError, setProbeError] = useState("");

  useEffect(() => {
    adminApi
      .me({ token: accessToken, onUnauthorized: logout })
      .then(() => setProbeError(""))
      .catch((err) => setProbeError(err instanceof Error ? err.message : "Admin access check failed."));
  }, [accessToken, logout]);

  return (
    <div className="diy-ws-shell">
      <nav className="diy-ws-nav" aria-label="Admin sections">
        <div className="eyebrow" style={{ padding: "4px 10px 8px" }}>
          ADMIN WORKSPACE
        </div>
        {NAV_ITEMS.map(({ key, label, Icon }) => (
          <button
            type="button"
            key={key}
            className={tab === key ? "active" : ""}
            onClick={() => setTab(key)}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div style={{ minWidth: 0 }}>
        {probeError && (
          <div className="diy-alert diy-alert-error" role="alert">
            <span>{probeError}</span>
          </div>
        )}
        {tab === "dashboard" && (
          <AdminDashboardTab
            onOpenOrder={(id) => {
              setOpenOrderId(id);
              setTab("orders");
            }}
          />
        )}
        {tab === "products" && <AdminProductsTab />}
        {tab === "foam" && <AdminFoamTab />}
        {tab === "fabrics" && <AdminFabricsTab />}
        {tab === "partners" && <AdminPartnersTab />}
        {tab === "orders" && (
          <AdminOrdersTab
            initialOrderId={openOrderId}
            onClearInitialOrder={() => setOpenOrderId(null)}
          />
        )}
        {tab === "studio" && <AdminStudioTab />}
      </div>
    </div>
  );
}

export default function AdminWorkspacePage() {
  return (
    <ProtectedRoute roles={["admin"]}>
      <AdminInner />
    </ProtectedRoute>
  );
}
