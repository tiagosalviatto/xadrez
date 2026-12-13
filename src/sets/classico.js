// classico.js — "Clássico" set: the Poly Haven Chess Set (CC0, Riley Queen),
// prepared by tools/prep-classico.mjs into assets/classico/pecas-v1.glb
// (ES module).
//
//   import { loadGlb, createClassicoSet, CLASSICO_URL, CLASSICO_BYTES } from './classico.js?v=f4a';
//   const gltf = await loadGlb(CLASSICO_URL, CLASSICO_BYTES, (pct) => ...);
//   const set = createClassicoSet(THREE, gltf);
//   const wn = set.makePiece('n', 'w');   // new Object3D, base at y=0
//
// The download itself is driven by src/sets/registry.js (status, progress,
// idempotence); this file only knows how to fetch + parse a .glb with real
// progress and how to turn the parsed file into a SetObj.
//
// Asset conventions (checked by dev/asset-test.html): 12 nodes p_w..k_b, each
// one Mesh with an identity transform, pivot at the centre of the foot, base
// at y=0, 1 unit = 1 square, king 1.35 tall, white knight looking to -z and
// black to +z (already baked in the vertices: no rotation needed here).
//
// makePiece returns root (Group) > mesh (new Mesh sharing the template's
// geometry and material). Nothing per piece owns GPU data: removing a piece
// never disposes anything.

import * as THREE from 'three';

export const CLASSICO_URL = new URL('../../assets/classico/pecas-v1.glb', import.meta.url).href;
export const CLASSICO_BYTES = 941120;   // used when the server hides the size (gzip, no Content-Length)

const TYPES = 'pnbrqk';

// Art pass (F3): a knight that looks straight at the opponent is seen from
// behind (own side) or head-on (other side) by both players, and at ~42 px
// per square neither reads as a horse. Every knight is turned 60 degrees to
// its player's left (white toward -x, black toward +x): a three-quarter
// profile from either camera. The muzzle still points to the opponent's side
// (white z < 0, black z > 0), so the contract's facing holds. Only the inner
// mesh turns; root and the view's body wrapper stay free for the animations.
export const KNIGHT_TURN = Math.PI / 3;

// Materials: the raw Poly Haven ones are kept (base colour, normal map,
// roughness from the G channel of the ARM texture). Under light v2 the white
// pieces already read well (checked side by side on the bench: raising their
// environment reflection or lowering roughness changed almost nothing), so
// the only change is FrontSide: the pieces are closed solids and the raw file
// says doubleSided (back faces are never seen; half the fragment work).

let loaderPromise = null;
function getLoader() {
  // GLTFLoader (~110 KB) is only fetched when a .glb is first needed, never at boot.
  if (!loaderPromise) {
    loaderPromise = import('three/addons/loaders/GLTFLoader.js')
      .then((m) => new m.GLTFLoader())
      .catch((err) => { loaderPromise = null; throw err; });
  }
  return loaderPromise;
}

// A download that stops receiving bytes (phone switching networks, captive
// portal) never errors by itself: fetch / reader.read() just hang, the
// registry stays 'loading' forever and the lobby's start gate never opens
// (no 'error' = no "tap to retry"). So every network step races a watchdog:
// STALL_MS without a byte -> abort + error, and the registry allows a retry.
export const STALL_MS = 20000;

// Fetch with real download progress (stream reader), then GLTFLoader.parse.
// onProgress(pct) gets 0..99 while downloading/decoding and 100 at the end.
// Errors are Error objects with a message in Portuguese.
// opts.stallMs: watchdog (ms without progress) for tests; default STALL_MS.
export async function loadGlb(url, expectedBytes, onProgress, opts) {
  const report = (p) => { if (onProgress) { try { onProgress(p); } catch (e) { console.warn(e); } } };
  const stallMs = (opts && opts.stallMs > 0) ? opts.stallMs : STALL_MS;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const stalled = () => Object.assign(new Error('a conexão parou ao baixar ' + shortName(url)), { stalled: true });
  const isStall = (err) => !!((err && err.stalled) || (ctl && ctl.signal.aborted));
  // Resolves/rejects like p, or rejects with stalled() after stallMs (and
  // aborts the request, so the socket and the reader are released).
  const watch = (p, ms = stallMs) => new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      if (ctl) { try { ctl.abort(); } catch (e) { /* ignore */ } }
      reject(stalled());
    }, ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
  report(0);
  let res;
  try {
    res = await watch(fetch(url, ctl ? { signal: ctl.signal } : undefined));
  } catch (err) {
    if (isStall(err)) throw stalled();
    throw new Error('sem conexão ao baixar ' + shortName(url));
  }
  if (!res.ok) throw new Error('não foi possível baixar ' + shortName(url) + ' (HTTP ' + res.status + ')');

  // Content-Length is the size on the wire: with Content-Encoding it is not the
  // number of bytes the reader yields, so fall back to the known size.
  const len = Number(res.headers.get('content-length')) || 0;
  const encoded = !!res.headers.get('content-encoding');
  const total = (!encoded && len > 0) ? len : (expectedBytes || len || 0);

  let buf;
  if (res.body && typeof res.body.getReader === 'function' && total > 0) {
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    try {
      for (;;) {
        const { done, value } = await watch(reader.read());
        if (done) break;
        chunks.push(value);
        got += value.byteLength;
        // Download = 0..95 %, decode (parse + image decoding) = the last bit.
        report(Math.min(95, Math.floor(95 * got / total)));
      }
    } catch (err) {
      try { reader.cancel().catch(() => {}); } catch (e) { /* ignore */ }
      if (isStall(err)) throw stalled();
      throw new Error('a conexão caiu ao baixar ' + shortName(url));
    }
    const out = new Uint8Array(got);
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.byteLength; }
    buf = out.buffer;
  } else {
    try {
      // No stream reader (old browser): the whole body is one step, so the
      // watchdog gets more room (941 KB at ~25 KB/s is ~40 s).
      buf = await watch(res.arrayBuffer(), 4 * stallMs);
    } catch (err) {
      if (isStall(err)) throw stalled();
      throw new Error('a conexão caiu ao baixar ' + shortName(url));
    }
    report(95);
  }

  let loader;
  try {
    loader = await getLoader();
  } catch (err) {
    throw new Error('não foi possível carregar o leitor de modelos 3D');
  }
  const base = url.replace(/[^/]*$/, '');
  const gltf = await new Promise((resolve, reject) => {
    loader.parse(buf, base, resolve, (err) => {
      reject(new Error('arquivo 3D inválido: ' + shortName(url) + ' (' + ((err && err.message) || err) + ')'));
    });
  });
  report(100);
  return gltf;
}

function shortName(url) {
  return String(url).replace(/[?#].*$/, '').replace(/^.*\//, '');
}

// Turns the parsed pecas-v1.glb into a SetObj. Throws (Portuguese message) if
// a template node is missing.
export function createClassicoSet(THREE_, gltf) {
  const T3 = THREE_ || THREE;
  const templates = {};
  const missing = [];
  for (const c of ['w', 'b']) {
    for (const t of TYPES) {
      const node = gltf.scene.getObjectByName(t + '_' + c);
      const mesh = node && (node.isMesh ? node : node.getObjectByProperty('isMesh', true));
      if (!mesh) { missing.push(t + '_' + c); continue; }
      templates[t + c] = mesh;
    }
  }
  if (missing.length) throw new Error('peças Clássico incompletas (faltam ' + missing.join(', ') + ')');

  // Shared materials, tuned once.
  const mats = new Set();
  for (const k in templates) mats.add(templates[k].material);
  for (const k in templates) {
    const m = templates[k].material;
    if (m.userData.xadrezTuned) continue;
    m.userData.xadrezTuned = true;
    m.side = T3.FrontSide;
    m.name = 'classico-' + k[1];
    m.needsUpdate = true;
  }

  const heights = {};
  const triangles = {};
  for (const k in templates) {
    const g = templates[k].geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingSphere) g.computeBoundingSphere();
    heights[k] = +g.boundingBox.max.y.toFixed(4);
    triangles[k] = (g.index ? g.index.count : g.attributes.position.count) / 3;
  }

  function makePiece(type, color) {
    const tm = templates[type + color];
    if (!tm) throw new Error(`classico: peça desconhecida "${type}${color}"`);
    const root = new T3.Group();
    root.name = `classico-${color}${type}`;
    const mesh = new T3.Mesh(tm.geometry, tm.material);
    mesh.name = 'body';
    if (type === 'n') mesh.rotation.y = KNIGHT_TURN;
    root.add(mesh);
    root.userData = { set: 'classico', type, color, height: heights[type + color] };
    return root;
  }

  // Uploads the textures ahead of the first frame that shows the set (avoids a
  // hitch on the first render on slow phones). Optional; safe to call twice.
  function prepare(renderer) {
    if (!renderer || typeof renderer.initTexture !== 'function') return;
    for (const m of mats) {
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
        if (m[key]) renderer.initTexture(m[key]);
      }
    }
  }

  // Frees the GPU copies. The set stays usable (three.js uploads again on the
  // next render that uses it), so a stray piece left in a scene cannot crash.
  function dispose() {
    const tex = new Set();
    for (const m of mats) {
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[key]) tex.add(m[key]);
      m.dispose();
    }
    for (const t of tex) t.dispose();
    for (const k in templates) templates[k].geometry.dispose();
  }

  return {
    id: 'classico',
    name: 'CLÁSSICO',
    motion: 'peso',
    makePiece,
    prepare,
    dispose,
    info: { heights, triangles },
  };
}
