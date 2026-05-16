import { useT } from '../contexts/LanguageContext.jsx';

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}) {
  const t = useT();
  if (!open) return null;

  const cancelText = cancelLabel ?? t('confirm.cancel');
  const confirmText = confirmLabel ?? t('confirm.confirm');

  const iconColor = variant === 'danger' ? 'var(--danger)' : 'var(--primary)';

  return (
    <div className="confirm-overlay" onClick={busy ? undefined : onCancel}>
      <div className="confirm-dialog" onClick={(e) => e.stopPropagation()} role="alertdialog">
        <div className="confirm-icon" style={{ color: iconColor }}>
          {variant === 'danger' ? (
            <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/>
              <line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
          )}
        </div>
        {title && <h2 className="confirm-title">{title}</h2>}
        {message && <p className="confirm-message">{message}</p>}
        <div className="confirm-actions">
          <button
            className="btn-modal-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelText}
          </button>
          <button
            className={variant === 'danger' ? 'btn-confirm-danger' : 'btn-modal-primary'}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? t('confirm.working') : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
