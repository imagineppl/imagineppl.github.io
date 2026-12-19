/* providers/index.js: the image-provider interface. The profile and UI never talk to a vendor directly.

   A provider implements:
     id, label, needsKey
     listModels(key)                                  -> [{ id, kind: 'image'|'text' }]
     describe({ images, key, model, signal })         -> { descriptor, attributes }   (vision -> text, once per profile)
     generate({ refs, identity, scene, aspect, history, key, model, signal })
                                                      -> { blob, text, turn }        (turn = opaque history entry for edits)

   Planned: 'fal-lora' trains real per-user LoRA weights (FLUX) from the same 8 shots and generates with them.
   Its descriptor is here so the UI can show it; it is not wired up yet. */
(() => {
'use strict';
const R = window.IPPLReal;
const REG = {};
R.providers = {
  register(p) { REG[p.id] = p; },
  get(id) { return REG[id] || null; },
  list() { return Object.values(REG); },
};
R.providers.register({ id: 'fal-lora', label: 'FLUX + your own LoRA (planned)', needsKey: true, planned: true,
  note: 'Trains real weights on your photos once (a few minutes), then every prompt uses them. Not wired up in this prototype yet.' });
})();
