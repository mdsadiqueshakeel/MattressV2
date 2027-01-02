"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { ShieldAlert, Lock } from "lucide-react";
import { useAuth } from "./providers";
import type { UserRole } from "@/lib/types";
import { getHomeRouteForRole } from "@/lib/auth";

export default function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: UserRole[];
}) {
  const { isAuthenticated, authLoading, role } = useAuth();
  const pathname = usePathname() || "/";
  const router = useRouter();

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      const next = encodeURIComponent(pathname);
      router.replace(`/account?next=${next}`);
    }
  }, [authLoading, isAuthenticated, pathname, router]);

  if (authLoading) {
    return (
      <section className="diy-state-card">
        <div className="diy-spinner" aria-hidden="true" />
        <p>Checking your session…</p>
      </section>
    );
  }

  if (!isAuthenticated) {
    return (
      <section className="diy-state-card">
        <Lock size={28} aria-hidden="true" />
        <h1>Sign in required</h1>
        <p>Redirecting you to sign in…</p>
        <Link href={`/account?next=${encodeURIComponent(pathname)}`} className="button button-dark">
          Go to sign in
        </Link>
      </section>
    );
  }

  if (roles && roles.length > 0 && (!role || !roles.includes(role))) {
    return (
      <section className="diy-state-card">
        <ShieldAlert size={30} aria-hidden="true" />
        <h1>Access restricted</h1>
        <p>
          Your account role (<strong>{role || "unknown"}</strong>) does not have permission to view this workspace.
        </p>
        <Link href={getHomeRouteForRole(role)} className="button button-dark">
          Return home
        </Link>
      </section>
    );
  }

  return <>{children}</>;
}
