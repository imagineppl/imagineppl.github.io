/* store.js: IndexedDB, on this device only.
   kv['profile'] = the avatar profile (shots and identity sheet as Blobs)
   renders      = saved images { id, ts, prompt, plan, model, profileVersion, refs, blob } */
(() => {
'use strict';
const R = window.IPPLReal;
const DB = 'ippl-real', VER = 1, LS_PREFIX = 'ippl.real.';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) { rej(new Error('This browser has no IndexedDB, so the avatar cannot be saved.')); return; }
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('renders')) d.createObjectStore('renders', { keyPath: 'id', autoIncrement: true });
    };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); dbp = null; }; res(d); };
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
async function run(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode); const s = t.objectStore(store);
    let out; const req = fn(s); if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Storage aborted (is the disk full?)'));
  });
}

/* Export format: JSON with Blobs as { $blob: mime, b64 }. Plain data otherwise. */
async function pack(v) {
  if (v instanceof Blob) return { $blob: v.type || 'image/jpeg', b64: await R.blobToB64(v) };
  if (Array.isArray(v)) return Promise.all(v.map(pack));
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = await pack(v[k]); return o; }
  return v;
}
function unpack(v) {
  if (v && typeof v === 'object' && typeof v.$blob === 'string' && typeof v.b64 === 'string') return R.b64ToBlob(v.b64, v.$blob);
  if (Array.isArray(v)) return v.map(unpack);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = unpack(v[k]); return o; }
  return v;
}

R.store = {
  getProfile: () => run('kv', 'readonly', s => s.get('profile')).then(p => p || null),
  putProfile: p => run('kv', 'readwrite', s => s.put(p, 'profile')),
  listRenders: () => run('renders', 'readonly', s => s.getAll()).then(a => (a || []).sort((x, y) => y.ts - x.ts)),
  addRender: r => run('renders', 'readwrite', s => s.add(r)),
  deleteRender: id => run('renders', 'readwrite', s => s.delete(id)),
  async exportAll() {
    const [profile, renders] = await Promise.all([this.getProfile(), this.listRenders()]);
    return JSON.stringify({ format: 'ippl-real-avatar', v: 1, exportedAt: new Date().toISOString(), profile: await pack(profile), renders: await pack(renders) });
  },
  async importAll(text) {
    let j; try { j = JSON.parse(text); } catch (e) { throw new Error('That file is not an avatar export.'); }
    if (!j || j.format !== 'ippl-real-avatar') throw new Error('That file is not an avatar export.');
    const profile = unpack(j.profile); const renders = unpack(j.renders || []);
    if (profile) await this.putProfile(profile);
    for (const r of renders) { const c = Object.assign({}, r); delete c.id; await this.addRender(c); }
    return { profile, count: renders.length };
  },
  async wipe() {
    const d = await open().catch(() => null); if (d) d.close(); dbp = null;
    await new Promise(res => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    for (const st of [localStorage, sessionStorage]) {
      try { Object.keys(st).filter(k => k.startsWith(LS_PREFIX)).forEach(k => st.removeItem(k)); } catch (e) { /* storage off */ }
    }
  },
  /* settings: API key lives in sessionStorage unless the user ticks "remember on this device" */
  getSetting(k) { try { return sessionStorage.getItem(LS_PREFIX + k) ?? localStorage.getItem(LS_PREFIX + k); } catch (e) { return null; } },
  setSetting(k, v, remember) {
    try {
      sessionStorage.removeItem(LS_PREFIX + k); localStorage.removeItem(LS_PREFIX + k);
      if (v != null && v !== '') (remember ? localStorage : sessionStorage).setItem(LS_PREFIX + k, v);
    } catch (e) { /* storage off: the value lives in memory only */ }
  },
  remembered(k) { try { return localStorage.getItem(LS_PREFIX + k) != null; } catch (e) { return false; } },
};
})();
