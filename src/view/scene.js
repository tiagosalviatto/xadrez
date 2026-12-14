// scene.js — renderer, camera, lights and the on-demand render loop (ES module).
//
// Owns: WebGLRenderer (DPR = min(devicePixelRatio, cap); cap 2 by default,
// lowered by view3d's adaptive DPR through setMaxDpr), NeutralToneMapping,
// the PerspectiveCamera (posed by the rig of camera.js: preset/elevation/
// azimuth/zoom chosen by the player + gyro on top; zoom 1 = whole board across
// the width inside the free band between the UI bars), light v2 (RoomEnvironment at 0.5,
// warm key behind-left, cool fill front-right, mirrored for black), resize
// and WebGL context loss. It does NOT own the board or the pieces: the caller
// rebuilds those in hooks.onContextRestored (from its last position).
//
// Render on demand: nothing renders unless requestRender() is called; the
// loop keeps going only while hooks.onFrame(now) returns true (animations).
// Never put game or network logic in here (that is the 250 ms tick).

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createRig, FIT, LIMITS, PRESETS } from './camera.js?v=p1';

// Kept for the bench / console (the numbers now live in camera.js).
export const CAMERA = Object.freeze({
  ...FIT,
  ELEV: PRESETS.padrao.elev,   // PADRÃO preset (Tiago, F0 3rd round)
  MIN_ELEV: LIMITS.MIN_ELEV,
  MAX_ELEV: LIMITS.MAX_ELEV,
});

export const LIGHT = Object.freeze({
  env: 0.5,
  key: 2.6, keyColor: 0xfff1dc, keyPos: [-5, 9, -6],    // warm, behind-left of the player
  fill: 0.45, fillColor: 0xdbe6ff, fillPos: [6, 5, 8],  // cool, front-right
});

export const BACKGROUND = 0x0c0c0f; // F5c: the Palco's --palco (canvas and CSS are the same dark)
export const MAX_DPR = 2;

export function createStage(canvas, hooks = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (err) {
    throw new Error('WebGL indisponível: ' + (err && err.message || err));
  }
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const camera = new THREE.PerspectiveCamera(CAMERA.FOV, 1, 0.5, 400);
  const view = {
    orientation: 'w', yaw: 0, pitch: 0, dist: 30, offY: 0,
    insets: { top: 64, bottom: 96 },
    W: 0, H: 0, dpr: 1, px: null,
  };

  let scene = null;
  let envRT = null;
  let key = null, fill = null;
  let visible = true;
  let lost = false;
  let disposed = false;
  let rafPending = false;
  let rafId = 0;
  let maxDpr = MAX_DPR;        // F4: adaptive DPR cap (view3d), never above MAX_DPR
  const stats = { frames: 0, lost: 0, restored: 0, renderMs: 0, lastRenderMs: 0 };   // renderMs: CPU time inside render(), summed

  // ---------------------------------------------------------------- scene

  // Fresh scene with environment and lights. Called at mount and again after
  // a context restore (the PMREM render target does not survive the loss).
  function buildScene() {
    if (envRT) { envRT.dispose(); envRT = null; }
    scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    envRT = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = LIGHT.env;
    key = new THREE.DirectionalLight(LIGHT.keyColor, LIGHT.key);
    fill = new THREE.DirectionalLight(LIGHT.fillColor, LIGHT.fill);
    scene.add(key, key.target, fill, fill.target);
    placeLights();
    return scene;
  }

  // Given for the white player's view (+z = near side), mirrored for black so
  // both players get key behind-left and fill front-right.
  function placeLights() {
    if (!key) return;
    const s = view.orientation === 'b' ? -1 : 1;
    const kp = LIGHT.keyPos, fp = LIGHT.fillPos;
    key.position.set(kp[0] * s, kp[1], kp[2] * s);
    fill.position.set(fp[0] * s, fp[1], fp[2] * s);
    key.target.position.set(0, 0, 0);
    fill.target.position.set(0, 0, 0);
  }

  // ---------------------------------------------------------------- loop

  function requestRender() {
    if (rafPending || disposed) return;
    rafPending = true;
    rafId = requestAnimationFrame(frame);
  }

  function frame(now) {
    rafPending = false;
    let more = false;
    try {
      more = hooks.onFrame ? !!hooks.onFrame(now) : false;
    } catch (err) {
      console.error('[view3d] onFrame:', err);
    }
    if (visible && !lost && scene && view.W > 0) {
      const t = performance.now();
      renderer.render(scene, camera);
      stats.lastRenderMs = performance.now() - t;
      stats.renderMs += stats.lastRenderMs;
      stats.frames++;
    }
    if (more && visible) requestRender();
  }

  function setVisible(v) {
    visible = !!v;
    if (visible) { fit(); requestRender(); }
  }

  // ---------------------------------------------------------------- camera

  // The pose comes from the rig (camera.js): manual state (preset, elevation,
  // azimuth, zoom, target) + gyro offset on top, zoom 1 = the F1 framing.
  const rig = createRig(camera);
  const _v = new THREE.Vector3();

  function band(H) {
    const top = Math.max(0, view.insets.top);
    const bottom = H - Math.max(0, view.insets.bottom);
    if (bottom - top < H * FIT.BAND_MIN) return { top: 0, bottom: H };
    return { top, bottom };
  }

  // Size from getBoundingClientRect (the same rectangle pick.js maps taps
  // with), not clientWidth/Height (rounded integers): camera aspect, drawing
  // buffer and tap mapping all come from ONE measurement.
  function measure() {
    const r = canvas.getBoundingClientRect();
    return { W: r.width, H: r.height };
  }

  function fit() {
    if (disposed) return;
    const { W, H } = measure();
    if (!W || !H) return;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    if (W !== view.W || H !== view.H || dpr !== view.dpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(W, H, false);
    }
    view.W = W; view.H = H; view.dpr = dpr;
    rig.setFrame(W, H, band(H), view.orientation);
    rig.apply();
    view.dist = rig.fitFor(rig.state.elev).dist;
    view.offY = rig.fitFor(rig.state.elev).offY;
    measureSquares();
    if (hooks.onCameraChange) hooks.onCameraChange();
    requestRender();
  }

  // Re-applies the rig after a state change (gestures, presets, gyro).
  function updateCamera() {
    if (disposed || !view.W) return;
    rig.apply();
    measureSquares();
    if (hooks.onCameraChange) hooks.onCameraChange();
    requestRender();
  }

  // Pixels per square (CSS px) with the CURRENT pose (debug / bench HUD).
  function measureSquares() {
    const W = view.W, H = view.H;
    if (!W) return;
    const proj = (x, z) => {
      _v.set(x, 0, z).project(camera);
      return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H };
    };
    const sizeAt = (cx, cz) => {
      const xs = [], ys = [];
      for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
        const p = proj(cx + dx, cz + dz);
        xs.push(p.x); ys.push(p.y);
      }
      return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    };
    const nearZ = view.orientation === 'b' ? -3.5 : 3.5;
    view.px = { center: sizeAt(0.5, 0.5), near: sizeAt(0.5, nearZ), far: sizeAt(0.5, -nearZ) };
  }

  // F4: caps the pixel ratio (2 -> 1.5 -> 1.25). Resizes the drawing buffer
  // at once (call it right before a render: a resized buffer starts blank).
  function setMaxDpr(v) {
    const n = Number(v);
    maxDpr = isFinite(n) && n > 0 ? Math.min(MAX_DPR, Math.max(0.5, n)) : MAX_DPR;
    fit();
    return view.dpr;
  }

  function setOrientation(color) {
    view.orientation = color === 'b' ? 'b' : 'w';
    placeLights();
    fit();
  }

  function setInsets(ins) {
    if (!ins) return;
    if (typeof ins.top === 'number' && isFinite(ins.top)) view.insets.top = ins.top;
    if (typeof ins.bottom === 'number' && isFinite(ins.bottom)) view.insets.bottom = ins.bottom;
    fit();
  }

  // Gyroscope offset (degrees), added on top of the manual camera.
  function setTilt(yaw, pitch) {
    view.yaw = yaw;
    view.pitch = pitch;
    rig.setTilt(yaw, pitch);
    updateCamera();
  }

  // World point -> CSS px relative to the canvas.
  function project(x, y, z) {
    _v.set(x, y, z).project(camera);
    return { x: (_v.x + 1) / 2 * view.W, y: (1 - _v.y) / 2 * view.H, behind: _v.z > 1 };
  }

  // ---------------------------------------------------------------- resize

  let resizeTimer = 0;
  function onResize() {
    fit();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fit, 300);   // iOS reports the final size late
  }
  let ro = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(onResize);
    ro.observe(canvas);
  }
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);

  // ---------------------------------------------------------------- context loss

  function onLost(e) {
    e.preventDefault();
    lost = true;
    stats.lost++;
    try { if (hooks.onContextLost) hooks.onContextLost(); } catch (err) { console.error(err); }
  }

  // three.js re-inits its own GL state first (its listener was added in the
  // constructor, before ours); GPU-only content is rebuilt by the caller.
  function onRestored() {
    lost = false;
    stats.restored++;
    envRT = null;   // its GL texture is gone; do not dispose into the new context
    try {
      if (hooks.onContextRestored) hooks.onContextRestored();
    } catch (err) {
      console.error('[view3d] falha ao recriar a cena:', err);
    }
    fit();
    requestRender();
  }
  canvas.addEventListener('webglcontextlost', onLost, false);
  canvas.addEventListener('webglcontextrestored', onRestored, false);

  // ---------------------------------------------------------------- dispose

  function dispose() {
    disposed = true;
    if (rafPending) cancelAnimationFrame(rafId);
    rafPending = false;
    clearTimeout(resizeTimer);
    if (ro) ro.disconnect();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('orientationchange', onResize);
    if (window.visualViewport) window.visualViewport.removeEventListener('resize', onResize);
    canvas.removeEventListener('webglcontextlost', onLost, false);
    canvas.removeEventListener('webglcontextrestored', onRestored, false);
    if (envRT) envRT.dispose();
    envRT = null;
    scene = null;
    renderer.dispose();
  }

  return {
    renderer, camera, view, stats, rig,
    get scene() { return scene; },
    get lost() { return lost; },
    get visible() { return visible; },
    get maxDpr() { return maxDpr; },
    get rafPending() { return rafPending; },
    buildScene, requestRender, setVisible, fit, updateCamera, measureSquares, setOrientation, setInsets, setTilt, setMaxDpr,
    project, dispose,
  };
}
