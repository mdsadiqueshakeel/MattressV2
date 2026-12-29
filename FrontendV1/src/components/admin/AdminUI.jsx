import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { humanizeStatus } from '../../lib/format.js';

export function useAdminApiOpts() {
  const { accessToken, logout } = useAuth();
  return useMemo(() => ({ token: accessToken, onUnauthorized: logout }), [accessToken, logout]);
}

export function AdminPageHeader({ title, subtitle, actions }) {
  return (
    <div className="adm-page-header">
      <div>
        <h1 className="adm-page-title">{title}</h1>
        {subtitle && <p className="adm-page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="adm-header-actions">{actions}</div>}
    </div>
  );
}

const STATUS_TONE = {
  // General
  active: 'success',
  true: 'success',
  inactive: 'neutral',
  false: 'neutral',
  deleted: 'danger',
  archived: 'danger',
  // Payment
  completed: 'success',
  pending: 'warning',
  failed: 'danger',
  refunded: 'info',
  cash: 'neutral',
  online: 'info',
  // Delivery
  ordered: 'neutral',
  confirmed: 'info',
  processing: 'info',
  ready_for_dispatch: 'accent',
  out_for_delivery: 'warning',
  delivered: 'success',
  cancelled: 'danger',
  failed_delivery: 'danger',
  // Attempts / Assignments
  attempted: 'info',
  customer_unavailable: 'warning',
  rescheduled: 'warning',
  reassigned: 'neutral',
};

export function StatusBadge({ status, label, tone }) {
  const key = String(status ?? '').toLowerCase();
  const resolvedTone = tone || STATUS_TONE[key] || 'neutral';
  return (
    <span className={`adm-badge adm-badge-${resolvedTone}`}>
      {label || humanizeStatus(status)}
    </span>
  );
}

export function Pagination({ page, perPage, total, totalPages, onPageChange }) {
  if (!total || total <= 0) return null;
  const start = (page - 1) * perPage + 1;
  const end = Math.min(page * perPage, total);

  return (
    <div className="adm-pagination">
      <span>
        Showing <strong>{start}</strong>–<strong>{end}</strong> of <strong>{total}</strong>
      </span>
      <div className="adm-page-controls">
        <button
          type="button"
          className="adm-btn adm-btn-secondary adm-btn-sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={14} /> Prev
        </button>
        <span>
          Page {page} / {Math.max(1, totalPages)}
        </span>
        <button
          type="button"
          className="adm-btn adm-btn-secondary adm-btn-sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="adm-empty">
      {Icon && <Icon size={28} strokeWidth={1.6} />}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="adm-error-box" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" onClick={onRetry}>
          <RefreshCw size={13} /> Retry
        </button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 6 }) {
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <tbody>
          {Array.from({ length: rows }).map((_, rIdx) => (
            <tr key={rIdx}>
              {Array.from({ length: cols }).map((__, cIdx) => (
                <td key={cIdx}>
                  <div
                    className="adm-skeleton"
                    style={{ height: 14, width: cIdx === 0 ? '70%' : '55%' }}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Modal({ open, title, onClose, size = 'md', footer, children }) {
  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const sizeClass = size === 'lg' ? 'lg' : size === 'sm' ? 'sm' : '';

  return (
    <div
      className="adm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className={`adm-modal ${sizeClass}`}>
        <div className="adm-modal-header">
          <h2 className="adm-modal-title">{title}</h2>
          <button type="button" className="adm-icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>
        <div className="adm-modal-body">{children}</div>
        {footer && <div className="adm-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      open={open}
      title={title}
      size="sm"
      onClose={busy ? undefined : onCancel}
      footer={
        <>
          <button
            type="button"
            className="adm-btn adm-btn-secondary"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`adm-btn ${danger ? 'adm-btn-danger' : 'adm-btn-primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? <Loader2 size={15} className="adm-spin" /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.5, color: 'var(--muted)' }}>
        {message}
      </p>
    </Modal>
  );
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_CLIENT_BYTES = 20 * 1024 * 1024;

export function ImageUploader({
  label = 'Drop JPEG, PNG, or WebP image here',
  sublabel = 'Automatically converted to compressed WebP (< 10 MB) on upload',
  disabled = false,
  uploading = false,
  onSelectFile,
}) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState('');

  const handleFile = useCallback(
    (file) => {
      setLocalError('');
      if (!file) return;
      if (file.type && !ALLOWED_TYPES.has(file.type.toLowerCase())) {
        setLocalError('Only JPEG, PNG, and WebP images are supported.');
        return;
      }
      if (file.size > MAX_CLIENT_BYTES) {
        setLocalError('File exceeds the 20 MB upload limit.');
        return;
      }
      onSelectFile(file);
    },
    [onSelectFile]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div
        role="button"
        tabIndex={disabled || uploading ? -1 : 0}
        className={`adm-dropzone ${dragging ? 'dragging' : ''}`}
        onClick={() => {
          if (!disabled && !uploading) inputRef.current?.click();
        }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled && !uploading) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !uploading) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (disabled || uploading) return;
          handleFile(e.dataTransfer.files?.[0]);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {uploading ? (
          <>
            <Loader2 size={22} />
            <strong style={{ fontSize: '0.88rem' }}>Converting &amp; uploading WebP...</strong>
          </>
        ) : (
          <>
            <ImagePlus size={22} />
            <strong style={{ fontSize: '0.88rem', color: 'var(--ink)' }}>{label}</strong>
            <span style={{ fontSize: '0.78rem' }}>{sublabel}</span>
          </>
        )}
      </div>
      {localError && <span className="adm-field-error">{localError}</span>}
    </div>
  );
}
