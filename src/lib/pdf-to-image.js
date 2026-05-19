/**
 * Convert a PDF file into a high-quality raster that the rest of the receipt
 * pipeline can consume.
 *
 * Strategy: render PDF.js' vector layer to a canvas at the highest scale that
 * stays within cross-browser canvas-size limits, then export as lossless PNG
 * via a blob URL so we don't carry a multi-MB base64 string in JS state.
 *
 * Why render instead of extracting embedded images?  PDFs come in two flavors:
 * digital (text + vectors, no embedded raster) and scanned (one big embedded
 * image). Rendering the page handles both with one code path.
 */

// Lazy-load pdfjs-dist + its worker on first PDF, so image-only flows pay no
// bundle cost.
let _pdfjsPromise = null;

async function getPdfJs() {
  if (_pdfjsPromise) return _pdfjsPromise;
  _pdfjsPromise = (async () => {
    const pdfjs = await import('pdfjs-dist');
    // Vite turns ?url into a static asset URL; pdfjs uses it to spin up the
    // worker. Falling back to disableWorker would block the main thread on
    // every parse.
    const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    return pdfjs;
  })();
  return _pdfjsPromise;
}

// Conservative cross-browser canvas pixel cap. Chrome can do 268M, Safari is
// the tight constraint (~16M historically; newer versions higher). 16M keeps
// us safe on every modern device and still gives ~290 DPI on a US Letter.
const MAX_CANVAS_PIXELS = 16_000_000;

// Target render scale relative to PDF user units (72 DPI = scale 1).
// scale 4 → 288 DPI, plenty for receipts and OCR-friendly.
const TARGET_SCALE = 4;

// PDF metadata dates look like `D:YYYYMMDDHHmmSSOHH'mm'`. Parse loosely —
// timezone offset is ignored; we want a date close enough for autofill.
function parsePdfDate(s) {
  if (typeof s !== 'string') return null;
  const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(s);
  if (!m) return null;
  const [, Y, Mo = '01', D = '01', H = '00', Mi = '00', S = '00'] = m;
  const d = new Date(Number(Y), Number(Mo) - 1, Number(D), Number(H), Number(Mi), Number(S));
  return isNaN(d) ? null : d;
}

/**
 * Render page 1 of a PDF File to a lossless PNG blob URL.
 *
 * @param {File|Blob} file
 * @returns {Promise<{ url: string, revoke: () => void, sourceDate: Date|null, pageCount: number }>}
 *   `url` is a blob: URL — call `revoke()` once the consumer is done with it.
 */
export async function renderPdfFirstPage(file) {
  const pdfjs = await getPdfJs();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const page = await pdf.getPage(1);

  // Pick the largest scale that stays within MAX_CANVAS_PIXELS.
  const baseViewport = page.getViewport({ scale: 1 });
  const baseArea = baseViewport.width * baseViewport.height;
  const maxScale = Math.sqrt(MAX_CANVAS_PIXELS / baseArea);
  const scale = Math.min(TARGET_SCALE, maxScale);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d');
  // PDFs may have a transparent background; flatten onto white so downstream
  // edge detection / scan filter don't see ghost pixels.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport, intent: 'print' }).promise;

  let sourceDate = null;
  try {
    const meta = await pdf.getMetadata();
    sourceDate = parsePdfDate(meta?.info?.CreationDate) || parsePdfDate(meta?.info?.ModDate) || null;
  } catch {
    // Some PDFs don't expose metadata — fine.
  }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to encode PDF page to PNG');

  const url = URL.createObjectURL(blob);
  return {
    url,
    revoke: () => URL.revokeObjectURL(url),
    sourceDate,
    pageCount: pdf.numPages,
  };
}

export function isPdfFile(file) {
  if (!file) return false;
  if (file.type === 'application/pdf') return true;
  return /\.pdf$/i.test(file.name || '');
}
