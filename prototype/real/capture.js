/* capture.js: camera, MediaPipe Tasks Vision (face + pose landmarks), and the per-slot gates.
   MediaPipe loads lazily from jsDelivr; its models load from Google's model bucket. Frames never leave the device. */
(() => {
'use strict';
const R = window.IPPLReal;
const MP_VER = '1.4.0';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MODELS = {
  face: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  pose: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
};
const ANALYZE_SIDE = 320;   // analysis resolution: enough for landmarks, ~1 ms of pixel work
const SHOT_SIDE = 1536;     // stored photo resolution

/* ---------- MediaPipe (lazy, retryable) ---------- */
let libP = null; const TASKS = {};
function lib() {
  if (!libP) libP = import(`${MP_BASE}/vision_bundle.mjs`)
    .then(async m => ({ m, fs: await m.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`) }))
    .catch(e => { libP = null; throw e; });
  return libP;
}
async function create(kind) {
  const { m, fs } = await lib();
  const C = kind === 'face' ? m.FaceLandmarker : m.PoseLandmarker;
  const opts = kind === 'face' ? { runningMode: 'IMAGE', numFaces: 1, outputFaceBlendshapes: true } : { runningMode: 'IMAGE', numPoses: 1 };
  try { return await C.createFromOptions(fs, Object.assign({ baseOptions: { modelAssetPath: MODELS[kind], delegate: 'GPU' } }, opts)); }
  catch (e) { return C.createFromOptions(fs, Object.assign({ baseOptions: { modelAssetPath: MODELS[kind], delegate: 'CPU' } }, opts)); }
}
function task(kind) {
  if (!TASKS[kind]) TASKS[kind] = create(kind).catch(e => { TASKS[kind] = null; throw e; });
  return TASKS[kind];
}
const state = { face: 'idle', pose: 'idle' };
async function loadModels(kinds) {
  await Promise.all(kinds.map(async k => {
    if (state[k] === 'ready') return;
    state[k] = 'loading';
    try { await task(k); state[k] = 'ready'; } catch (e) { state[k] = 'failed'; console.warn('[real] MediaPipe', k, e); }
  }));
  return Object.assign({}, state);
}

/* ---------- metrics ---------- */
const deg = r => r * 180 / Math.PI;
function faceInfo(res, W, H) {
  const lm = res && res.faceLandmarks && res.faceLandmarks[0]; if (!lm) return null;
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const p of lm) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  const L = lm[234], Rr = lm[454], N = lm[1], top = lm[10], chin = lm[152];
  /* yaw, positive = the person turned to their own left (nose moves to image-right in the unmirrored frame).
     Two estimates, averaged: the 3D cheek-to-cheek vector, and where the nose sits between the cheeks. */
  const yaw3d = deg(Math.atan2((Rr.z - L.z) * W, (Rr.x - L.x) * W));
  const ratio = (N.x - L.x) / ((Rr.x - L.x) || 1e-6);
  const yawNose = deg(Math.asin(R.clamp(2 * ratio - 1, -1, 1)));
  const pitch = deg(Math.atan2((chin.z - top.z) * W, (chin.y - top.y) * H));
  const bs = {}; const cats = res.faceBlendshapes && res.faceBlendshapes[0] && res.faceBlendshapes[0].categories;
  if (cats) for (const c of cats) bs[c.categoryName] = c.score;
  return {
    lm, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    yaw: Math.round((yaw3d + yawNose) / 2), yaw3d: Math.round(yaw3d), yawNose: Math.round(yawNose), pitch: Math.round(pitch),
    smile: ((bs.mouthSmileLeft || 0) + (bs.mouthSmileRight || 0)) / 2,
    blink: Math.max(bs.eyeBlinkLeft || 0, bs.eyeBlinkRight || 0),
  };
}
function poseInfo(res) {
  const lm = res && res.landmarks && res.landmarks[0]; if (!lm) return null;
  const v = i => (lm[i].visibility == null ? 1 : lm[i].visibility);
  const shY = (lm[11].y + lm[12].y) / 2;
  const top = Math.min(lm[0].y, shY) - Math.abs(shY - lm[0].y) * 0.9;
  const bottom = Math.max(lm[27].y, lm[28].y, lm[29] ? lm[29].y : 0, lm[30] ? lm[30].y : 0);
  return {
    lm, top, bottom, height: bottom - top,
    shoulders: v(11) > 0.5 && v(12) > 0.5,
    feet: v(27) > 0.4 && v(28) > 0.4 && bottom < 0.985,
    /* the person's left shoulder (11) is on image-right when they face the camera */
    facesCamera: lm[11].x > lm[12].x,
  };
}

/* ---------- per-slot gate ---------- */
function evaluate(slot, face, pose, q) {
  const C = []; const add = (id, ok, msg) => C.push({ id, ok: !!ok, msg });
  if (slot.kind === 'face') {
    if (!face) add('face', false, slot.profile ? 'Turn slowly; if the face is lost, tap Take photo' : 'Show your face to the camera');
    else {
      const cx = face.box.x + face.box.w / 2;
      add('near', face.box.h >= 0.26, 'Come a little closer');
      add('far', face.box.h <= 0.86, 'Move back a little');
      add('center', cx > 0.18 && cx < 0.82, 'Move your face to the middle');
      const [a, b] = slot.yaw;
      const turn = face.yaw < a ? (a > 0 ? 'Turn more to your left' : 'Turn back a little to your left') : (b < 0 ? 'Turn more to your right' : 'Turn back a little to your right');
      add('angle', face.yaw >= a && face.yaw <= b, turn);
      if (!slot.profile) add('level', Math.abs(face.pitch) <= 24, face.pitch > 0 ? 'Lift your chin a little' : 'Lower your chin a little');
      if (!slot.profile) add('eyes', face.blink < 0.55, 'Keep your eyes open');
      if (slot.smile) add('smile', face.smile >= 0.42, 'Bigger smile!');
      if (slot.id === 'faceFront') add('neutral', face.smile < 0.55, 'Relax your face for this one');
    }
  } else {
    if (!pose) add('body', false, 'Step back so your whole body is in the frame');
    else {
      add('shoulders', pose.shoulders, 'Show your shoulders');
      add('feet', pose.feet, 'Step back: your feet must be in the frame');
      add('head', pose.top > 0.005, 'Your head is cut off: step back or lower the phone');
      add('size', pose.height >= 0.5, 'Come a bit closer to the camera');
      if (slot.facing === 'front') add('facing', face || pose.facesCamera, 'Face the camera');
      else add('facing', !face, 'Turn around so the camera sees your back');
    }
  }
  if (q) for (const c of R.quality.checks(q)) add(c.id, c.ok, c.msg);
  const bad = C.find(c => !c.ok);
  return { ok: !bad, hint: bad ? bad.msg : 'Hold it…', checks: C };
}

let small = null;
function analyzeCanvas(cv, slot) {
  const W = cv.width, H = cv.height;
  const now = performance.now();
  let face = null, pose = null; const faceT = TASKS.face && state.face === 'ready', poseT = TASKS.pose && state.pose === 'ready';
  return Promise.all([faceT ? TASKS.face : null, (slot.kind === 'body' && poseT) ? TASKS.pose : null]).then(([fl, pl]) => {
    if (fl) face = faceInfo(fl.detect(cv), W, H);
    if (pl) pose = poseInfo(pl.detect(cv));
    let q = null;
    if (slot.kind === 'face' && face) {
      const b = face.box, px = b.w * 0.15, py = b.h * 0.15;
      q = R.quality.stats(cv, { x: b.x - px, y: b.y - py, w: b.w + 2 * px, h: b.h + 2 * py });
    } else q = R.quality.stats(cv);
    const models = slot.kind === 'face' ? !!fl : !!pl;
    const ev = models ? evaluate(slot, face, pose, q) : (() => { const c = R.quality.checks(q); const bad = c.find(x => !x.ok); return { ok: false, manual: true, hint: bad ? bad.msg : 'Line up, then tap Take photo', checks: c }; })();
    return { face, pose, q, ev, ms: Math.round(performance.now() - now), W, H };
  });
}
/* analyze a live video frame on a reused small canvas */
function analyzeVideo(video, slot) {
  const vw = video.videoWidth, vh = video.videoHeight; if (!vw || !vh) return Promise.resolve(null);
  const s = Math.min(1, ANALYZE_SIDE / Math.max(vw, vh)), w = Math.round(vw * s), h = Math.round(vh * s);
  if (!small) small = document.createElement('canvas');
  if (small.width !== w || small.height !== h) { small.width = w; small.height = h; }
  small.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, w, h);
  return analyzeCanvas(small, slot);
}

/* ---------- shots ---------- */
async function shotFromCanvas(full, a, slot, src) {
  const blob = await R.canvasToBlob(full, 'image/jpeg', 0.9);
  const m = a ? { yaw: a.face ? a.face.yaw : null, pitch: a.face ? a.face.pitch : null, smile: a.face ? Math.round(a.face.smile * 100) / 100 : null,
    sharp: a.q ? Math.round(a.q.sharp) : null, light: a.q ? Math.round(a.q.mean) : null, passed: !!(a.ev && a.ev.ok) } : {};
  const shot = { blob, w: full.width, h: full.height, src, at: Date.now(), metrics: m, warn: a && a.ev && !a.ev.ok ? a.ev.hint : '' };
  /* measure proportions only from a shot that passed its gate: a turned face or a cropped body gives wrong ratios */
  if (a && a.ev && a.ev.ok && slot.id === 'faceFront' && a.face) shot.geo = R.profile.faceGeo(a.face.lm, a.W, a.H);
  if (a && a.ev && a.ev.ok && slot.id === 'bodyFront' && a.pose) shot.geo = R.profile.bodyGeo(a.pose.lm);
  return shot;
}
function grabVideo(video) { return R.drawScaled(video, video.videoWidth, video.videoHeight, SHOT_SIDE); }
async function shotFromVideo(video, a, slot) { return shotFromCanvas(grabVideo(video), a, slot, 'camera'); }
async function shotFromFile(file, slot) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Choose an image file.');
  await loadModels(slot.kind === 'body' ? ['face', 'pose'] : ['face']);
  const full = await R.fileToCanvas(file, SHOT_SIDE);
  const a = await analyzeCanvas(R.drawScaled(full, full.width, full.height, 512), slot);
  return shotFromCanvas(full, a, slot, 'upload');
}

/* ---------- camera ---------- */
let stream = null;
async function startCamera(facing) {
  stopCamera();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This browser cannot open the camera here. Use Upload instead.');
  stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing || 'user', width: { ideal: 1920 }, height: { ideal: 1080 } } });
  return stream;
}
function stopCamera() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }

R.capture = { loadModels, modelState: () => Object.assign({}, state), analyzeVideo, analyzeCanvas, evaluate, shotFromVideo, shotFromFile,
  startCamera, stopCamera, stream: () => stream, MP_VER };
})();
