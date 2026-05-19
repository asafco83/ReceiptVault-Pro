import { useState, useRef, useEffect, useCallback } from 'react';
import { STATUS_VALUES, statusColor } from '../lib/status.js';
import { useT } from '../contexts/LanguageContext.jsx';

/**
 * Status picker with colored dots. Used in two places:
 *  - Edit modal: `value` is set, `placeholder` unused.
 *  - Bulk apply: `value` is null, `placeholder` shown; the parent treats
 *    each onChange as an action and may immediately clear value back.
 */
export default function StatusSelect({
  value,
  onChange,
  placeholder,
  size = 'md',
  disabled = false,
  options = STATUS_VALUES,
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [dropDirection, setDropDirection] = useState('down'); // 'down' | 'up'
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);

  const close = useCallback(() => setOpen(false), []);

  // Decide whether the menu should drop up or down based on available space
  // below the trigger. ESTIMATE_MENU_PX is a generous guess for the 4-row menu.
  const ESTIMATE_MENU_PX = 200;
  useEffect(() => {
    if (!open) return;
    function recompute() {
      const t = triggerRef.current?.getBoundingClientRect();
      if (!t) return;
      const spaceBelow = window.innerHeight - t.bottom;
      const spaceAbove = t.top;
      // Drop up only if there's clearly more room above than below.
      setDropDirection(spaceBelow < ESTIMATE_MENU_PX && spaceAbove > spaceBelow ? 'up' : 'down');
    }
    recompute();
    window.addEventListener('resize', recompute);
    window.addEventListener('scroll', recompute, true);
    return () => {
      window.removeEventListener('resize', recompute);
      window.removeEventListener('scroll', recompute, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDocPointer(e) {
      if (!wrapRef.current?.contains(e.target)) close();
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
    }
    document.addEventListener('mousedown', onDocPointer);
    document.addEventListener('touchstart', onDocPointer, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocPointer);
      document.removeEventListener('touchstart', onDocPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  function handlePick(s) {
    onChange?.(s);
    close();
  }

  return (
    <div ref={wrapRef} className={`status-select status-select-${size} drop-${dropDirection} ${open ? 'open' : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className="status-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        {value ? (
          <>
            <span className="status-dot" style={{ background: statusColor(value) }} />
            <span className="status-select-label">{t(`status.${value}`)}</span>
          </>
        ) : (
          <span className="status-select-placeholder">{placeholder}</span>
        )}
        <svg
          className="status-select-chevron"
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <ul className="status-select-menu" role="listbox">
          {options.map((s) => (
            <li key={s}>
              <button
                type="button"
                role="option"
                aria-selected={value === s}
                className={`status-select-option ${value === s ? 'selected' : ''}`}
                onClick={() => handlePick(s)}
              >
                <span className="status-dot" style={{ background: statusColor(s) }} />
                <span className="status-select-label">{t(`status.${s}`)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
