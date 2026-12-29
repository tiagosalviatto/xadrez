// bridge.js — the ONE ES module of the page (contract item 1, F1).
//
// The rest of the page is classic scripts on window.Xadrez (ns). three.js and
// chess.js are ES modules, so this file imports them (import map in
// index.html: "three" and "three/addons/") and publishes:
//   ns.THREE, ns.Chess, ns.view3d, ns.sets, ns.boards (F3, src/sets/registry.js),
//   then ns.ready = true and the window event 'xadrez-ready'.
// Nothing here downloads a .glb: the Clássico pieces and the Mármore board
// start downloading only when the UI calls ns.sets.load / ns.boards.load.
// Classic scripts only touch ns.Chess / ns.view3d after that.
//
// Dynamic imports (not static ones) so a missing or broken file becomes
// ns.loadError + the 'xadrez-load-error' event instead of a module that
// silently never runs. src/ui.js also has a 12 s timeout for the case where
// this file itself never runs (old browser without import maps, network).
//
// Specifiers must match the ones inside src/view/*.js and src/sets/*.js
// exactly (same ?v=c1 everywhere), or the browser loads a second copy of
// the module (two boards.js = two sets of square helpers, two Brinquedo caches).

const ns = (window.Xadrez = window.Xadrez || {});

const t0 = performance.now();

Promise.all([
  import('three'),
  import('three/addons/environments/RoomEnvironment.js'),
  import('../vendor/chess-1.4.0.js'),
  import('./sets/brinquedo.js?v=c1'),
  import('./sets/registry.js?v=c1'),
  import('./view/vistas.js?v=c1'),
]).then(([THREE, envMod, chessMod, setMod, regMod, viewMod]) => {
  const view3d = viewMod.vistas || viewMod.default; // view3d.js + the flat board (vistas.js)
  if (typeof chessMod.Chess !== 'function') throw new Error('chess.js sem export Chess');
  if (!view3d || typeof view3d.mount !== 'function') throw new Error('view3d sem mount()');
  if (!regMod.sets || !regMod.boards) throw new Error('registry sem sets/boards');
  ns.THREE = THREE;
  ns.RoomEnvironment = envMod.RoomEnvironment;
  ns.Chess = chessMod.Chess;
  ns.createBrinquedoSet = setMod.createBrinquedoSet;
  ns.sets = regMod.sets;
  ns.boards = regMod.boards;
  ns.view3d = view3d;
  ns.loadMs = Math.round(performance.now() - t0);
  ns.ready = true;
  if (ns.diag) ns.diag.log('3D e regras carregados em ' + ns.loadMs + ' ms');
  window.dispatchEvent(new Event('xadrez-ready'));
}).catch((err) => {
  ns.loadError = String((err && err.message) || err);
  if (ns.diag) ns.diag.log('falha ao carregar o 3D: ' + ns.loadError);
  console.error('[bridge] falha ao carregar:', err);
  window.dispatchEvent(new Event('xadrez-load-error'));
});
