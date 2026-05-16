import { useState, useRef, useEffect } from 'react';
import { CONFIG } from '../config.js';

function flagUrl(country) {
  return `https://flagcdn.com/w40/${country}.png`;
}

export default function CurrencySelect({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const cur = CONFIG.CURRENCIES.find((c) => c.code === value) || CONFIG.CURRENCIES[0];

  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    if (open) document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  return (
    <div className="currency-dropdown" ref={ref}>
      <button type="button" className="currency-dropdown-trigger" onClick={() => setOpen(!open)}>
        <img src={flagUrl(cur.country)} alt="" className="currency-dropdown-flag" width="24" height="16" />
        <span className="currency-dropdown-code">{cur.code} ({cur.symbol})</span>
        <svg className="currency-dropdown-arrow" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
      {open && (
        <ul className="currency-dropdown-list">
          {CONFIG.CURRENCIES.map((c) => (
            <li
              key={c.code}
              className={`currency-dropdown-item ${c.code === value ? 'active' : ''}`}
              onClick={() => { onChange(c.code); setOpen(false); }}
            >
              <img src={flagUrl(c.country)} alt="" className="currency-dropdown-flag" width="24" height="16" />
              <span className="currency-dropdown-code">{c.code} ({c.symbol})</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
