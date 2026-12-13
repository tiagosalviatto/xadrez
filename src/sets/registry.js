// registry.js — the piece sets and boards the game can show (ES module).
// Published by src/bridge.js as ns.sets and ns.boards (F3 contract items 1-2).
//
//   ns.sets.list               -> [{id:'classico', name:'CLÁSSICO'}, {id:'brinquedo', name:'BRINQUEDO'}]
//   ns.sets.status(id)         -> {state:'idle'|'loading'|'ready'|'error', pct:0..100, error?}
//   ns.sets.load(id, onProgress?) -> Promise<SetObj>   (idempotent; retried after an error)
//   ns.sets.get(id)            -> SetObj | null         (only once loaded)
//   ns.boards: same API; list [{id:'madeira'}, {id:'marmore'}], load -> Promise<BoardDef>
//
// Extras (not in the contract, safe to ignore): .default (id), .onChange(fn)
// -> unsubscribe, called with (id, status) on every state/progress change.
//
// SetObj   = {id, name, motion:'peso'|'elastico', makePiece(type, color), dispose()}
// BoardDef = {id, name, build(renderer) -> {id, group, object3d, setOrientation, dispose}}
//
// Nothing downloads at import time: Brinquedo and Madeira are procedural and
// resolve at once; Clássico (941 KB) and Mármore (528 KB) download on the
// first load() call (ENTRAR / COMEÇAR), with real download progress.

import * as THREE from 'three';
import { createBrinquedoSet } from './brinquedo.js?v=f3a';
import { loadGlb, createClassicoSet, CLASSICO_URL, CLASSICO_BYTES } from './classico.js?v=f3a';
import { createBoard, createMarbleBoard, MARMORE_URL, MARMORE_BYTES } from '../view/board.js?v=f3a';

function createRegistry(kind, defs) {
  const list = Object.freeze(defs.map((d) => Object.freeze({ id: d.id, name: d.name })));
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

export const sets = createRegistry('set', [
  {
    id: 'classico',
    name: 'CLÁSSICO',
    async load(onProgress) {
      const gltf = await loadGlb(CLASSICO_URL, CLASSICO_BYTES, onProgress);
      return createClassicoSet(THREE, gltf);
    },
  },
  {
    id: 'brinquedo',
    name: 'BRINQUEDO',
    load() {
      return createBrinquedoSet(THREE);   // synchronous: ready at once
    },
  },
]);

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
