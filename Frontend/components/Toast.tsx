"use client";

import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export interface ToastMessage {
  id: number;
  message: string;
  tone: "success" | "error" | "info";
}

export default function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="diy-toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`diy-toast diy-toast-${t.tone}`}>
          {t.tone === "success" ? (
            <CheckCircle2 size={16} aria-hidden="true" />
          ) : t.tone === "error" ? (
            <AlertCircle size={16} aria-hidden="true" />
          ) : (
            <Info size={16} aria-hidden="true" />
          )}
          <span>{t.message}</span>
          <button type="button" aria-label="Dismiss notification" onClick={() => onDismiss(t.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
