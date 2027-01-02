"use client";

import Link from "next/link";
import { ShieldCheck, Truck, UserRound } from "lucide-react";
import { useAuth } from "@/components/providers";

export default function WorkspaceHubPage() {
  const { isAuthenticated, role } = useAuth();

  return (
    <section className="diy-page-narrow">
      <div className="diy-page-head">
        <div>
          <div className="eyebrow">OPERATIONS</div>
          <h1>Staff workspaces</h1>
          <p>Role-protected portals backed by server-side RBAC on the Rust API.</p>
        </div>
      </div>

      <div className="diy-form-grid" style={{ gap: 14 }}>
        <Link href="/workspace/admin" className="diy-card">
          <ShieldCheck size={24} />
          <h2 style={{ margin: "10px 0 4px", fontFamily: "var(--serif)" }}>Admin Workspace</h2>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: 13.5 }}>
            Dashboard, products, foam, fabrics, colors, studio policy, delivery partners, and orders.
          </p>
          <span className="diy-badge diy-badge-wine" style={{ marginTop: 12 }}>
            {role === "admin" ? "Accessible" : "Admin role required"}
          </span>
        </Link>

        <Link href="/workspace/delivery" className="diy-card">
          <Truck size={24} />
          <h2 style={{ margin: "10px 0 4px", fontFamily: "var(--serif)" }}>Delivery Partner Portal</h2>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: 13.5 }}>
            Assigned orders, status updates, delivery attempts, and COD cash collection.
          </p>
          <span className="diy-badge diy-badge-info" style={{ marginTop: 12 }}>
            {role === "delivery" || role === "admin" ? "Accessible" : "Delivery / Admin role"}
          </span>
        </Link>
      </div>

      {!isAuthenticated && (
        <div style={{ marginTop: 20 }}>
          <Link href="/account?next=/workspace" className="diy-btn diy-btn-primary">
            <UserRound size={15} /> Sign in with staff account
          </Link>
        </div>
      )}
    </section>
  );
}
