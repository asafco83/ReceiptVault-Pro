import { useState, useRef, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import PinEditor from './PinEditor.jsx';
import CropEditor from './CropEditor.jsx';
import CurrencySelect from './CurrencySelect.jsx';
import StatusSelect from './StatusSelect.jsx';
import exifr from 'exifr';
import { processImage } from '../lib/image-proc.js';
import { uploadReceipt } from '../lib/drive-api.js';
import GroupSelect from './GroupSelect.jsx';
import { CONFIG } from '../config.js';
import { detectDocumentCorners } from '../lib/edge-detect.js';
import { useLanguage } from '../contexts/LanguageContext.jsx';
import { getPrefs } from '../lib/preferences.js';
import { DEFAULT_STATUS } from '../lib/status.js';
import { renderPdfFirstPage, isPdfFile } from '../lib/pdf-to-image.js';

function nowLocalISO() {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d - off).toISOString().slice(0, 16);
}

// Compute a blur score: variance of Laplacian on a downsampled grayscale image.
// Higher = sharper. Threshold ~ < 50 => likely blurry. Tune as needed.
function computeBlurScore(canvas) {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(canvas.width, canvas.height));
    const w = Math.max(1, Math.round(canvas.width * scale));
    const h = Math.max(1, Math.round(canvas.height * scale));
    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(canvas, 0, 0, w, h);
    const { data } = tctx.getImageData(0, 0, w, h);
    const gray = new Float32Array(w * h);
    for (let i = 0; i < gray.length; i++) {
      const j = i * 4;
      gray[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
    }
    let mean = 0;
    const lap = new Float32Array(w * h);
    let count = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const v = -gray[i - w] - gray[i + w] - gray[i - 1] - gray[i + 1] + 4 * gray[i];
        lap[i] = v;
        mean += v;
        count++;
      }
    }
    mean /= count || 1;
    let varSum = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const d = lap[i] - mean;
        varSum += d * d;
      }
    }
    return varSum / (count || 1);
  } catch {
    return Infinity;
  }
}

const STICKY_KEYS = { group: 'rv_last_group', currency: 'rv_last_currency' };
const BLUR_THRESHOLD = 60;

export default function Scanner() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const liveDetectRef = useRef({ running: false, timer: null });

  const [phase, setPhase] = useState('camera');
  const [capturedImage, setCapturedImage] = useState(null);
  const [sourceDate, setSourceDate] = useState(null);
  const [corners, setCorners] = useState(null);
  const [processedBlob, setProcessedBlob] = useState(null);
  const [processedUrl, setProcessedUrl] = useState(null);
  const [filterMode, setFilterMode] = useState('scan');
  const [editorMode, setEditorMode] = useState('straighten'); // 'straighten' | 'crop'
  const [processing, setProcessing] = useState(false);
  const [processingMsg, setProcessingMsg] = useState('');
  const [pdfNotice, setPdfNotice] = useState(null); // { pageCount } when imported from PDF
  const pdfRevokeRef = useRef(null); // cleanup fn for blob: URL of last PDF render

  // Revoke any outstanding PDF blob URL when the component unmounts or the
  // captured image changes — otherwise we'd leak the rendered PNG.
  useEffect(() => () => {
    if (pdfRevokeRef.current) {
      try { pdfRevokeRef.current(); } catch {}
      pdfRevokeRef.current = null;
    }
  }, []);

  // Live edge detection state
  const [liveCorners, setLiveCorners] = useState(null);
  const [liveVideoSize, setLiveVideoSize] = useState({ w: 0, h: 0 });
  const [liveBlurry, setLiveBlurry] = useState(false);
  const [capturedBlurry, setCapturedBlurry] = useState(false);

  const cameraMode = getPrefs().cameraMode || 'native';
  const [form, setForm] = useState({
    amount: '',
    datetime: new Date().toISOString().slice(0, 16),
    merchant: '',
    currency: localStorage.getItem(STICKY_KEYS.currency) || CONFIG.CURRENCIES[0].code,
    group: localStorage.getItem(STICKY_KEYS.group) || CONFIG.DEFAULT_GROUP,
    notes: '',
    status: DEFAULT_STATUS,
  });

  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch (err) {
      console.error('Camera access failed:', err);
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  // Live edge + blur detection loop while camera is active
  useEffect(() => {
    if (phase !== 'camera') return;

    let cancelled = false;
    liveDetectRef.current.running = true;

    const off = document.createElement('canvas');

    async function tick() {
      if (cancelled) return;
      const video = videoRef.current;
      if (video && video.videoWidth > 0 && video.readyState >= 2) {
        try {
          // Downsample for speed
          const targetW = 480;
          const scale = targetW / video.videoWidth;
          off.width = Math.round(video.videoWidth * scale);
          off.height = Math.round(video.videoHeight * scale);
          const octx = off.getContext('2d', { willReadFrequently: true });
          octx.drawImage(video, 0, 0, off.width, off.height);
          setLiveVideoSize({ w: video.videoWidth, h: video.videoHeight });

          // Blur check
          const score = computeBlurScore(off);
          if (!cancelled) setLiveBlurry(score < BLUR_THRESHOLD);

          // Edge detection
          const dataUrl = off.toDataURL('image/jpeg', 0.7);
          const result = await detectDocumentCorners(dataUrl);
          if (cancelled) return;
          if (result) {
            // Result is in downsampled image coords — convert back to video native coords
            setLiveCorners(result.map((c) => ({ x: c.x / scale, y: c.y / scale })));
          } else {
            setLiveCorners(null);
          }
        } catch (err) {
          // ignore intermittent errors
        }
      }
      if (!cancelled) {
        liveDetectRef.current.timer = setTimeout(tick, 650);
      }
    }

    liveDetectRef.current.timer = setTimeout(tick, 400);

    return () => {
      cancelled = true;
      liveDetectRef.current.running = false;
      if (liveDetectRef.current.timer) {
        clearTimeout(liveDetectRef.current.timer);
        liveDetectRef.current.timer = null;
      }
    };
  }, [phase]);

  // Camera stream is only started in Live Preview mode (a Settings option).
  // In Native mode the user picks/captures via <input capture="environment">.
  useEffect(() => {
    if (phase === 'camera' && cameraMode === 'live') startCamera();
    return () => stopCamera();
  }, [phase, cameraMode, startCamera, stopCamera]);

  function handleCapture() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.95);

    // Evaluate blur on the actual captured frame
    const score = computeBlurScore(canvas);
    setCapturedBlurry(score < BLUR_THRESHOLD);

    setCapturedImage(dataUrl);
    setSourceDate(null);
    stopCamera();
    setPhase('pin');
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    // Reset the input so picking the same file twice still fires onChange.
    if (e.target) e.target.value = '';
    if (!file) return;

    // PDF branch: lossless render through pdf.js → blob URL → existing pipeline.
    if (isPdfFile(file)) {
      try {
        setProcessing(true);
        setProcessingMsg(t('scanner.rendering_pdf'));
        setPhase('processing');

        // Revoke any prior PDF render before producing a new one.
        if (pdfRevokeRef.current) { try { pdfRevokeRef.current(); } catch {} }

        const { url, revoke, sourceDate: pdfDate, pageCount } = await renderPdfFirstPage(file);
        pdfRevokeRef.current = revoke;

        setCapturedImage(url);
        setSourceDate(pdfDate);
        setCapturedBlurry(false); // rendered vectors are never "blurry"
        // PDFs are already rectangular — Crop is the right default mode.
        setEditorMode('crop');
        setPdfNotice(pageCount > 1 ? { pageCount } : null);
        stopCamera();
        setPhase('pin');
      } catch (err) {
        console.error('PDF render failed:', err);
        setPhase('camera');
      } finally {
        setProcessing(false);
      }
      return;
    }

    // Image branch (existing flow). If the previous capture was a PDF,
    // release its blob URL before we overwrite the image src.
    if (pdfRevokeRef.current) {
      try { pdfRevokeRef.current(); } catch {}
      pdfRevokeRef.current = null;
    }

    exifr.parse(file, ['DateTimeOriginal', 'CreateDate']).then((meta) => {
      const d = meta?.DateTimeOriginal || meta?.CreateDate;
      setSourceDate(d instanceof Date && !isNaN(d) ? d : null);
    }).catch(() => setSourceDate(null));

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      setCapturedImage(dataUrl);
      setPdfNotice(null);
      setEditorMode('straighten');
      // Evaluate blur for uploaded images too
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        setCapturedBlurry(computeBlurScore(c) < BLUR_THRESHOLD);
      };
      img.src = dataUrl;
      stopCamera();
      setPhase('pin');
    };
    reader.readAsDataURL(file);
  }

  async function handlePinComplete(pins) {
    setCorners(pins);
    setProcessing(true);
    setProcessingMsg(t('scanner.straightening'));
    setPhase('processing');

    try {
      const { blob, url } = await processImage(capturedImage, pins, filterMode === 'scan');
      setProcessedBlob(blob);
      setProcessedUrl(url);
      setPhase('preview');
    } catch (err) {
      console.error('Processing error:', err);
      setPhase('pin');
    } finally {
      setProcessing(false);
    }
  }

  function handleUsePhoto() {
    const d = sourceDate || new Date();
    const offsetMs = d.getTimezoneOffset() * 60000;
    const localIso = new Date(d.getTime() - offsetMs).toISOString().slice(0, 16);
    setForm((prev) => ({ ...prev, datetime: localIso }));
    setPhase('review');
  }

  async function handleToggleFilter() {
    if (!capturedImage || !corners) return;
    const newMode = filterMode === 'scan' ? 'normal' : 'scan';
    setFilterMode(newMode);
    const { blob, url } = await processImage(capturedImage, corners, newMode === 'scan');
    setProcessedBlob(blob);
    setProcessedUrl(url);
  }

  async function handleSave() {
    if (!processedBlob) return;
    setProcessing(true);
    setProcessingMsg(t('scanner.saving'));

    try {
      localStorage.setItem(STICKY_KEYS.group, form.group);
      localStorage.setItem(STICKY_KEYS.currency, form.currency);

      const dateValue = form.datetime || new Date().toISOString().slice(0, 16);
      await uploadReceipt(processedBlob, { ...form, date: dateValue });
      navigate('/');
    } catch (err) {
      console.error('Upload failed:', err);
      setProcessing(false);
    }
  }

  // Compute polygon points (in 0..100 percentage) for the live overlay.
  // The video uses object-fit:cover, so we need to translate native coords
  // through the visible crop to overlay coords.
  function computeOverlayPolygon() {
    if (!liveCorners || !liveVideoSize.w) return null;
    return liveCorners.map((c) => ({
      x: (c.x / liveVideoSize.w) * 100,
      y: (c.y / liveVideoSize.h) * 100,
    }));
  }

  const livePolygon = computeOverlayPolygon();

  return (
    <div className="scanner-screen" data-phase={phase}>
      {phase === 'camera' && cameraMode === 'live' && (
        <>
          <header className="scanner-header">
            <button className="back-btn" onClick={() => navigate('/')}>&larr; {t('scanner.back')}</button>
            <h1>{t('scanner.title')}</h1>
          </header>
          <div className="camera-view">
            <video ref={videoRef} playsInline muted className="camera-feed" />
            {!livePolygon && (
              <div className="guide-overlay">
                <div className="guide-rect" />
              </div>
            )}
            {livePolygon && (
              <svg
                className="live-edge-overlay"
                viewBox={`0 0 ${liveVideoSize.w} ${liveVideoSize.h}`}
                preserveAspectRatio="xMidYMid slice"
              >
                <polygon
                  points={liveCorners.map((c) => `${c.x},${c.y}`).join(' ')}
                  fill="rgba(52, 168, 83, 0.15)"
                  stroke="#34a853"
                  strokeWidth={Math.max(3, liveVideoSize.w * 0.005)}
                  strokeLinejoin="round"
                />
              </svg>
            )}

            <div className="live-status-bar">
              {liveBlurry && (
                <div className="live-status live-status-warn">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  {t('scanner.blur_warning')}
                </div>
              )}
              {!liveBlurry && livePolygon && (
                <div className="live-status live-status-ok">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  {t('scanner.hold_steady')}
                </div>
              )}
              {!liveBlurry && !livePolygon && (
                <div className="live-status live-status-info">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  {t('scanner.searching')}
                </div>
              )}
            </div>

            <canvas ref={canvasRef} style={{ display: 'none' }} />
            <div className="camera-controls">
              <label className="upload-btn">
                {t('scanner.gallery')}
                <input type="file" accept="image/*,application/pdf" onChange={handleFileUpload} hidden />
              </label>
              <button className="capture-btn" onClick={handleCapture}>
                <div className="capture-ring" />
              </button>
              <div style={{ width: 64 }} />
            </div>
          </div>
        </>
      )}

      {phase === 'camera' && cameraMode !== 'live' && (
        <>
          <header className="scanner-header">
            <button className="back-btn" onClick={() => navigate('/')}>&larr; {t('scanner.back')}</button>
            <h1>{t('scanner.title')}</h1>
          </header>
          <div className="scanner-launch">
            <div className="scanner-launch-card">
              <div className="scanner-launch-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                  <circle cx="12" cy="13" r="4"/>
                </svg>
              </div>
              <h2 className="scanner-launch-title">{t('scanner.launch_title')}</h2>
              <p className="scanner-launch-sub">{t('scanner.launch_sub')}</p>

              <label className="scanner-launch-primary">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                  <circle cx="12" cy="13" r="4"/>
                </svg>
                {t('scanner.take_photo')}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileUpload}
                  hidden
                />
              </label>

              <label className="scanner-launch-secondary">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2"/>
                  <circle cx="8.5" cy="8.5" r="1.5"/>
                  <path d="m21 15-5-5L5 21"/>
                </svg>
                {t('scanner.gallery_or_pdf')}
                <input type="file" accept="image/*,application/pdf" onChange={handleFileUpload} hidden />
              </label>
            </div>
            <canvas ref={canvasRef} style={{ display: 'none' }} />
          </div>
        </>
      )}

      {phase === 'pin' && capturedImage && (
        <>
          {capturedBlurry && (
            <div className="blur-banner" role="status">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              {t('scanner.blur_warning_after')}
            </div>
          )}
          {pdfNotice && (
            <div className="pdf-banner" role="status">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              {t('scanner.pdf_multipage_notice', { n: pdfNotice.pageCount })}
            </div>
          )}
          {(() => {
            const modeToggle = (
              <div className="editor-mode-toggle" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorMode === 'straighten'}
                  className={editorMode === 'straighten' ? 'active' : ''}
                  onClick={() => setEditorMode('straighten')}
                >
                  {t('scanner.mode_straighten')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorMode === 'crop'}
                  className={editorMode === 'crop' ? 'active' : ''}
                  onClick={() => setEditorMode('crop')}
                >
                  {t('scanner.mode_crop')}
                </button>
              </div>
            );
            const cancelEditor = () => { setPhase('camera'); setCapturedImage(null); setCapturedBlurry(false); };
            return editorMode === 'crop' ? (
              <CropEditor
                imageSrc={capturedImage}
                onComplete={handlePinComplete}
                onCancel={cancelEditor}
                titleSlot={modeToggle}
              />
            ) : (
              <PinEditor
                imageSrc={capturedImage}
                onComplete={handlePinComplete}
                onCancel={cancelEditor}
                titleSlot={modeToggle}
              />
            );
          })()}
        </>
      )}

      {phase === 'processing' && (
        <div className="processing-view">
          <div className="spinner" />
          <p>{processingMsg}</p>
        </div>
      )}

      {phase === 'preview' && (
        <div className="preview-screen">
          <div className="preview-header">
            <button className="pin-header-btn pin-cancel-btn" onClick={() => { setPhase('camera'); setCapturedImage(null); setCapturedBlurry(false); }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              {t('scanner.retake')}
            </button>
            <h1 className="pin-header-title">{t('scanner.preview')}</h1>
            <button className="pin-header-btn pin-confirm-btn" onClick={handleUsePhoto}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              {t('scanner.use_photo')}
            </button>
          </div>
          <div className="preview-image-area">
            {processedUrl && <img src={processedUrl} alt="Processed receipt" className="preview-image" />}
          </div>
          <div className="preview-filter-bar">
            <label className="filter-switch">
              <input type="checkbox" checked={filterMode === 'scan'} onChange={handleToggleFilter} />
              <span className="filter-switch-track"><span className="filter-switch-thumb" /></span>
              {t('scanner.filter')}
            </label>
          </div>
        </div>
      )}

      {phase === 'review' && (
        <div className="review-screen">
          <div className="review-header">
            <button className="back-btn" onClick={() => setPhase('preview')}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
            </button>
            <h1 className="review-header-title">{t('scanner.new_receipt')}</h1>
          </div>

          <div className="review-image-compact">
            {processedUrl && <img src={processedUrl} alt="Processed receipt" />}
          </div>

          <div className="review-form">
            <div className="form-field">
              <label>{t('modal.merchant')}</label>
              <input
                value={form.merchant}
                onChange={(e) => setForm({ ...form, merchant: e.target.value })}
                placeholder={t('modal.merchant_placeholder')}
              />
            </div>

            <div className="form-field">
              <label>{t('modal.datetime')}</label>
              <input
                type="datetime-local"
                value={form.datetime}
                max={nowLocalISO()}
                onChange={(e) => setForm({ ...form, datetime: e.target.value })}
              />
            </div>

            <div className="form-field">
              <label>{t('modal.amount')}</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="0.00"
              />
              {!(isFinite(parseFloat(form.amount)) && parseFloat(form.amount) > 0) && (
                <span className="field-hint-error">{t('modal.amount_required')}</span>
              )}
            </div>

            <div className="form-field">
              <label>{t('modal.currency')}</label>
              <CurrencySelect
                value={form.currency}
                onChange={(code) => setForm({ ...form, currency: code })}
              />
            </div>

            <div className="form-field">
              <label>{t('modal.group')}</label>
              <GroupSelect
                value={form.group}
                onChange={(name) => setForm({ ...form, group: name })}
              />
            </div>

            <div className="form-field">
              <label>{t('modal.status')}</label>
              <StatusSelect
                value={form.status}
                onChange={(s) => setForm({ ...form, status: s })}
              />
            </div>

            <button
              className="btn-save-receipt"
              onClick={handleSave}
              disabled={processing || !(isFinite(parseFloat(form.amount)) && parseFloat(form.amount) > 0)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
              {processing ? t('scanner.saving') : t('scanner.save_receipt')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
