import { useState, useEffect, useRef } from 'react';
import { getGroups, getGroupColor } from '../lib/preferences.js';

export default function GroupSelect({ value, onChange }) {
  const groups = getGroups();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function handle(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [open]);

  const selectedColor = getGroupColor(value || 'General');
  const knownNames = new Set(groups.map((g) => g.name));
  const showOrphan = value && !knownNames.has(value);

  return (
    <div className="group-dropdown" ref={wrapRef}>
      <button
        type="button"
        className="group-dropdown-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="group-dropdown-dot" style={{ background: selectedColor }} />
        <span className="group-dropdown-name" style={{ color: selectedColor }}>{value || 'General'}</span>
        <svg className="group-dropdown-arrow" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
      {open && (
        <ul className="group-dropdown-list" role="listbox">
          {groups.map((g) => (
            <li
              key={g.name}
              role="option"
              aria-selected={g.name === value}
              className={`group-dropdown-item ${g.name === value ? 'active' : ''}`}
              onClick={() => { onChange(g.name); setOpen(false); }}
            >
              <span className="group-dropdown-dot" style={{ background: g.color }} />
              <span style={{ color: g.color, fontWeight: 500 }}>{g.name}</span>
            </li>
          ))}
          {showOrphan && (
            <li
              role="option"
              aria-selected
              className="group-dropdown-item active"
              onClick={() => setOpen(false)}
            >
              <span className="group-dropdown-dot" style={{ background: '#6b7280' }} />
              <span style={{ color: '#6b7280' }}>{value} (removed)</span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
