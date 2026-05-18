import { useState, useRef, useEffect, useCallback } from 'react';
import { useT } from '../contexts/LanguageContext.jsx';

const MIN_SIZE = 40; // minimum crop size in display pixels

// Resize handles. Each describes which edges (l/r, t/b) the handle controls.
const HANDLES = [
  { id: 'tl', x: 'l', y: 't', cursor: 'nwse-resize' },
  { id: 'tr', x: 'r', y: 't', cursor: 'nesw-resize' },
  { id: 'br', x: 'r', y: 'b', cursor: 'nwse-resize' },
  { id: 'bl', x: 'l', y: 'b', cursor: 'nesw-resize' },
  { id: 't',  x: null, y: 't', cursor: 'ns-resize' },
  { id: 'b',  x: null, y: 'b', cursor: 'ns-resize' },
  { id: 'l',  x: 'l', y: null, cursor: 'ew-resize' },
  { id: 'r',  x: 'r', y: null, cursor: 'ew-resize' },
];

export default function CropEditor({ imageSrc, onComplete, onCancel, titleSlot }) {
  const t = useT();
  const containerRef = useRef(null);
  const imgElRef = useRef(null);
  const [imgSize, setImgSize] = useState(null);
  // crop rect in display (scaled) coords, relative to the image top-left.
  const [rect, setRect] = useState(null);
  // active drag: { type: 'move' | 'handle:<id>', startPointer, startRect }
  const dragRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      imgElRef.current = img;
      function tryLayout() {
        const container = containerRef.current;
        if (!container) { requestAnimationFrame(tryLayout); return; }
        const cRect = container.getBoundingClientRect();
        const cw = cRect.width || window.innerWidth;
        const ch = cRect.height;
        if (cw < 10 || ch < 10) { requestAnimationFrame(tryLayout); return; }
        const pad = 4;
        const scale = Math.min((cw - pad * 2) / img.width, (ch - pad * 2) / img.height);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        if (cancelled) return;
        setImgSize({ w, h, naturalW: img.width, naturalH: img.height, scale });
        // Start with the rect covering the whole image (nothing cropped).
        setRect({ x: 0, y: 0, w, h });
      }
      requestAnimationFrame(() => requestAnimationFrame(tryLayout));
    };
    img.src = imageSrc;
    return () => { cancelled = true; };
  }, [imageSrc]);

  const getPointerPos = useCallback((e) => {
    if (!containerRef.current || !imgSize) return { x: 0, y: 0 };
    const cRect = containerRef.current.getBoundingClientRect();
    const touch = e.touches ? e.touches[0] : e;
    const offsetX = (cRect.width - imgSize.w) / 2;
    const offsetY = (cRect.height - imgSize.h) / 2;
    return {
      x: touch.clientX - cRect.left - offsetX,
      y: touch.clientY - cRect.top - offsetY,
    };
  }, [imgSize]);

  const beginDrag = useCallback((e, type) => {
    e.preventDefault();
    e.stopPropagation();
    const p = getPointerPos(e);
    dragRef.current = { type, startPointer: p, startRect: rect };
  }, [getPointerPos, rect]);

  const handlePointerMove = useCallback((e) => {
    const drag = dragRef.current;
    if (!drag || !imgSize) return;
    e.preventDefault();
    const p = getPointerPos(e);
    const dx = p.x - drag.startPointer.x;
    const dy = p.y - drag.startPointer.y;
    const s = drag.startRect;

    if (drag.type === 'move') {
      let nx = s.x + dx;
      let ny = s.y + dy;
      nx = Math.max(0, Math.min(imgSize.w - s.w, nx));
      ny = Math.max(0, Math.min(imgSize.h - s.h, ny));
      setRect({ x: nx, y: ny, w: s.w, h: s.h });
      return;
    }

    if (drag.type.startsWith('handle:')) {
      const id = drag.type.slice('handle:'.length);
      const handle = HANDLES.find((h) => h.id === id);
      if (!handle) return;
      let left = s.x;
      let top = s.y;
      let right = s.x + s.w;
      let bottom = s.y + s.h;

      if (handle.x === 'l') left = Math.min(right - MIN_SIZE, Math.max(0, s.x + dx));
      if (handle.x === 'r') right = Math.max(left + MIN_SIZE, Math.min(imgSize.w, s.x + s.w + dx));
      if (handle.y === 't') top = Math.min(bottom - MIN_SIZE, Math.max(0, s.y + dy));
      if (handle.y === 'b') bottom = Math.max(top + MIN_SIZE, Math.min(imgSize.h, s.y + s.h + dy));

      setRect({ x: left, y: top, w: right - left, h: bottom - top });
    }
  }, [getPointerPos, imgSize]);

  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  function handleDone() {
    if (!rect || !imgSize?.scale) return;
    // Convert display-coord rect to natural image coords, then emit 4 corners
    // (TL, TR, BR, BL) so the existing processImage pipeline can consume it
    // with no perspective distortion (axis-aligned rectangle).
    const nx = rect.x / imgSize.scale;
    const ny = rect.y / imgSize.scale;
    const nw = rect.w / imgSize.scale;
    const nh = rect.h / imgSize.scale;
    onComplete([
      { x: nx, y: ny },
      { x: nx + nw, y: ny },
      { x: nx + nw, y: ny + nh },
      { x: nx, y: ny + nh },
    ]);
  }

  if (!imgSize || !rect) {
    return (
      <div className="pin-editor">
        <div className="pin-header">
          <button className="pin-header-btn pin-cancel-btn" onClick={onCancel}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            {t('pin.cancel')}
          </button>
          {titleSlot || <h1 className="pin-header-title">{t('crop.adjust')}</h1>}
          <div style={{ width: 90 }} />
        </div>
        <div className="pin-container" ref={containerRef}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
          <div className="spinner" />
          <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.9rem' }}>
            {t('pin.loading_image')}
          </span>
        </div>
      </div>
    );
  }

  const containerRect = containerRef.current?.getBoundingClientRect();
  const offsetX = containerRect ? (containerRect.width - imgSize.w) / 2 : 0;
  const offsetY = containerRect ? (containerRect.height - imgSize.h) / 2 : 0;

  // Build a single SVG path that's the full image with the crop rect cut out,
  // using even-odd fill rule, to dim everything outside the crop.
  const dimPath = [
    `M0 0 H${imgSize.w} V${imgSize.h} H0 Z`,
    `M${rect.x} ${rect.y} H${rect.x + rect.w} V${rect.y + rect.h} H${rect.x} Z`,
  ].join(' ');

  return (
    <div className="pin-editor">
      <div className="pin-header">
        <button className="pin-header-btn pin-cancel-btn" onClick={onCancel}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          {t('pin.cancel')}
        </button>
        {titleSlot || <h1 className="pin-header-title">{t('crop.adjust')}</h1>}
        <button className="pin-header-btn pin-confirm-btn" onClick={handleDone}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          {t('pin.confirm')}
        </button>
      </div>

      <div
        ref={containerRef}
        className="pin-container"
        onMouseMove={handlePointerMove}
        onMouseUp={handlePointerUp}
        onMouseLeave={handlePointerUp}
        onTouchMove={handlePointerMove}
        onTouchEnd={handlePointerUp}
        onTouchCancel={handlePointerUp}
      >
        <img src={imageSrc} alt="Captured" className="pin-image"
          style={{ width: imgSize.w, height: imgSize.h }} />

        <svg className="pin-overlay"
          style={{ width: imgSize.w, height: imgSize.h, left: offsetX, top: offsetY }}>
          <path d={dimPath} fillRule="evenodd" fill="rgba(0,0,0,0.55)" />
          <rect
            x={rect.x}
            y={rect.y}
            width={rect.w}
            height={rect.h}
            fill="rgba(66,133,244,0.05)"
            stroke="#4285f4"
            strokeWidth="2"
            strokeDasharray="6 3"
            onMouseDown={(e) => beginDrag(e, 'move')}
            onTouchStart={(e) => beginDrag(e, 'move')}
            style={{ cursor: 'move' }}
          />
          {HANDLES.map((h) => {
            const hx = h.x === 'l' ? rect.x : h.x === 'r' ? rect.x + rect.w : rect.x + rect.w / 2;
            const hy = h.y === 't' ? rect.y : h.y === 'b' ? rect.y + rect.h : rect.y + rect.h / 2;
            const isCorner = h.x !== null && h.y !== null;
            return (
              <g key={h.id}>
                <circle cx={hx} cy={hy} r="20" fill="transparent"
                  onMouseDown={(e) => beginDrag(e, `handle:${h.id}`)}
                  onTouchStart={(e) => beginDrag(e, `handle:${h.id}`)}
                  style={{ cursor: h.cursor }} />
                <circle cx={hx} cy={hy} r={isCorner ? 9 : 7}
                  fill="#4285f4" stroke="white" strokeWidth="2.5"
                  style={{ pointerEvents: 'none' }} />
              </g>
            );
          })}
        </svg>
      </div>

      <p className="pin-hint">{t('crop.hint')}</p>
    </div>
  );
}
