/* profile.js: the avatar profile ("my weights"), the 8 capture slots, geometry from landmarks,
   the identity text sent with every prompt, and which reference photos each prompt needs. */
(() => {
'use strict';
const R = window.IPPLReal;

/* yaw: degrees, positive = the person turned to THEIR left. The preview is mirrored like a selfie, so "your left" reads naturally. */
const SLOTS = [
  { id: 'faceFront', label: 'Face, straight on', short: 'Front', kind: 'face', yaw: [-9, 9], req: true, tip: 'Look straight into the camera, neutral face, hair off your face.' },
  { id: 'face34L', label: 'Face, turned to your left', short: '¾ left', kind: 'face', yaw: [20, 45], tip: 'Turn your head about a third of the way to your left. Keep your eyes on the screen.' },
  { id: 'face34R', label: 'Face, turned to your right', short: '¾ right', kind: 'face', yaw: [-45, -20], tip: 'Now a third of the way to your right.' },
  { id: 'profL', label: 'Left profile', short: 'Profile L', kind: 'face', yaw: [52, 90], profile: true, tip: 'Turn all the way to your left, so the camera sees your side. Tap "Take photo" if it does not fire on its own.' },
  { id: 'profR', label: 'Right profile', short: 'Profile R', kind: 'face', yaw: [-90, -52], profile: true, tip: 'All the way to your right.' },
  { id: 'smile', label: 'Big smile', short: 'Smile', kind: 'face', yaw: [-12, 12], smile: true, tip: 'Straight on again, with your real, big smile.' },
  { id: 'bodyFront', label: 'Full body, front', short: 'Body', kind: 'body', facing: 'front', tip: 'Prop the phone up, step back until your feet are in the frame, arms relaxed.' },
  { id: 'bodyBack', label: 'Full body, back', short: 'Back', kind: 'body', facing: 'back', tip: 'Same spot, turn around so the camera sees your back.' },
];
const SLOT = Object.fromEntries(SLOTS.map(s => [s.id, s]));

function blank() {
  return {
    id: 'me', version: 0, createdAt: Date.now(), updatedAt: Date.now(),
    shots: {},                    // slotId -> { blob, w, h, src, at, metrics, geo? }
    attributes: { name: '', age: '', heightCm: '', skin: '', eyes: '', hair: '', marks: '', glasses: '', build: '' },
    descriptor: '',               // permanent physical traits, written by Gemini then edited by the user
    defaults: { outfit: '' },     // empty = "the clothes in my full-body photo"
    identitySheet: null,          // Blob, the approved anchor image
    sheetDraft: null,             // Blob, a generated sheet not yet approved
    consent: false,
  };
}

/* ---- geometry from landmarks (computed at capture; deterministic, no API call) ---- */
const d2 = (a, b, w, h) => Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
function faceGeo(lm, w, h) {
  const fw = d2(lm[234], lm[454], w, h) || 1;
  const r = v => Math.round(v * 100) / 100;
  return {
    faceLW: r(d2(lm[10], lm[152], w, h) / fw),   // face length / width
    eyeGap: r(d2(lm[133], lm[362], w, h) / fw),  // inner-eye-corner distance / face width
    eyeW: r(d2(lm[33], lm[263], w, h) / fw),     // outer-eye-corner distance / face width
    jawW: r(d2(lm[172], lm[397], w, h) / fw),    // jaw width / face width
    noseW: r(d2(lm[129], lm[358], w, h) / fw),
    mouthW: r(d2(lm[61], lm[291], w, h) / fw),
    lips: r(d2(lm[0], lm[17], w, h) / (d2(lm[61], lm[291], w, h) || 1)),
  };
}
function bodyGeo(lm) {
  const r = v => Math.round(v * 100) / 100;
  const sh = Math.hypot(lm[11].x - lm[12].x, lm[11].y - lm[12].y), hp = Math.hypot(lm[23].x - lm[24].x, lm[23].y - lm[24].y) || 1;
  const ankle = (lm[27].y + lm[28].y) / 2, hip = (lm[23].y + lm[24].y) / 2, shY = (lm[11].y + lm[12].y) / 2;
  const top = lm[0].y - (shY - lm[0].y) * 0.9;
  return { shoulderHip: r(sh / hp), legShare: r((ankle - hip) / ((ankle - top) || 1)) };
}
function geoWords(g) {
  const out = [];
  if (g.face) {
    const f = g.face;
    out.push(f.faceLW > 1.42 ? 'long face' : f.faceLW < 1.22 ? 'round, wide face' : 'oval face');
    if (f.eyeGap > 0.27) out.push('wide-set eyes'); else if (f.eyeGap < 0.21) out.push('close-set eyes');
    if (f.jawW > 0.84) out.push('broad jaw'); else if (f.jawW < 0.72) out.push('narrow, tapered jaw');
    if (f.lips > 0.42) out.push('full lips'); else if (f.lips < 0.28) out.push('thin lips');
  }
  if (g.body) out.push(g.body.shoulderHip > 1.35 ? 'shoulders clearly wider than hips' : g.body.shoulderHip < 1.1 ? 'hips about as wide as or wider than shoulders' : 'balanced shoulders and hips');
  return out;
}
function geometry(p) {
  const f = p.shots.faceFront && p.shots.faceFront.geo, b = p.shots.bodyFront && p.shots.bodyFront.geo;
  return { face: f || null, body: b || null };
}

/* ---- identity text: the fixed part of every prompt ---- */
function identityText(p) {
  const a = p.attributes || {}; const g = geometry(p);
  const attrs = [
    a.age && `age about ${a.age}`, a.heightCm && `height ${a.heightCm} cm`, a.build && `build: ${a.build}`,
    a.skin && `skin: ${a.skin}`, a.eyes && `eyes: ${a.eyes}`, a.hair && `hair: ${a.hair}`,
    a.glasses && `glasses: ${a.glasses}`, a.marks && `distinctive marks: ${a.marks}`,
  ].filter(Boolean);
  const words = geoWords(g);
  const nums = [g.face && `face L/W ${g.face.faceLW}, inner-eye gap ${g.face.eyeGap}, jaw ${g.face.jawW}, mouth ${g.face.mouthW} of face width`, g.body && `shoulder/hip ${g.body.shoulderHip}, legs ${Math.round(g.body.legShare * 100)}% of height`].filter(Boolean);
  return [
    'IDENTITY (fixed, never change):',
    p.descriptor ? R.clean(p.descriptor) : '',
    attrs.length ? 'Attributes: ' + attrs.join('; ') + '.' : '',
    words.length ? 'Measured from the photos: ' + words.join(', ') + ` (${nums.join('; ')}).` : '',
    'Default outfit: ' + (R.clean(p.defaults && p.defaults.outfit) || 'the clothes in the full-body reference photo') + ', unless the scene calls for other clothes.',
  ].filter(Boolean).join('\n');
}

/* ---- scene plan: what each prompt needs, from keywords (Claude can refine it, see generate.js) ---- */
const RX = {
  back: /\b(back|behind|from behind|walking away|rear|back view)\b|מאחור|גב/i,
  side: /\b(side|profile|side view)\b|פרופיל|מהצד/i,
  close: /\b(selfie|portrait|close[- ]?up|headshot|face)\b|סלפי|פורטרט|תקריב/i,
  full: /\b(full[- ]?body|walking|running|dancing|standing|jumping|hiking|outfit|wearing|dress|suit|beach|skiing|surfing|yoga|gym|stage|street)\b|הולכת|הולך|רוקדת|רוקד|רצה|רץ|לבושה|לבוש|שמלה|חוף/i,
};
function planLocal(text) {
  const t = String(text || '');
  const close = RX.close.test(t);
  return { scene: R.clean(t), needsBack: RX.back.test(t), needsProfile: RX.side.test(t), framing: close ? 'close' : RX.full.test(t) ? 'full' : 'medium', source: 'device' };
}

/* ---- which photos go with a prompt. Cost scales with images, so only send what helps. Max 6. ---- */
function refsFor(p, plan) {
  const s = p.shots, out = [];
  const add = (blob, label, id) => { if (blob && out.length < 6 && !out.some(r => r.id === id)) out.push({ id, label, blob }); };
  if (p.identitySheet) add(p.identitySheet, 'approved identity sheet of the person (front, side, back)', 'sheet');
  add(s.faceFront && s.faceFront.blob, 'face, straight on (primary likeness reference)', 'faceFront');
  if (plan.needsProfile) { add(s.profL && s.profL.blob, 'left profile', 'profL'); add(s.profR && s.profR.blob, 'right profile', 'profR'); }
  add(s.face34L && s.face34L.blob, 'face, three-quarter view', 'face34L');
  if (plan.framing !== 'close' || plan.needsBack) add(s.bodyFront && s.bodyFront.blob, 'full body, front (body shape, height, default clothes)', 'bodyFront');
  if (plan.needsBack) add(s.bodyBack && s.bodyBack.blob, 'full body from behind (hair and body from the back)', 'bodyBack');
  if (/smil|laugh|happy|joy|צוחק|מחייכ|שמח/i.test(plan.scene + ' ' + (plan.expression || ''))) add(s.smile && s.smile.blob, 'smiling (how this person smiles)', 'smile');
  add(s.face34R && s.face34R.blob, 'face, other three-quarter view', 'face34R');
  return out;
}

function coverage(p) {
  const got = SLOTS.filter(s => p && p.shots[s.id]).length;
  return { got, total: SLOTS.length, ready: !!(p && p.shots.faceFront) };
}

R.profile = { SLOTS, SLOT, blank, faceGeo, bodyGeo, geometry, geoWords, identityText, planLocal, refsFor, coverage };
})();
