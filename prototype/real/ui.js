/* ui.js: the "Real me" screens inside the prototype's phone.
   The prototype renders a mount point per screen and calls IPPLReal.ui.sync(phone, screenId) after every render;
   this module owns everything inside the mount (its own state, events, camera loop). */
(() => {
'use strict';
const R = window.IPPLReal; const esc = R.esc, ic = R.ic;
const PF = R.profile, G = R.gen;

const U = {
  id: null, el: null, profile: null, loading: null,
  slot: 'faceFront', facing: 'user', cam: 'off', camErr: '', raf: 0, last: null, okSince: 0, cooldown: 0, capturing: false, auto: true,
  msg: null, prompt: '', edit: '', n: 1, aspect: '4:5', keyDraft: null, remember: null, models: [], renders: null, tick: 0,
};
let go = () => {};
R.init = o => { if (o && typeof o.go === 'function') go = o.go; if (o && 'askJSON' in o) G.askJSON = o.askJSON; };

/* ---------- profile ---------- */
function ensure() {
  if (U.profile || U.loading) return;
  U.loading = R.store.getProfile()
    .then(p => { U.profile = p || PF.blank(); })
    .catch(e => { U.profile = PF.blank(); say('err', e.message); })
    .finally(() => { U.loading = null; render(); });
}
function save() { U.profile.updatedAt = Date.now(); return R.store.putProfile(U.profile).catch(e => { say('err', 'Could not save on this device: ' + e.message); render(); }); }
function say(t, s) { U.msg = { t, s, at: U.id }; }
const msgHTML = () => U.msg && U.msg.at === U.id ? `<div class="rl-msg ${U.msg.t}" role="${U.msg.t === 'err' ? 'alert' : 'status'}">${esc(U.msg.s)}</div>` : '';
const img = (blob, alt) => blob ? `<img src="${R.url(blob)}" alt="${esc(alt)}">` : '';
async function act(fn) {
  try { await fn(); }
  catch (e) { say('err', e && e.name === 'AbortError' ? 'Cancelled.' : (e && e.message) || String(e)); }
  render();
}

/* ---------- views ---------- */
const V = {};
V['real-intro'] = () => {
  const p = U.profile, cov = PF.coverage(p), hasKey = !!G.settings().key;
  return `<h2>Real me</h2>
  <p class="sub">A photoreal you that keeps your real face in every picture you ask for.</p>
  <ol class="rl-steps">
    <li>8 guided photos: your face from 5 angles, a smile, and your body from the front and back. Checked live on this device.</li>
    <li>Gemini writes down your permanent traits. You fix anything it got wrong.</li>
    <li>You approve one identity sheet. The sheet, your photos and your traits together are your saved avatar.</li>
    <li>Type any status. Every picture is rendered from your avatar, and you can keep editing it.</li>
  </ol>
  <div class="safe">${ic('lock', 20)}<span>Your photos, key and pictures stay in this browser. They go to Google only when you press a generate button. You can delete everything from the Gallery.</span></div>
  <p class="rl-note">How "your weights" work here: Gemini does not train on you. Your sheet, photos and traits go with every prompt and hold your identity. A trained per-user model (LoRA) is the planned next provider.</p>
  <label class="rl-check"><input type="checkbox" data-rf="consent" ${p.consent ? 'checked' : ''}> These are photos of me, and I want a realistic avatar of myself.</label>
  ${msgHTML()}
  ${cov.got ? `<div class="rl-msg ok">Saved avatar${p.version ? ' v' + p.version : ''}: ${cov.got}/${cov.total} photos${p.identitySheet ? ', sheet approved' : ''}${p.descriptor ? ', traits saved' : ''}.</div>` : ''}
  <button type="button" class="btn" data-r="start">${cov.got ? 'Continue' : 'Start'}</button>
  ${cov.ready ? `<div class="rl-row"><button type="button" class="btn ghost" data-r="nav" data-to="real-create">${ic('sparkle')} Create</button><button type="button" class="btn ghost" data-r="nav" data-to="real-gallery">Gallery</button></div>` : ''}
  <button type="button" class="link" data-r="nav" data-to="real-key">${hasKey ? 'Change Gemini key and models' : 'Gemini key'}</button>`;
};

V['real-key'] = () => {
  const st = G.settings(); const k = U.keyDraft != null ? U.keyDraft : st.key; const rem = U.remember != null ? U.remember : R.store.remembered('key');
  const dl = (id, kind) => `<datalist id="${id}">${U.models.filter(m => m.kind === kind).map(m => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('')}</datalist>`;
  const D = (R.providers.get('gemini') || {}).DEFAULTS || {};
  return `<h2>Your Gemini key</h2>
  <p class="sub">Get one at Google AI Studio (Get API key). Image models need billing turned on for the key's project. The key goes only to Google, from this browser.</p>
  <div class="field"><label for="rl-key">API key</label><input class="inp" id="rl-key" type="password" data-rf="key" value="${esc(k)}" autocomplete="off" spellcheck="false" placeholder="AIza…"></div>
  <label class="rl-check"><input type="checkbox" data-rf="remember" ${rem ? 'checked' : ''}> Remember on this device (otherwise it is kept for this tab only)</label>
  <button type="button" class="btn ghost" data-r="check" ${G.busy ? 'disabled' : ''}>${ic('key')} Check key and list models</button>
  ${msgHTML()}
  <div class="field"><label for="rl-im">Image model</label><input class="inp" id="rl-im" list="rl-iml" data-rf="imageModel" value="${esc(st.imageModel)}" placeholder="${esc(D.image || '')}" spellcheck="false">${dl('rl-iml', 'image')}</div>
  <div class="field"><label for="rl-tm">Text model (reads your photos once)</label><input class="inp" id="rl-tm" list="rl-tml" data-rf="textModel" value="${esc(st.textModel)}" placeholder="${esc(D.text || '')}" spellcheck="false">${dl('rl-tml', 'text')}</div>
  <label class="rl-check"><input type="checkbox" data-rf="hires" ${st.hiRes ? 'checked' : ''}> 2K images (Gemini 3 image models)</label>
  <label class="rl-check"><input type="checkbox" data-rf="claudePlan" ${st.claudePlan ? 'checked' : ''}> Let Claude turn my status into a scene, when Claude is available here</label>
  <p class="rl-note">If a model is not available for your key, the page picks the closest one your key can use.</p>
  <button type="button" class="btn" data-r="saveKey">Save and continue</button>`;
};

V['real-capture'] = () => {
  const p = U.profile, s = PF.SLOT[U.slot], cov = PF.coverage(p), ms = R.capture.modelState();
  const off = U.cam === 'on' ? '' : `<div class="rl-off">${U.cam === 'starting' ? '<div class="rl-spin"></div><b>Opening the camera…</b>' :
    `${ic('camera', 34)}<b>${U.cam === 'denied' ? 'Camera blocked' : U.cam === 'error' ? 'Camera unavailable' : 'Camera is off'}</b>${U.camErr ? `<small>${esc(U.camErr)}</small>` : '<small>The picture stays on this device while you line up.</small>'}<button type="button" class="btn" data-r="cam">Start camera</button>`}</div>`;
  const mnote = ms.face === 'failed' ? 'Live pose checks could not load, so auto-capture is off. Line up and tap Take photo.' : (ms.face === 'loading' || ms.pose === 'loading') ? 'Loading live pose checks…' : '';
  return `<div class="rl-stage" data-rt="stage">
    <video playsinline muted autoplay class="${U.facing === 'user' ? 'mirror' : ''}"></video>
    <div class="rl-guide"><div class="${s.kind === 'face' ? 'oval' : 'body'}"></div></div>
    <div class="rl-hold" data-rt="hold"></div>
    ${U.cam === 'on' ? `<div class="rl-hint" data-rt="hint" aria-live="polite">${esc(s.tip)}</div><div class="rl-dbg" data-rt="dbg"></div>` : ''}
    <div class="rl-flash" data-rt="flash"></div>${off}
  </div>
  <div class="rl-slots" role="tablist" aria-label="Photos">${PF.SLOTS.map(x => { const sh = p.shots[x.id];
    return `<button type="button" role="tab" class="rl-slot ${sh ? 'done' : ''}" data-r="slot" data-slot="${x.id}" aria-current="${x.id === U.slot}" aria-label="${esc(x.label)}${sh ? ', done' : ''}"><span class="th">${sh ? img(sh.blob, '') : ic(x.kind === 'face' ? 'user' : 'camera', 18)}</span>${esc(x.short)}</button>`; }).join('')}</div>
  <div class="rl-pad">
    <p><b>${esc(s.label)}</b>. <span class="sub">${esc(s.tip)}</span></p>
    <div class="rl-checks" data-rt="checks"></div>
    ${msgHTML()}
    <div class="rl-row"><button type="button" class="btn" data-r="take" ${U.cam === 'on' ? '' : 'disabled'}>${ic('camera')} Take photo</button>
      <label class="btn ghost rl-filebtn">${ic('upload')} Upload<input type="file" accept="image/*" data-rf="upload" aria-label="Upload a photo for ${esc(s.label)}"></label></div>
    <div class="rl-row"><button type="button" class="btn ghost sm" data-r="flip">${ic('flip', 18)} Flip camera</button>
      <label class="rl-check" style="justify-content:flex-end"><input type="checkbox" data-rf="auto" ${U.auto ? 'checked' : ''}> Auto-capture</label></div>
    ${mnote ? `<p class="rl-note">${esc(mnote)}</p>` : ''}
    <button type="button" class="btn ${cov.got === cov.total ? '' : 'ghost'}" data-r="nav" data-to="real-review">Review photos (${cov.got}/${cov.total})</button>
  </div>`;
};

V['real-review'] = () => {
  const p = U.profile, cov = PF.coverage(p);
  const tile = s => { const sh = p.shots[s.id]; const m = sh && sh.metrics || {};
    return `<div class="rl-tile"><div class="im">${sh ? img(sh.blob, s.label) : ic(s.kind === 'face' ? 'user' : 'camera', 30)}</div>${sh && sh.warn ? `<span class="warn">${esc(sh.warn)}</span>` : ''}
      <div class="cap">${esc(s.label)}${s.req ? ' *' : ''}<small>${sh ? `${sh.src === 'upload' ? 'Uploaded' : 'Camera'}${m.yaw != null ? ` · ${m.yaw}°` : ''}${m.sharp != null ? ` · focus ${m.sharp}` : ''}` : 'Missing'}</small></div>
      <div class="acts"><button type="button" data-r="retake" data-slot="${s.id}">${sh ? 'Retake' : 'Take'}</button><label>Upload<input type="file" accept="image/*" data-rf="upload" data-slot="${s.id}" aria-label="Upload ${esc(s.label)}"></label>${sh ? `<button type="button" data-r="rm" data-slot="${s.id}" aria-label="Remove ${esc(s.label)}">${ic('trash', 15)}</button>` : ''}</div></div>`; };
  return `<h2>Your 8 photos</h2>
  <p class="sub">More angles = a truer you from every side. The straight-on face (*) is required.</p>
  <div class="rl-cov" role="img" aria-label="${cov.got} of ${cov.total} photos"><i style="width:${Math.round(cov.got / cov.total * 100)}%"></i></div>
  ${msgHTML()}
  <div class="rl-grid">${PF.SLOTS.map(tile).join('')}</div>
  <button type="button" class="btn" data-r="nav" data-to="real-traits" ${cov.ready ? '' : 'disabled'}>Next: your traits</button>`;
};

V['real-traits'] = () => {
  const p = U.profile, a = p.attributes, g = PF.geometry(p), words = PF.geoWords(g);
  const f = (k, label, ph, type) => `<div class="field"><label for="rl-a-${k}">${label}</label><input class="inp" id="rl-a-${k}" ${type ? `type="${type}" inputmode="numeric"` : ''} data-ra="${k}" value="${esc(a[k] || '')}" placeholder="${esc(ph)}"></div>`;
  return `<h2>Your traits</h2>
  <p class="sub">These words go with every picture. Gemini drafts them from your photos, and you correct anything that is wrong.</p>
  <button type="button" class="btn ghost" data-r="describe" ${G.busy ? 'disabled' : ''}>${ic('sparkle')} Describe me from my photos</button>
  ${busyHTML()}${msgHTML()}
  <div class="field"><label for="rl-desc">Permanent traits</label><textarea class="inp" id="rl-desc" data-rf="descriptor" rows="6" placeholder="Face shape, eyes, brows, nose, lips, skin, freckles or moles, hair, build…">${esc(p.descriptor)}</textarea></div>
  <div class="rl-grid">${f('age', 'Age', 'e.g. 30s')}${f('heightCm', 'Height (cm)', 'e.g. 165', 'number')}${f('build', 'Build', 'e.g. slim, athletic')}${f('skin', 'Skin', 'tone and undertone')}${f('eyes', 'Eyes', 'color and shape')}${f('glasses', 'Glasses', 'none')}</div>
  ${f('hair', 'Hair', 'color, highlights, texture, length')}
  ${f('marks', 'Marks', 'freckles, moles, scars, tattoos, with position')}
  <div class="field"><label for="rl-outfit">Default outfit</label><input class="inp" id="rl-outfit" data-rf="outfit" value="${esc(p.defaults.outfit)}" placeholder="Empty = the clothes in my full-body photo"></div>
  <h3>Measured on your device</h3>
  <div class="rl-geo">${words.length ? esc(words.join(', ')) + (g.face ? `\nface L/W ${g.face.faceLW} · eye gap ${g.face.eyeGap} · jaw ${g.face.jawW} · mouth ${g.face.mouthW}` : '') + (g.body ? `\nshoulder/hip ${g.body.shoulderHip} · legs ${Math.round(g.body.legShare * 100)}%` : '') : 'Take the straight-on face and full-body photos with live checks on, and the proportions are measured here.'}</div>
  <button type="button" class="btn" data-r="saveTraits">Save traits</button>`;
};

V['real-sheet'] = () => {
  const p = U.profile, sh = p.sheetDraft || p.identitySheet;
  const stale = p.identitySheet && p.sheetAt && Object.values(p.shots).some(s => s.at > p.sheetAt);
  return `<h2>Identity sheet</h2>
  <p class="sub">One picture that pins down your look from the front, side and back. Once you approve it, it goes with every prompt as the main reference.</p>
  <div class="rl-pair"><div class="im">${p.shots.faceFront ? img(p.shots.faceFront.blob, 'Your straight-on photo') : 'No face photo'}</div><div class="im">${sh ? img(sh, p.sheetDraft ? 'New identity sheet, not approved yet' : 'Your approved identity sheet') : 'No sheet yet'}</div></div>
  ${p.identitySheet && !p.sheetDraft ? `<span class="rl-badge">${ic('check', 14, 3)} Approved · avatar v${p.version}</span>` : ''}
  ${stale ? '<div class="rl-msg">Your photos changed after this sheet was approved. Make a new one.</div>' : ''}
  ${busyHTML()}${msgHTML()}
  <button type="button" class="btn ${p.sheetDraft ? 'ghost' : ''}" data-r="sheet" ${G.busy ? 'disabled' : ''}>${ic('sparkle')} ${sh ? 'Make a new sheet' : 'Make my identity sheet'}</button>
  ${p.sheetDraft ? `<button type="button" class="btn" data-r="approve">${ic('check')} This is me: approve</button>` : ''}
  <p class="rl-note">Compare it with your photo on the left. If it does not look like you, fix your traits or retake photos, then make a new one.</p>
  <button type="button" class="${p.identitySheet ? 'btn' : 'link'}" data-r="nav" data-to="real-create">${p.identitySheet ? 'Continue to Create' : 'Skip for now: use my photos only'}</button>`;
};

const EXAMPLES = ['Ramen in Kyoto at night, so happy', 'Walking away down a Tel Aviv beach at sunset, seen from behind', 'Finished my last exam, celebrating with coffee', 'Side profile on a rooftop at golden hour', 'Hiking in the desert, full body', 'Close-up selfie in the rain, laughing'];
V['real-create'] = () => {
  const p = U.profile, s = G.session, cov = PF.coverage(p);
  if (!cov.ready) return `<h2>Imagine me…</h2><div class="rl-msg">Take your straight-on face photo first. Everything else builds on it.</div><button type="button" class="btn" data-r="nav" data-to="real-capture">Take my photos</button>`;
  const picked = s && s.lastBlob;
  const cands = s && !picked && s.candidates.length > 1 ? `<p class="sub">Pick the take that looks most like you. It is saved, and you can edit it.</p><div class="rl-cands">${s.candidates.map((c, i) => `<button type="button" data-r="pick" data-i="${i}" aria-label="Take ${i + 1}">${img(c.blob, 'Take ' + (i + 1))}</button>`).join('')}</div>` : '';
  const result = picked ? `<div class="rl-result">${img(s.lastBlob, 'You: ' + s.prompt)}</div>
    <div class="rl-refs">${s.refs.map(r => `<span>${esc(r.id)}</span>`).join('')}<span>${esc(s.plan.source === 'claude' ? 'scene by Claude' : 'scene on device')}</span><span>${esc(s.model)}</span>${s.edits.length ? `<span>${s.edits.length} edit${s.edits.length > 1 ? 's' : ''}</span>` : ''}</div>
    <div class="rl-row"><input class="inp" data-rf="edit" value="${esc(U.edit)}" placeholder="Change something: at night, add sunglasses…" aria-label="Edit this picture" maxlength="300"><button type="button" class="btn sm" data-r="edit" ${G.busy ? 'disabled' : ''} style="flex:none">${ic('edit', 18)} Edit</button></div>
    <a class="btn ghost" href="${R.url(s.lastBlob)}" download="real-me-${Date.now()}.${/png/.test(s.lastBlob.type) ? 'png' : 'jpg'}">${ic('download')} Download</a>` : '';
  return `<h2>Imagine me…</h2>
  <p class="sub">Write a status. Your saved avatar${p.version ? ' v' + p.version : ''} goes with it, so it is you in every picture.</p>
  <textarea class="inp" id="rl-prompt" data-rf="prompt" rows="3" maxlength="300" placeholder="e.g. Ramen in Kyoto at night, so happy" aria-label="Your status">${esc(U.prompt)}</textarea>
  <div class="chips row">${EXAMPLES.map((x, i) => `<button type="button" class="chip" data-r="ex" data-i="${i}">${esc(x)}</button>`).join('')}</div>
  <div class="rl-row"><select class="inp" data-rf="aspect" aria-label="Shape">${[['4:5', 'Post 4:5'], ['9:16', 'Story 9:16'], ['1:1', 'Square'], ['16:9', 'Wide 16:9']].map(([v, l]) => `<option value="${v}" ${U.aspect === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <select class="inp" data-rf="n" aria-label="Takes">${[1, 2, 3].map(n => `<option value="${n}" ${U.n === n ? 'selected' : ''}>${n} take${n > 1 ? 's' : ''}</option>`).join('')}</select></div>
  <button type="button" class="btn" data-r="gen" ${G.busy ? 'disabled' : ''}>${ic('sparkle')} Imagine</button>
  ${busyHTML(true)}${msgHTML()}${cands}${result}
  <button type="button" class="link" data-r="nav" data-to="real-gallery">My gallery</button>`;
};

V['real-gallery'] = () => {
  if (!U.renders) { R.store.listRenders().then(r => { U.renders = r; render(); }).catch(e => { U.renders = []; say('err', e.message); render(); }); return '<div class="rl-busy"><div class="rl-spin"></div>Loading…</div>'; }
  const t = U.renders.map(r => `<div class="rl-tile"><div class="im">${img(r.blob, r.prompt)}</div><div class="cap">${esc(r.prompt)}<small>v${r.profileVersion || 0}${r.edits && r.edits.length ? ` · +${r.edits.length} edit` : ''} · ${esc(r.model || '')}</small></div>
    <div class="acts"><a href="${R.url(r.blob)}" download="real-me-${r.ts}.${/png/.test(r.blob.type) ? 'png' : 'jpg'}" style="flex:1;height:30px;border-radius:9px;background:var(--app-chip);display:grid;place-items:center;color:var(--app-ink)" aria-label="Download">${ic('download', 15)}</a><button type="button" data-r="del" data-id="${r.id}" aria-label="Delete">${ic('trash', 15)}</button></div></div>`).join('');
  return `<h2>Gallery</h2>
  ${msgHTML()}
  ${t ? `<div class="rl-grid">${t}</div>` : '<p class="sub">Nothing yet. Your pictures appear here.</p>'}
  <button type="button" class="btn ghost" data-r="nav" data-to="real-create">${ic('sparkle')} Create</button>
  <h3>Your avatar file</h3>
  <p class="rl-note">Export moves your avatar (photos, traits, sheet and pictures) to another browser. The file contains your photos: keep it private.</p>
  <div class="rl-row"><button type="button" class="btn ghost sm" data-r="export">${ic('download', 18)} Export</button><label class="btn ghost sm rl-filebtn">${ic('upload', 18)} Import<input type="file" accept="application/json,.json" data-rf="import" aria-label="Import an avatar file"></label></div>
  <h3>Delete</h3>
  <button type="button" class="btn ghost" data-r="wipe" style="color:#E0234E">${ic('trash')} Delete everything on this device</button>`;
};

function busyHTML(skel) {
  if (!G.busy) return '';
  return `<div class="rl-busy" role="status"><div class="rl-spin"></div><span>${esc(G.stage)} <span data-rt="timer">${Math.round((performance.now() - G.t0) / 1000)}s</span></span><span style="flex:1"></span><button type="button" class="btn ghost sm" data-r="cancel">${ic('stop', 16)} Cancel</button></div>${skel ? '<div class="rl-skel" aria-hidden="true"></div>' : ''}`;
}

/* ---------- render / mount ---------- */
function render() {
  const el = U.el; if (!el || !el.isConnected || !U.id) return;
  if (!U.profile) { ensure(); el.innerHTML = '<div class="rl"><div class="rl-busy"><div class="rl-spin"></div>Loading your avatar…</div></div>'; return; }
  el.innerHTML = `<div class="rl ${U.id === 'real-capture' ? 'rl-cap' : ''}">${(V[U.id] || (() => ''))()}</div>`;
  if (U.id === 'real-capture') afterCapture();
}
function bind(el) {
  if (el._rl) return; el._rl = true;
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  el.addEventListener('change', onChange);
  el.addEventListener('keydown', e => { if (e.target.id === 'rl-prompt' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onClick({ target: el.querySelector('[data-r="gen"]') }); } });
}
function sync(root, id) {
  if (!id || !/^real-/.test(id)) { leave(); return; }
  const el = root && root.querySelector('[data-real]'); if (!el) return;
  if (id !== U.id) { if (U.msg && U.msg.at !== id) U.msg = null; }
  if (id !== 'real-capture') stopCam();
  U.id = id; U.el = el; bind(el); render();
}
function leave() { stopCam(); U.id = null; U.el = null; }
G.onChange(() => { if (U.el && U.el.isConnected && U.id !== 'real-capture') render(); });
setInterval(() => { if (!G.busy || !U.el) return; const t = U.el.querySelector('[data-rt="timer"]'); if (t) t.textContent = Math.round((performance.now() - G.t0) / 1000) + 's'; }, 500);

/* ---------- camera loop ---------- */
function startCam() {
  U.cam = 'starting'; U.camErr = ''; render();
  R.capture.loadModels(['face', 'pose']).then(() => { if (U.id === 'real-capture') paintNote(); });
  R.capture.startCamera(U.facing).then(() => {
    if (U.id !== 'real-capture') { R.capture.stopCamera(); U.cam = 'off'; return; }
    U.cam = 'on'; render();
  }).catch(e => {
    U.cam = e && e.name === 'NotAllowedError' ? 'denied' : 'error';
    U.camErr = U.cam === 'denied' ? 'Allow the camera for this site in your browser settings, or use Upload.' : (e && e.message) || 'Could not open the camera. Use Upload.';
    render();
  });
}
function stopCam() { if (U.raf) cancelAnimationFrame(U.raf); U.raf = 0; R.capture.stopCamera(); if (U.cam === 'on' || U.cam === 'starting') U.cam = 'off'; }
function paintNote() { if (U.id === 'real-capture' && !U.capturing) render(); }
function afterCapture() {
  const v = U.el.querySelector('video'); const s = R.capture.stream();
  if (!v || !s || U.cam !== 'on') return;
  v.srcObject = s; v.play().catch(() => {});
  if (!U.raf) loop();
}
function loop() {
  let busy = false, lastT = 0;
  const tick = t => {
    if (!U.el || !U.el.isConnected || U.id !== 'real-capture' || U.cam !== 'on') { U.raf = 0; return; }
    U.raf = requestAnimationFrame(tick);
    if (busy || t - lastT < 90 || document.hidden || U.capturing) return;
    const v = U.el.querySelector('video'); if (!v || v.readyState < 2) return;
    lastT = t; busy = true; const slot = PF.SLOT[U.slot];
    R.capture.analyzeVideo(v, slot).then(a => {
      busy = false; if (!a || U.capturing) return;
      a.slot = slot.id; U.last = a; paint(a, slot, t);
    }).catch(e => { busy = false; console.warn('[real] analyze', e); });
  };
  U.raf = requestAnimationFrame(tick);
}
function paint(a, slot, t) {
  const q = sel => U.el.querySelector(sel);
  const stage = q('[data-rt="stage"]'), hint = q('[data-rt="hint"]'), hold = q('[data-rt="hold"]'), checks = q('[data-rt="checks"]'), dbg = q('[data-rt="dbg"]');
  const ok = a.ev.ok && !a.ev.manual && performance.now() > U.cooldown;
  if (stage) stage.classList.toggle('ok', ok);
  const need = slot.kind === 'body' ? 1000 : 650;
  if (ok) { if (!U.okSince) U.okSince = t; } else U.okSince = 0;
  const held = U.okSince ? t - U.okSince : 0;
  if (hint) hint.textContent = performance.now() < U.cooldown ? 'Got it!' : a.ev.hint;
  if (hold) hold.style.width = (U.auto && ok ? Math.min(100, held / need * 100) : 0) + '%';
  if (checks) checks.innerHTML = a.ev.checks.map(c => `<span class="${c.ok ? 'ok' : ''}">${c.ok ? '✓' : '·'} ${esc(c.id)}</span>`).join('');
  if (dbg) dbg.textContent = a.face ? `yaw ${a.face.yaw}° · pitch ${a.face.pitch}° · focus ${Math.round(a.q.sharp)} · ${a.ms}ms` : a.pose ? `body ${Math.round(a.pose.height * 100)}% · ${a.ms}ms` : `${a.ms}ms`;
  if (U.auto && ok && held >= need) { U.okSince = 0; take(); }
}
async function take() {
  const v = U.el && U.el.querySelector('video'); const slot = PF.SLOT[U.slot];
  if (!v || !v.videoWidth) { say('err', 'The camera is not ready yet.'); render(); return; }
  U.capturing = true;
  const fl = U.el.querySelector('[data-rt="flash"]'); if (fl) { fl.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => fl.classList.remove('on'))); }
  try {
    const a = U.last && U.last.slot === slot.id ? U.last : null;
    setShot(slot.id, await R.capture.shotFromVideo(v, a, slot));
    advance();
  } catch (e) { say('err', e.message); }
  finally { U.capturing = false; render(); }
}
function setShot(id, shot) {
  const old = U.profile.shots[id]; if (old) R.revoke(old.blob);
  U.profile.shots[id] = shot; save();
}
function advance() {
  const next = PF.SLOTS.find(s => !U.profile.shots[s.id]);
  if (!next) { say('ok', 'All 8 photos done. Review them, then continue.'); stopCam(); go('real-review'); return; }
  U.slot = next.id; U.cooldown = performance.now() + 1300; U.okSince = 0; U.last = null;
}

/* ---------- events ---------- */
function onInput(e) {
  const t = e.target, f = t.dataset.rf, a = t.dataset.ra;
  if (a && U.profile) { U.profile.attributes[a] = t.value.slice(0, 200); return; }
  if (f === 'prompt') U.prompt = t.value.slice(0, 300);
  else if (f === 'edit') U.edit = t.value.slice(0, 300);
  else if (f === 'key') U.keyDraft = t.value.trim();
  else if (f === 'descriptor') U.profile.descriptor = t.value.slice(0, 1400);
  else if (f === 'outfit') U.profile.defaults.outfit = t.value.slice(0, 160);
}
function onChange(e) {
  const t = e.target, f = t.dataset.rf;
  if (f === 'consent') { U.profile.consent = t.checked; save(); return; }
  if (f === 'remember') { U.remember = t.checked; return; }
  if (f === 'imageModel' || f === 'textModel') { R.store.setSetting(f, R.clean(t.value), true); return; }
  if (f === 'hires') { R.store.setSetting('hires', t.checked ? '1' : '0', true); return; }
  if (f === 'claudePlan') { R.store.setSetting('claudePlan', t.checked ? '1' : '0', true); return; }
  if (f === 'auto') { U.auto = t.checked; U.okSince = 0; return; }
  if (f === 'aspect') { U.aspect = t.value; return; }
  if (f === 'n') { U.n = +t.value || 1; return; }
  if (f === 'upload') {
    const file = t.files && t.files[0]; const slot = PF.SLOT[t.dataset.slot || U.slot]; if (!file || !slot) return;
    if (!U.profile.consent) { say('err', 'First confirm on the Real me screen that these are photos of you.'); render(); return; }
    act(async () => {
      U.capturing = true;
      try { const shot = await R.capture.shotFromFile(file, slot); setShot(slot.id, shot); say(shot.warn ? 'err' : 'ok', shot.warn ? `${slot.label}: saved, but check it (${shot.warn}).` : `${slot.label}: saved.`); }
      finally { U.capturing = false; }
      if (U.id === 'real-capture') advance();
    });
    return;
  }
  if (f === 'import') {
    const file = t.files && t.files[0]; if (!file) return;
    act(async () => { const r = await R.store.importAll(await file.text()); if (r.profile) U.profile = r.profile; U.renders = null; say('ok', `Imported your avatar${r.count ? ` and ${r.count} pictures` : ''}.`); });
  }
}
function onClick(e) {
  const t = e.target && e.target.closest && e.target.closest('[data-r]'); if (!t || t.disabled) return;
  const r = t.dataset.r, p = U.profile;
  switch (r) {
    case 'nav': go(t.dataset.to); return;
    case 'start':
      if (!p.consent) { say('err', 'Tick the box to confirm these are photos of you.'); render(); return; }
      go(!G.settings().key ? 'real-key' : PF.coverage(p).got < PF.SLOTS.length ? 'real-capture' : p.descriptor ? 'real-create' : 'real-review'); return;
    case 'check': act(async () => {
      const key = (U.keyDraft != null ? U.keyDraft : G.settings().key) || ''; if (!key) throw new Error('Paste your key first.');
      U.models = await R.providers.get('gemini').listModels(key);
      const im = U.models.filter(m => m.kind === 'image').length;
      say(im ? 'ok' : 'err', im ? `Key works. ${im} image model${im > 1 ? 's' : ''} available: pick one below, or keep the default.` : 'The key works, but it lists no image models. Check billing or the model list.');
    }); return;
    case 'saveKey': {
      const key = U.keyDraft != null ? U.keyDraft : G.settings().key;
      if (!key) { say('err', 'Paste your key first.'); render(); return; }
      R.store.setSetting('key', key, U.remember != null ? U.remember : R.store.remembered('key')); U.keyDraft = null;
      go(PF.coverage(p).got < PF.SLOTS.length ? 'real-capture' : 'real-create'); return; }
    case 'cam': if (!p.consent) { say('err', 'First confirm on the Real me screen that these are photos of you.'); render(); return; } startCam(); return;
    case 'flip': U.facing = U.facing === 'user' ? 'environment' : 'user'; if (U.cam === 'on') startCam(); else render(); return;
    case 'slot': U.slot = t.dataset.slot; U.okSince = 0; U.last = null; U.cooldown = 0; render(); return;
    case 'take': take(); return;
    case 'retake': U.slot = t.dataset.slot; go('real-capture'); return;
    case 'rm': { const s = p.shots[t.dataset.slot]; if (s) { R.revoke(s.blob); delete p.shots[t.dataset.slot]; save(); render(); } return; }
    case 'describe': act(async () => {
      const d = await G.describe(p);
      p.descriptor = d.descriptor;
      for (const k of Object.keys(d.attributes)) if (d.attributes[k] && !p.attributes[k]) p.attributes[k] = d.attributes[k];
      await save(); say('ok', 'Draft ready. Read it and fix anything that is not you.');
    }); return;
    case 'saveTraits': act(async () => { p.version = (p.version || 0) + 1; await save(); say('ok', `Traits saved (avatar v${p.version}).`); go('real-sheet'); }); return;
    case 'sheet': act(async () => { const out = await G.sheet(p); p.sheetDraft = out.blob; await save(); say('ok', 'Does this look like you? Approve it, or make another one.'); }); return;
    case 'approve': act(async () => { if (p.identitySheet) R.revoke(p.identitySheet); p.identitySheet = p.sheetDraft; p.sheetDraft = null; p.sheetAt = Date.now(); p.version = (p.version || 0) + 1; await save(); say('ok', `Approved. This is avatar v${p.version}: it now goes with every prompt.`); }); return;
    case 'ex': U.prompt = EXAMPLES[+t.dataset.i] || ''; render(); return;
    case 'gen': act(async () => {
      const text = R.clean(U.prompt); if (!text) throw new Error('Write what is happening first.');
      U.msg = null; await G.render(p, text, { n: U.n, aspect: U.aspect });
      if (G.session.candidates.length === 1) await G.pick(p, 0);
      U.renders = null; U.edit = '';
    }); return;
    case 'pick': act(async () => { await G.pick(p, +t.dataset.i); U.renders = null; say('ok', 'Saved to your gallery.'); }); return;
    case 'edit': act(async () => { await G.edit(p, U.edit); U.edit = ''; U.renders = null; }); return;
    case 'cancel': G.cancel(); return;
    case 'del': act(async () => { const id = +t.dataset.id; const it = (U.renders || []).find(x => x.id === id); await R.store.deleteRender(id); if (it) R.revoke(it.blob); U.renders = null; }); return;
    case 'export': act(async () => {
      const json = await R.store.exportAll(); const b = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'real-me-avatar.json'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }); return;
    case 'wipe': {
      if (!window.confirm('Delete your photos, traits, sheet, pictures and saved key from this browser?')) return;
      act(async () => {
        stopCam(); G.cancel(); await R.store.wipe();
        Object.values((U.profile && U.profile.shots) || {}).forEach(s => R.revoke(s.blob));
        U.profile = PF.blank(); U.renders = []; G.session = null; U.prompt = U.edit = ''; U.keyDraft = null; U.models = [];
        say('ok', 'Everything was deleted from this browser.');
      }); return; }
  }
}

/* ---------- static previews for the flow board (no camera, no network) ---------- */
function preview(id) {
  const tiles = n => Array.from({ length: n }, (_, i) => `<div class="rl-tile"><div class="im">${ic(i < 6 ? 'user' : 'camera', 26)}</div><div class="cap">${esc(PF.SLOTS[i].label)}</div></div>`).join('');
  const P = {
    'real-intro': `<h2>Real me</h2><p class="sub">A photoreal you that keeps your real face in every picture.</p><ol class="rl-steps"><li>8 guided photos</li><li>Your traits</li><li>Approve your identity sheet</li><li>Type any status</li></ol><div class="safe">${ic('lock', 20)}<span>Stays in this browser until you generate.</span></div><button type="button" class="btn">Start</button>`,
    'real-key': `<h2>Your Gemini key</h2><div class="field"><label>API key</label><div class="inp" style="display:flex;align-items:center">••••••••••••</div></div><button type="button" class="btn ghost">${ic('key')} Check key and list models</button><button type="button" class="btn">Save and continue</button>`,
    'real-capture': `<div class="rl-stage"><div class="rl-off"><div class="rl-guide"><div class="oval"></div></div></div><div class="rl-hint">Turn more to your left</div></div><div class="rl-slots">${PF.SLOTS.map(s => `<span class="rl-slot"><span class="th">${ic('user', 18)}</span>${esc(s.short)}</span>`).join('')}</div>`,
    'real-review': `<h2>Your 8 photos</h2><div class="rl-cov"><i style="width:75%"></i></div><div class="rl-grid three">${tiles(6)}</div>`,
    'real-traits': `<h2>Your traits</h2><button type="button" class="btn ghost">${ic('sparkle')} Describe me from my photos</button><div class="rl-geo">oval face, wide-set eyes, full lips\nface L/W 1.31 · eye gap 0.27</div><div class="inp" style="height:90px"></div>`,
    'real-sheet': `<h2>Identity sheet</h2><div class="rl-pair"><div class="im">${ic('user', 30)}</div><div class="im">front · side · back</div></div><button type="button" class="btn">${ic('check')} This is me: approve</button>`,
    'real-create': `<h2>Imagine me…</h2><div class="inp" style="height:70px;padding:12px;color:var(--app-sub)">Ramen in Kyoto at night, so happy</div><button type="button" class="btn">${ic('sparkle')} Imagine</button><div class="rl-skel"></div>`,
    'real-gallery': `<h2>Gallery</h2><div class="rl-grid">${'<div class="rl-tile"><div class="im"></div><div class="cap">Ramen in Kyoto</div></div>'.repeat(4)}</div>`,
  };
  return `<div class="rl ${id === 'real-capture' ? 'rl-cap' : ''}">${P[id] || ''}</div>`;
}

R.ui = { sync, leave, preview, state: U };
})();
