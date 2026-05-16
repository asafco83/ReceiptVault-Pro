export function detectDocumentCorners(imageSrc) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        resolve(detect(img));
      } catch (e) {
        console.error('Edge detection error:', e);
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageSrc;
  });
}

function detect(img) {
  // Downscale for performance
  const maxDim = 500;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);

  // Step 1: Grayscale
  const gray = grayscale(imageData);

  // Step 1b: Gaussian blur (5x5 kernel)
  const blurred = gaussianBlur5x5(gray, w, h);

  // Step 2: Canny edge detection
  const edges = canny(blurred, w, h, 50, 150);

  // Dilate to close small gaps in edges
  const dilated = dilate(edges, w, h);

  // Step 3: Find contours (boundary tracing)
  const contours = findContours(dilated, w, h);

  // Step 4: Sort by area, keep top 5
  contours.sort((a, b) => contourArea(b) - contourArea(a));
  const topContours = contours.slice(0, 5);

  // Step 5: Approximate each contour, find one with exactly 4 points
  for (const contour of topContours) {
    const perimeter = contourPerimeter(contour);
    const approx = approxPolyDP(contour, 0.02 * perimeter);

    if (approx.length === 4 && isConvex(approx)) {
      const area = Math.abs(contourArea(approx));
      const imgArea = w * h;
      if (area > imgArea * 0.05 && area < imgArea * 0.98) {
        // Order corners: TL, TR, BR, BL
        const ordered = orderCorners(approx);
        return ordered.map((c) => ({ x: c.x / scale, y: c.y / scale }));
      }
    }
  }

  return null;
}

// --- Step 1: Grayscale ---
function grayscale({ data, width, height }) {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    const j = i * 4;
    gray[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  }
  return gray;
}

// --- Step 1b: Gaussian Blur 5x5 ---
function gaussianBlur5x5(src, w, h) {
  const kernel = [
    1, 4, 7, 4, 1,
    4, 16, 26, 16, 4,
    7, 26, 41, 26, 7,
    4, 16, 26, 16, 4,
    1, 4, 7, 4, 1,
  ];
  const kSum = 273;
  const out = new Float32Array(w * h);

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      let sum = 0;
      for (let ky = -2; ky <= 2; ky++) {
        for (let kx = -2; kx <= 2; kx++) {
          sum += src[(y + ky) * w + (x + kx)] * kernel[(ky + 2) * 5 + (kx + 2)];
        }
      }
      out[y * w + x] = sum / kSum;
    }
  }
  // Copy border pixels
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (y < 2 || y >= h - 2 || x < 2 || x >= w - 2) {
        out[y * w + x] = src[y * w + x];
      }
    }
  }
  return out;
}

// --- Step 2: Canny Edge Detection ---
function canny(gray, w, h, lowT, highT) {
  // Sobel gradients
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  const mag = new Float32Array(w * h);
  const dir = new Float32Array(w * h);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const sx =
        -gray[i - w - 1] + gray[i - w + 1] +
        -2 * gray[i - 1] + 2 * gray[i + 1] +
        -gray[i + w - 1] + gray[i + w + 1];
      const sy =
        -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] +
        gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
      gx[i] = sx;
      gy[i] = sy;
      mag[i] = Math.sqrt(sx * sx + sy * sy);
      dir[i] = Math.atan2(sy, sx);
    }
  }

  // Non-maximum suppression
  const nms = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const angle = ((dir[i] * 180 / Math.PI) + 180) % 180;
      let n1 = 0, n2 = 0;

      if (angle < 22.5 || angle >= 157.5) {
        n1 = mag[i - 1]; n2 = mag[i + 1];
      } else if (angle < 67.5) {
        n1 = mag[i - w + 1]; n2 = mag[i + w - 1];
      } else if (angle < 112.5) {
        n1 = mag[i - w]; n2 = mag[i + w];
      } else {
        n1 = mag[i - w - 1]; n2 = mag[i + w + 1];
      }

      nms[i] = (mag[i] >= n1 && mag[i] >= n2) ? mag[i] : 0;
    }
  }

  // Hysteresis thresholding
  const edges = new Uint8Array(w * h);
  const STRONG = 2, WEAK = 1;

  for (let i = 0; i < w * h; i++) {
    if (nms[i] >= highT) edges[i] = STRONG;
    else if (nms[i] >= lowT) edges[i] = WEAK;
  }

  // Connect weak edges to strong ones
  let changed = true;
  while (changed) {
    changed = false;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (edges[i] !== WEAK) continue;
        if (
          edges[i - w - 1] === STRONG || edges[i - w] === STRONG || edges[i - w + 1] === STRONG ||
          edges[i - 1] === STRONG || edges[i + 1] === STRONG ||
          edges[i + w - 1] === STRONG || edges[i + w] === STRONG || edges[i + w + 1] === STRONG
        ) {
          edges[i] = STRONG;
          changed = true;
        }
      }
    }
  }

  // Final binary: only strong edges
  const result = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    result[i] = edges[i] === STRONG ? 1 : 0;
  }
  return result;
}

// --- Dilate ---
function dilate(bin, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (bin[i] || bin[i - 1] || bin[i + 1] || bin[i - w] || bin[i + w] ||
          bin[i - w - 1] || bin[i - w + 1] || bin[i + w - 1] || bin[i + w + 1]) {
        out[i] = 1;
      }
    }
  }
  return out;
}

// --- Step 3: Find Contours (Moore boundary tracing) ---
function findContours(binary, w, h) {
  const visited = new Uint8Array(w * h);
  const contours = [];

  // Moore neighborhood: 8 directions starting from right, going clockwise
  const dx = [1, 1, 0, -1, -1, -1, 0, 1];
  const dy = [0, 1, 1, 1, 0, -1, -1, -1];

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      // Look for unvisited boundary pixel (edge pixel with a non-edge neighbor to its left)
      if (!binary[i] || visited[i]) continue;
      if (binary[i - 1]) continue; // not a left boundary

      const contour = traceBoundary(binary, visited, w, h, x, y, dx, dy);
      if (contour.length >= 20) {
        contours.push(contour);
      }
    }
  }

  return contours;
}

function traceBoundary(binary, visited, w, h, startX, startY, dx, dy) {
  const contour = [];
  let x = startX, y = startY;
  let dir = 0; // start looking right
  const maxSteps = w * h;

  for (let step = 0; step < maxSteps; step++) {
    contour.push({ x, y });
    visited[y * w + x] = 1;

    // Search for next boundary pixel: start from (dir + 5) % 8 (backtrack direction + 1)
    let startDir = (dir + 5) % 8;
    let found = false;

    for (let d = 0; d < 8; d++) {
      const nd = (startDir + d) % 8;
      const nx = x + dx[nd];
      const ny = y + dy[nd];

      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;

      if (binary[ny * w + nx]) {
        x = nx;
        y = ny;
        dir = nd;
        found = true;
        break;
      }
    }

    if (!found) break;
    if (x === startX && y === startY && contour.length > 2) break;
  }

  return contour;
}

// --- Step 4: Contour metrics ---
function contourArea(points) {
  let area = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += points[i].x * points[j].y;
    area -= points[j].x * points[i].y;
  }
  return area / 2;
}

function contourPerimeter(points) {
  let perimeter = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = points[j].x - points[i].x;
    const dy = points[j].y - points[i].y;
    perimeter += Math.sqrt(dx * dx + dy * dy);
  }
  return perimeter;
}

// --- Step 5: Douglas-Peucker polygon simplification (approxPolyDP) ---
function approxPolyDP(contour, epsilon) {
  if (contour.length < 3) return contour;

  // For closed contours, find the two farthest points to start
  let maxDist = 0, idx1 = 0, idx2 = 0;
  for (let i = 0; i < contour.length; i++) {
    for (let j = i + 1; j < contour.length; j++) {
      const d = dist(contour[i], contour[j]);
      if (d > maxDist) { maxDist = d; idx1 = i; idx2 = j; }
    }
  }

  // Split contour into two halves and simplify each
  const part1 = [];
  const part2 = [];
  for (let i = idx1; i !== idx2; i = (i + 1) % contour.length) {
    part1.push(contour[i]);
  }
  part1.push(contour[idx2]);

  for (let i = idx2; i !== idx1; i = (i + 1) % contour.length) {
    part2.push(contour[i]);
  }
  part2.push(contour[idx1]);

  const simplified1 = douglasPeucker(part1, epsilon);
  const simplified2 = douglasPeucker(part2, epsilon);

  // Merge, removing duplicate junction points
  const result = [...simplified1];
  for (let i = 1; i < simplified2.length - 1; i++) {
    result.push(simplified2[i]);
  }

  return result;
}

function douglasPeucker(points, epsilon) {
  if (points.length <= 2) return points.slice();

  // Find the point farthest from the line between first and last
  let maxDist = 0, maxIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToLineDist(points[i], first, last);
    if (d > maxDist) { maxDist = d; maxIdx = i; }
  }

  if (maxDist > epsilon) {
    const left = douglasPeucker(points.slice(0, maxIdx + 1), epsilon);
    const right = douglasPeucker(points.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [first, last];
}

function pointToLineDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(p, a);
  const num = Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x);
  return num / Math.sqrt(lenSq);
}

function dist(a, b) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

// --- Utilities ---
function orderCorners(pts) {
  // Sort by sum (x+y) and difference (y-x) to get TL, TR, BR, BL
  const sorted = [...pts];
  const summed = sorted.map((p) => ({ ...p, s: p.x + p.y, d: p.y - p.x }));
  const tl = summed.reduce((a, b) => (a.s < b.s ? a : b));
  const br = summed.reduce((a, b) => (a.s > b.s ? a : b));
  const tr = summed.reduce((a, b) => (a.d < b.d ? a : b));
  const bl = summed.reduce((a, b) => (a.d > b.d ? a : b));
  return [tl, tr, br, bl];
}

function isConvex(pts) {
  const n = pts.length;
  if (n < 3) return false;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const o = pts[i];
    const a = pts[(i + 1) % n];
    const b = pts[(i + 2) % n];
    const cross = (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    if (cross !== 0) {
      if (sign === 0) sign = cross > 0 ? 1 : -1;
      else if ((cross > 0 ? 1 : -1) !== sign) return false;
    }
  }
  return true;
}
