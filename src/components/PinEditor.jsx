import { useState, useRef, useEffect, useCallback } from 'react';
import { detectDocumentCorners } from '../lib/edge-detect.js';
import { useT } from '../contexts/LanguageContext.jsx';

const LOUPE_SIZE = 130;
const LOUPE_ZOOM = 3;

export default function PinEditor({ imageSrc, onComplete, onCancel, titleSlot }) {
  const t = useT();
  const wrapperRef = useRef(null);
  const containerRef = useRef(null);
  const canvasLoupeRef = useRef(null);
  const imgElRef = useRef(null);
  const [imgSize, setImgSize] = useState(null);
  const [pins, setPins] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [loupePos, setLoupePos] = useState(null);
  const [detecting, setDetecting] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = async () => {
      imgElRef.current = img;

      setDetecting(true);
      let detectedCorners = null;
      try {
        detectedCorners = await detectDocumentCorners(imageSrc);
      } catch (e) {
        console.error('Edge detection failed:', e);
      }
      if (cancelled) return;
      setDetecting(false);

      function tryLayout() {
        const container = containerRef.current;
        if (!container) { requestAnimationFrame(tryLayout); return; }

        const rect = container.getBoundingClientRect();
        const cw = rect.width || window.innerWidth;
        const ch = rect.height;

        if (cw < 10 || ch < 10) { requestAnimationFrame(tryLayout); return; }

        const pad = 4;
        const scale = Math.min((cw - pad * 2) / img.width, (ch - pad * 2) / img.height);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const size = { w, h, naturalW: img.width, naturalH: img.height, scale };
        setImgSize(size);

        if (detectedCorners) {
          setPins(detectedCorners.map((c) => ({
            x: Math.max(0, Math.min(w, c.x * scale)),
            y: Math.max(0, Math.min(h, c.y * scale)),
          })));
        } else {
          const mx = w * 0.08;
          const my = h * 0.08;
          setPins([
            { x: mx, y: my },
            { x: w - mx, y: my },
            { x: w - mx, y: h - my },
            { x: mx, y: h - my },
          ]);
        }
      }
      requestAnimationFrame(() => requestAnimationFrame(tryLayout));
    };
    img.onerror = () => { setDetecting(false); };
    img.src = imageSrc;
    return () => { cancelled = true; };
  }, [imageSrc]);

  const getPointerPos = useCallback((e) => {
    if (!containerRef.current || !imgSize) return { x: 0, y: 0 };
    const rect = containerRef.current.getBoundingClientRect();
    const touch = e.touches ? e.touches[0] : e;
    const offsetX = (rect.width - imgSize.w) / 2;
    const offsetY = (rect.height - imgSize.h) / 2;
    return {
      x: Math.max(0, Math.min(imgSize.w, touch.clientX - rect.left - offsetX)),
      y: Math.max(0, Math.min(imgSize.h, touch.clientY - rect.top - offsetY)),
    };
  }, [imgSize]);

  const drawLoupe = useCallback((pinPos) => {
    if (!canvasLoupeRef.current || !imgElRef.current || !imgSize) return;
    const canvas = canvasLoupeRef.current;
    const ctx = canvas.getContext('2d');
    canvas.width = LOUPE_SIZE * 2;
    canvas.height = LOUPE_SIZE * 2;

    const natX = pinPos.x / imgSize.scale;
    const natY = pinPos.y / imgSize.scale;

    const srcW = imgSize.naturalW / LOUPE_ZOOM;
    const srcH = imgSize.naturalH / LOUPE_ZOOM;
    const viewW = LOUPE_SIZE * 2;
    const viewH = LOUPE_SIZE * 2;

    ctx.clearRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.beginPath();
    ctx.arc(viewW / 2, viewH / 2, viewW / 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.drawImage(
      imgElRef.current,
      natX - srcW / 2, natY - srcH / 2, srcW, srcH,
      0, 0, viewW, viewH
    );

    const cx = viewW / 2;
    const cy = viewH / 2;
    ctx.strokeStyle = 'rgba(255, 60, 60, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy); ctx.lineTo(cx + 16, cy);
    ctx.moveTo(cx, cy - 16); ctx.lineTo(cx, cy + 16);
    ctx.stroke();

    ctx.restore();

    ctx.strokeStyle = '#4285f4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(viewW / 2, viewH / 2, viewW / 2 - 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }, [imgSize]);

  const handlePointerDown = useCallback((e, index) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(index);
    const pos = getPointerPos(e);
    setLoupePos(pos);
    drawLoupe(pos);
  }, [getPointerPos, drawLoupe]);

  const handlePointerMove = useCallback((e) => {
    if (dragging === null) return;
    e.preventDefault();
    const pos = getPointerPos(e);
    setPins((prev) => prev.map((p, i) => (i === dragging ? pos : p)));
    setLoupePos(pos);
    drawLoupe(pos);
  }, [dragging, getPointerPos, drawLoupe]);

  const handlePointerUp = useCallback(() => {
    setDragging(null);
    setLoupePos(null);
  }, []);

  function handleDone() {
    if (!pins || !imgSize?.scale) return;
    onComplete(pins.map((p) => ({
      x: p.x / imgSize.scale,
      y: p.y / imgSize.scale,
    })));
  }

  if (!pins || !imgSize) {
    return (
      <div className="pin-editor" ref={wrapperRef}>
        <div className="pin-header">
          <button className="pin-header-btn pin-cancel-btn" onClick={onCancel}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            {t('pin.cancel')}
          </button>
          {titleSlot || <h1 className="pin-header-title">{t('pin.adjust')}</h1>}
          <div style={{ width: 90 }} />
        </div>
        <div className="pin-container" ref={containerRef}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
          <div className="spinner" />
          <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.9rem' }}>
            {detecting ? t('pin.detecting') : t('pin.loading_image')}
          </span>
        </div>
      </div>
    );
  }

  const containerRect = containerRef.current?.getBoundingClientRect();
  const offsetX = containerRect ? (containerRect.width - imgSize.w) / 2 : 0;
  const offsetY = containerRect ? (containerRect.height - imgSize.h) / 2 : 0;

  let loupeStyle = null;
  if (loupePos && dragging !== null) {
    let lx = offsetX + loupePos.x - LOUPE_SIZE;
    let ly = offsetY + loupePos.y - LOUPE_SIZE * 2 - 30;
    if (ly < 0) ly = offsetY + loupePos.y + 50;
    if (lx < 4) lx = 4;
    const maxX = (containerRect?.width || window.innerWidth) - LOUPE_SIZE * 2 - 4;
    if (lx > maxX) lx = maxX;
    loupeStyle = { left: lx, top: ly, width: LOUPE_SIZE * 2, height: LOUPE_SIZE * 2 };
  }

  return (
    <div className="pin-editor" ref={wrapperRef}>
      <div className="pin-header">
        <button className="pin-header-btn pin-cancel-btn" onClick={onCancel}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          {t('pin.cancel')}
        </button>
        {titleSlot || <h1 className="pin-header-title">{t('pin.adjust')}</h1>}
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
          <polygon
            points={pins.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="rgba(66, 133, 244, 0.12)"
            stroke="#4285f4"
            strokeWidth="2"
            strokeDasharray="6 3"
          />
          {pins.map((p, i) => {
            const active = dragging === i;
            return (
              <g key={i}>
                <circle cx={p.x} cy={p.y} r="36" fill="transparent"
                  onMouseDown={(e) => handlePointerDown(e, i)}
                  onTouchStart={(e) => handlePointerDown(e, i)}
                  style={{ cursor: 'grab' }} />
                <circle cx={p.x} cy={p.y} r={active ? 18 : 14}
                  fill={active ? '#1a73e8' : '#4285f4'}
                  stroke="white" strokeWidth="3"
                  style={{ pointerEvents: 'none' }} />
                {!active && (
                  <circle cx={p.x} cy={p.y} r="24"
                    fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1"
                    style={{ pointerEvents: 'none' }} />
                )}
              </g>
            );
          })}
        </svg>

        {loupeStyle && (
          <div className="pin-loupe" style={loupeStyle}>
            <canvas ref={canvasLoupeRef} />
          </div>
        )}
      </div>

      <p className="pin-hint">{t('pin.hint')}</p>
    </div>
  );
}
