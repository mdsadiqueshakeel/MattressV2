"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled route error:", error);
  }, [error]);

  return (
    <section className="diy-state-card">
      <div className="eyebrow">SOMETHING WENT WRONG</div>
      <h1>Unable to render this view.</h1>
      <p>{error.message || "An unexpected error occurred."}</p>
      <div className="diy-btn-row">
        <button type="button" className="button button-dark" onClick={reset}>
          Try again
        </button>
        <Link href="/" className="button button-outline">
          Return home
        </Link>
      </div>
    </section>
  );
}
