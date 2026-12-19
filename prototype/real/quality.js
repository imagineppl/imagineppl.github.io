/* quality.js: cheap per-frame image checks on a small canvas (<= 320 px), so they cost well under 1 ms.
   sharp = variance of the 4-neighbour Laplacian on luminance (higher = sharper)
   mean  = average luminance 0..255, clipHi / clipLo = share of blown-out / crushed pixels */
(() => {
'use strict';
const R = window.IPPLReal;

const T = R.QUALITY = { sharpMin: 28, meanMin: 65, meanMax: 205, clipHiMax: 0.10, clipLoMax: 0.20 };

function stats(cv, rect) {
  const g = cv.getContext('2d', { willReadFrequently: true });
  let x = 0, y = 0, w = cv.width, h = cv.height;
  if (rect) {
    x = Math.max(0, Math.floor(rect.x * cv.width)); y = Math.max(0, Math.floor(rect.y * cv.height));
    w = Math.min(cv.width - x, Math.ceil(rect.w * cv.width)); h = Math.min(cv.height - y, Math.ceil(rect.h * cv.height));
  }
  if (w < 8 || h < 8) return { sharp: 0, mean: 0, clipHi: 0, clipLo: 1 };
  const d = g.getImageData(x, y, w, h).data;
  const n = w * h; const Y = new Float32Array(n);
  let sum = 0, hi = 0, lo = 0;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const v = 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2];
    Y[i] = v; sum += v; if (v > 250) hi++; else if (v < 8) lo++;
  }
  let ls = 0, ls2 = 0, m = 0;
  for (let r = 1; r < h - 1; r++) {
    const o = r * w;
    for (let c = 1; c < w - 1; c++) {
      const i = o + c;
      const L = 4 * Y[i] - Y[i - 1] - Y[i + 1] - Y[i - w] - Y[i + w];
      ls += L; ls2 += L * L; m++;
    }
  }
  const lm = m ? ls / m : 0;
  return { sharp: m ? ls2 / m - lm * lm : 0, mean: sum / n, clipHi: hi / n, clipLo: lo / n };
}

/* returns [{ id, ok, msg }] for the light/focus part of the gate */
function checks(s) {
  return [
    { id: 'focus', ok: s.sharp >= T.sharpMin, msg: 'Hold still, the picture is blurry' },
    { id: 'light', ok: s.mean >= T.meanMin && s.clipLo <= T.clipLoMax, msg: 'Too dark: face a window or a lamp' },
    { id: 'glare', ok: s.mean <= T.meanMax && s.clipHi <= T.clipHiMax, msg: 'Too bright: step out of direct light' },
  ];
}

R.quality = { stats, checks };
})();
