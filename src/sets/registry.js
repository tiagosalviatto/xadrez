// registry.js — the piece sets and boards the game can show (ES module).
// Published by src/bridge.js as ns.sets and ns.boards (F3 contract items 1-2).
//
//   ns.sets.list               -> [{id:'classico', name:'CLÁSSICO'}, {id:'brinquedo', name:'BRINQUEDO'}]
//                                 (F5: built from src/sets/manifest.js, same order)
//   ns.sets.status(id)         -> {state:'idle'|'loading'|'ready'|'error', pct:0..100, error?}
//   ns.sets.load(id, onProgress?) -> Promise<SetObj>   (idempotent; retried after an error)
//   ns.sets.get(id)            -> SetObj | null         (only once loaded)
//   ns.boards: same API; list [{id:'madeira'}, {id:'marmore'}], load -> Promise<BoardDef>
//
// Extras (not in the contract, safe to ignore): .default (id), .onChange(fn)
// -> unsubscribe, called with (id, status) on every state/progress change.
// Sets only (F5): .manifest (the frozen entries of src/sets/manifest.js),
// .info(id) -> that set's entry (voice, credits, ui kit...) or null, and
// .def(id) -> the same with `base` resolved (route D).
//
// SetObj   = {id, name, motion, makePiece(type, color), dispose()}; motion is a
//            preset name ('peso' | 'elastico') or a spec object (motion.js)
// BoardDef = {id, name, build(renderer) -> {id, group, object3d, setOrientation, dispose}}
//
// Nothing downloads at import time: Brinquedo and Madeira are procedural and
// resolve at once; Clássico (941 KB) and Mármore (528 KB) download on the
// first load() call (ENTRAR / COMEÇAR), with real download progress.
//
// F5, adding a set: an entry in src/sets/manifest.js (+ its files). A .glb
// set needs nothing here (generic factory createGlbSet); a procedural set adds
// its module to PROCEDURAL below.

import * as THREE from 'three';
import './manifest.js?v=f4c';   // publishes window.Xadrez.setManifest (also a classic script)
import { createBrinquedoSet } from './brinquedo.js?v=f4c';
import { createLataoSet } from './latao.js?v=f4c';
import { loadGlb, createGlbSet, assetUrl } from './classico.js?v=f4c';
import { createBoard, createMarbleBoard, MARMORE_URL, MARMORE_BYTES } from '../view/board.js?v=f4c';
import { defineKind } from '../view/fx.js?v=f4c';

// Procedural set factories, by the manifest's `factory` key. Each gets THREE
// and must return the SetObj synchronously (ready as soon as load() returns).
const PROCEDURAL = {
  brinquedo: (T3) => createBrinquedoSet(T3),
  latao: (T3) => createLataoSet(T3),
};

function createRegistry(kind, defs) {
  const list = Object.freeze(defs.map((d) => Object.freeze({ id: d.id, name: d.name })));
  if (!defs.length) throw new Error('registry vazio: ' + kind);
  const byId = new Map(defs.map((d) => [d.id, d]));
  // id -> {state, pct, error, promise, value, progress:Set<fn>}
  const entries = new Map();
  const changeFns = new Set();
  const noun = kind === 'set' ? 'set de peças' : 'tabuleiro';

  function entry(id) {
    let e = entries.get(id);
    if (!e) {
      e = { state: 'idle', pct: 0, error: null, promise: null, value: null, progress: new Set() };
      entries.set(id, e);
    }
    return e;
  }

  function snapshot(e) {
    const s = { state: e.state, pct: e.pct };
    if (e.state === 'error') s.error = e.error;
    return s;
  }

  function emit(id, e) {
    for (const fn of e.progress) { try { fn(e.pct); } catch (err) { console.warn(err); } }
    const s = snapshot(e);
    for (const fn of changeFns) { try { fn(id, s); } catch (err) { console.warn(err); } }
  }

  function status(id) {
    if (!byId.has(id)) return { state: 'error', pct: 0, error: noun + ' desconhecido: ' + id };
    return snapshot(entry(id));
  }

  function get(id) {
    const e = entries.get(id);
    return e && e.state === 'ready' ? e.value : null;
  }

  function load(id, onProgress) {
    const def = byId.get(id);
    if (!def) return Promise.reject(new Error(noun + ' desconhecido: ' + id));
    const e = entry(id);
    if (e.state === 'ready') {
      if (onProgress) { try { onProgress(100); } catch (err) { console.warn(err); } }
      return Promise.resolve(e.value);
    }
    if (typeof onProgress === 'function') e.progress.add(onProgress);
    if (e.state === 'loading') {
      if (onProgress) { try { onProgress(e.pct); } catch (err) { console.warn(err); } }
      return e.promise;
    }
    // idle or error: (re)start. A procedural entry (Brinquedo, Madeira)
    // returns its value synchronously: it is 'ready' (and get() works) as soon
    // as load() returns. A download returns a Promise.
    const fail = (err) => {
      const msg = (err && err.message) || String(err);
      e.state = 'error';
      e.error = msg;
      e.promise = null;
      emit(id, e);
      e.progress.clear();
      console.warn('[registry] falha ao carregar ' + noun + ' ' + id + ':', err);
      return new Error('Não foi possível carregar o ' + noun + ' ' + def.name + ': ' + msg);
    };
    const succeed = (value) => {
      e.value = value;
      e.state = 'ready';
      e.pct = 100;
      emit(id, e);
      e.progress.clear();
      return value;
    };
    e.state = 'loading';
    e.pct = 0;
    e.error = null;
    let r;
    try {
      r = def.load((pct) => {
        const p = Math.max(0, Math.min(99, Math.round(pct)));
        if (p !== e.pct && e.state === 'loading') { e.pct = p; emit(id, e); }
      });
    } catch (err) {
      return Promise.reject(fail(err));
    }
    if (!r || typeof r.then !== 'function') {
      e.promise = Promise.resolve(succeed(r));
      return e.promise;
    }
    emit(id, e);
    e.promise = r.then(succeed, (err) => { throw fail(err); });
    return e.promise;
  }

  function onChange(fn) {
    changeFns.add(fn);
    return () => changeFns.delete(fn);
  }

  return { list, default: defs[0].id, status, load, get, onChange };
}

// ---------------------------------------------------------------- sets

const MANIFEST = (window.Xadrez && window.Xadrez.setManifest) || [];

// What SetObj.motion becomes: the manifest's motion, plus its particles.
export function motionOf(def) {
  if (!def.particles) return def.motion || 'peso';
  const m = def.motion;
  const spec = m && typeof m === 'object' ? { ...m } : { base: m || 'peso' };
  spec.particles = { ...(spec.particles || {}), ...def.particles };
  return Object.freeze(spec);
}

// Entry with `base` (route D): the base's fields, overridden by this entry's.
function fullDef(def) {
  if (!def.base) return def;
  const base = MANIFEST.find((d) => d.id === def.base);
  if (!base) throw new Error('set base desconhecido: ' + def.base);
  if (base.base) throw new Error('set base em cadeia: ' + def.id + ' -> ' + def.base + ' -> ' + base.base);
  const out = { ...base, ...def };
  delete out.base;
  if (def.motion && !def.particles) delete out.particles;   // the base's particles belong to the base's motion
  return out;
}

// One download per .glb file, shared by every set made from it (a set and its
// finishes). The promise is dropped after an error, so a retry downloads again.
const glbFiles = new Map();
function loadFile(def, onProgress) {
  const url = assetUrl(def.file);
  let p = glbFiles.get(url);
  if (!p) {
    p = loadGlb(url, def.bytes, onProgress);
    glbFiles.set(url, p);
    p.catch(() => { if (glbFiles.get(url) === p) glbFiles.delete(url); });
  } else if (onProgress) {
    p.then(() => { try { onProgress(100); } catch (err) { console.warn(err); } }, () => {});
  }
  return p;
}

// A NEW object per set (a factory may return a shared, cached SetObj, as
// createBrinquedoSet does: two manifest entries on one factory must not
// overwrite each other's id / motion). Methods are closures, so a shallow copy
// shares the geometry and materials.
function finish(setObj, def) {
  return { ...setObj, id: def.id, name: def.name, motion: motionOf(def) };
}

function setEntry(raw) {
  return {
    id: raw.id,
    name: raw.name,
    load(onProgress) {
      const def = fullDef(raw);
      for (const [name, kd] of Object.entries(def.fxKinds || {})) {
        const err = defineKind(name, kd);
        if (err) console.warn('[registry] ' + def.id + ': ' + err);
      }
      if (def.kind === 'procedural') {
        const make = PROCEDURAL[def.factory];
        if (!make) throw new Error('fábrica desconhecida: ' + def.factory);
        return finish(make(THREE), def);   // synchronous: ready at once
      }
      if (def.kind === 'glb') {
        return loadFile(def, onProgress).then((gltf) => finish(createGlbSet(THREE, gltf, def), def));
      }
      throw new Error('tipo de set desconhecido: ' + def.kind);
    },
  };
}

export const sets = createRegistry('set', MANIFEST.map(setEntry));
sets.manifest = MANIFEST;
sets.info = (id) => MANIFEST.find((d) => d.id === id) || null;
sets.def = (id) => { const d = sets.info(id); return d ? fullDef(d) : null; };   // with `base` resolved

// ---------------------------------------------------------------- boards

export const boards = createRegistry('board', [
  {
    id: 'madeira',
    name: 'MADEIRA',
    load() {   // synchronous: ready at once
      return Object.freeze({ id: 'madeira', name: 'MADEIRA', build: (renderer) => createBoard(renderer) });
    },
  },
  {
    id: 'marmore',
    name: 'MÁRMORE',
    async load(onProgress) {
      const gltf = await loadGlb(MARMORE_URL, MARMORE_BYTES, onProgress);
      // Fail here (status 'error'), not later inside view3d, if the file is wrong.
      if (!gltf.scene.getObjectByName('board')) throw new Error('arquivo sem o nó "board"');
      return Object.freeze({ id: 'marmore', name: 'MÁRMORE', build: (renderer) => createMarbleBoard(renderer, gltf) });
    },
  },
]);
