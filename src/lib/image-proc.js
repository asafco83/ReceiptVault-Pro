import { CONFIG } from '../config.js';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function perspectiveTransform(ctx, img, srcCorners, dstW, dstH) {
  const gridSize = Math.max(40, Math.ceil(Math.max(dstW, dstH) / 30));

  for (let gy = 0; gy < gridSize; gy++) {
    for (let gx = 0; gx < gridSize; gx++) {
      const u0 = gx / gridSize;
      const v0 = gy / gridSize;
      const u1 = (gx + 1) / gridSize;
      const v1 = (gy + 1) / gridSize;

      const srcPts = [
        bilinear(srcCorners, u0, v0),
        bilinear(srcCorners, u1, v0),
        bilinear(srcCorners, u1, v1),
        bilinear(srcCorners, u0, v1),
      ];

      const dx = Math.floor(u0 * dstW);
      const dy = Math.floor(v0 * dstH);
      const dx1 = Math.ceil(u1 * dstW);
      const dy1 = Math.ceil(v1 * dstH);
      const dw = dx1 - dx;
      const dh = dy1 - dy;

      const sx = srcPts[0].x;
      const sy = srcPts[0].y;
      const sw = srcPts[1].x - srcPts[0].x;
      const sh = srcPts[3].y - srcPts[0].y;

      if (sw > 0 && sh > 0 && dw > 0 && dh > 0) {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
      }
    }
  }
}

function bilinear(corners, u, v) {
  const top = lerp(corners[0], corners[1], u);
  const bot = lerp(corners[3], corners[2], u);
  return lerp(top, bot, v);
}

function lerp(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function boxBlur(pixels, width, height, radius) {
  const temp = new Float32Array(pixels.length);
  for (let y = 0; y < height; y++) {
    let sum = 0, count = 0;
    for (let x = 0; x <= radius && x < width; x++) { sum += pixels[y * width + x]; count++; }
    for (let x = 0; x < width; x++) {
      temp[y * width + x] = sum / count;
      const r = x + radius + 1;
      if (r < width) { sum += pixels[y * width + r]; count++; }
      const l = x - radius;
      if (l >= 0) { sum -= pixels[y * width + l]; count--; }
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0, count = 0;
    for (let y = 0; y <= radius && y < height; y++) { sum += temp[y * width + x]; count++; }
    for (let y = 0; y < height; y++) {
      pixels[y * width + x] = sum / count;
      const b = y + radius + 1;
      if (b < height) { sum += temp[b * width + x]; count++; }
      const t = y - radius;
      if (t >= 0) { sum -= temp[t * width + x]; count--; }
    }
  }
}

export function applyDocumentFilter(canvas) {
  const ctx = canvas.getContext('2d');
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { width, height, data } = imageData;

  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    const idx = i * 4;
    gray[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  }

  const radius = Math.max(20, Math.round(Math.max(width, height) * 0.04));
  const bg = new Float32Array(gray);
  boxBlur(bg, width, height, radius);
  boxBlur(bg, width, height, radius);
  boxBlur(bg, width, height, radius);

  for (let i = 0; i < gray.length; i++) {
    let val = (gray[i] / Math.max(bg[i], 1)) * 255;
    val = Math.min(val, 255);
    val = Math.pow(val / 255, 0.85) * 255;
    val = Math.max(0, Math.min(255, Math.round(val)));

    const idx = i * 4;
    data[idx] = val;
    data[idx + 1] = val;
    data[idx + 2] = val;
  }

  ctx.putImageData(imageData, 0, 0);
}

export async function processImage(imageSrc, corners, applyScanFilter = true) {
  const img = await loadImage(imageSrc);

  const widthTop = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y);
  const widthBot = Math.hypot(corners[2].x - corners[3].x, corners[2].y - corners[3].y);
  const heightLeft = Math.hypot(corners[3].x - corners[0].x, corners[3].y - corners[0].y);
  const heightRight = Math.hypot(corners[2].x - corners[1].x, corners[2].y - corners[1].y);

  let dstW = Math.round(Math.max(widthTop, widthBot));
  let dstH = Math.round(Math.max(heightLeft, heightRight));

  const maxDim = CONFIG.MAX_IMAGE_SIZE;
  if (dstW > maxDim || dstH > maxDim) {
    const scale = maxDim / Math.max(dstW, dstH);
    dstW = Math.round(dstW * scale);
    dstH = Math.round(dstH * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext('2d');

  perspectiveTransform(ctx, img, corners, dstW, dstH);

  if (applyScanFilter) {
    applyDocumentFilter(canvas);
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve({ blob, url: URL.createObjectURL(blob) });
    }, 'image/jpeg', 0.95);
  });
}
