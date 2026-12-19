/* ImaginePPL · Real me (photoreal avatar)
   core.js: namespace and small shared helpers. Classic script, loaded before the prototype's inline script. */
(() => {
'use strict';
const R = window.IPPLReal = window.IPPLReal || {};

R.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
R.clean = s => String(s || '').replace(/[\u0000-\u001F\u007F‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim();
R.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
R.sleep = ms => new Promise(r => setTimeout(r, ms));

/* Blob <-> base64 (no data: prefix) for the Gemini REST API and for export files */
R.blobToB64 = blob => new Promise((res, rej) => {
  const fr = new FileReader();
  fr.onload = () => res(String(fr.result).slice(String(fr.result).indexOf(',') + 1));
  fr.onerror = () => rej(fr.error);
  fr.readAsDataURL(blob);
});
R.b64ToBlob = (b64, type) => {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: type || 'application/octet-stream' });
};

/* Draw any image source into a canvas whose longest side is at most maxSide.
   Re-encoding through a canvas also strips EXIF (GPS, device) from uploads. */
R.drawScaled = (src, sw, sh, maxSide, mirror) => {
  const s = Math.min(1, maxSide / Math.max(sw, sh));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(sw * s)); cv.height = Math.max(1, Math.round(sh * s));
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (mirror) { g.translate(cv.width, 0); g.scale(-1, 1); }
  g.drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
};
R.canvasToBlob = (cv, type = 'image/jpeg', q = 0.9) => new Promise((res, rej) =>
  cv.toBlob(b => b ? res(b) : rej(new Error('Could not encode the image')), type, q));
R.fileToCanvas = async (file, maxSide) => {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try { return R.drawScaled(bmp, bmp.width, bmp.height, maxSide); } finally { if (bmp.close) bmp.close(); }
};
R.blobToCanvas = (blob, maxSide) => R.fileToCanvas(blob, maxSide);

/* One object URL per Blob, reused across re-renders. revoke() when a Blob is dropped. */
const URLS = new WeakMap();
R.url = blob => { if (!blob) return ''; let u = URLS.get(blob); if (!u) { u = URL.createObjectURL(blob); URLS.set(blob, u); } return u; };
R.revoke = blob => { const u = blob && URLS.get(blob); if (u) { URL.revokeObjectURL(u); URLS.delete(blob); } };

/* Tiny inline icons (same stroke style as the prototype) */
const P = {
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  flip: '<path d="M4 7h13l-3-3M20 17H7l3 3"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
};
R.ic = (n, s = 20, sw = 1.9) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
})();
