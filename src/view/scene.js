// scene.js — renderer, camera, lights and the on-demand render loop (ES module).
//
// Owns: WebGLRenderer (DPR = min(devicePixelRatio, 2), NeutralToneMapping),
// the PerspectiveCamera (39 deg at rest, FOV 32, whole board across the width
// inside the free band between the UI bars), light v2 (RoomEnvironment at 0.5,
// warm key behind-left, cool fill front-right, mirrored for black), resize
// and WebGL context loss. It does NOT own the board or the pieces: the caller
// rebuilds those in hooks.onContextRestored (from its last position).
//
// Render on demand: nothing renders unless requestRender() is called; the
// loop keeps going only while hooks.onFrame(now) returns true (animations).
// Never put game or network logic in here (that is the 250 ms tick).

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const CAMERA = Object.freeze({
  FOV: 32,             // vertical FOV, degrees
  ELEV: 39,            // resting elevation above the board plane (Tiago, F0 3rd round)
  MIN_ELEV: 20,        // the tilt never goes flatter than this...
  MAX_ELEV: 59,        // ...nor steeper than this
  FIT_HALF: 4.25,      // half-size framed across the width: 8 squares + a sliver of frame
  FIT_NDC: 0.98,       // 1% side margin
  PIECE_TOP: 1.45,     // piece tops that must stay inside the band
  BAND_MIN: 0.4,       // free band smaller than this fraction of H => ignore insets (landscape)
});

export const LIGHT = Object.freeze({
  env: 0.5,
  key: 2.6, keyColor: 0xfff1dc, keyPos: [-5, 9, -6],    // warm, behind-left of the player
  fill: 0.45, fillColor: 0xdbe6ff, fillPos: [6, 5, 8],  // cool, front-right
});

export const BACKGROUND = 0x23262d;
const MAX_DPR = 2;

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
  const stats = { frames: 0, lost: 0, restored: 0 };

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
      renderer.render(scene, camera);
      stats.frames++;
    }
    if (more && visible) requestRender();
  }

  function setVisible(v) {
    visible = !!v;
    if (visible) { fit(); requestRender(); }
  }

  // ---------------------------------------------------------------- camera

  function placeCamera(dist, yawDeg, pitchDeg) {
    const elevDeg = Math.max(CAMERA.MIN_ELEV, Math.min(CAMERA.MAX_ELEV, CAMERA.ELEV + pitchDeg));
    const elev = THREE.MathUtils.degToRad(elevDeg);
    const az = (view.orientation === 'b' ? Math.PI : 0) + THREE.MathUtils.degToRad(yawDeg);
    camera.position.set(
      dist * Math.cos(elev) * Math.sin(az),
      dist * Math.sin(elev),
      dist * Math.cos(elev) * Math.cos(az),
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    return elevDeg;
  }

  const FIT_POINTS = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    FIT_POINTS.push(new THREE.Vector3(sx * CAMERA.FIT_HALF, 0, sz * CAMERA.FIT_HALF));
    FIT_POINTS.push(new THREE.Vector3(sx * 4, CAMERA.PIECE_TOP, sz * 3.5));
  }
  const _v = new THREE.Vector3();

  function projectedExtents() {
    let xMax = 0, yMin = Infinity, yMax = -Infinity;
    for (const pt of FIT_POINTS) {
      _v.copy(pt).applyMatrix4(camera.matrixWorldInverse);
      if (_v.z > -camera.near) return null;
      _v.applyMatrix4(camera.projectionMatrix);
      xMax = Math.max(xMax, Math.abs(_v.x));
      yMin = Math.min(yMin, _v.y);
      yMax = Math.max(yMax, _v.y);
    }
    return { xMax, yMin, yMax };
  }

  function band(H) {
    const top = Math.max(0, view.insets.top);
    const bottom = H - Math.max(0, view.insets.bottom);
    if (bottom - top < H * CAMERA.BAND_MIN) return { top: 0, bottom: H };
    return { top, bottom };
  }

  // Portrait framing: whole board across the width, then a view offset moves
  // the image into the free band between the UI bars (spike fitCamera).
  function fit() {
    if (disposed) return;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (W !== view.W || H !== view.H || dpr !== view.dpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(W, H, false);
    }
    view.W = W; view.H = H; view.dpr = dpr;
    camera.fov = CAMERA.FOV;
    camera.aspect = W / H;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();

    const b = band(H);
    const bandH = b.bottom - b.top;
    let lo = 4, hi = 600;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      placeCamera(mid, 0, 0);
      const e = projectedExtents();
      const ok = e && e.xMax <= CAMERA.FIT_NDC && (e.yMax - e.yMin) / 2 * H <= bandH * 0.98;
      if (ok) hi = mid; else lo = mid;
    }
    view.dist = hi;
    placeCamera(hi, 0, 0);
    const e = projectedExtents();
    const contentPx = (1 - (e.yMin + e.yMax) / 2) / 2 * H;   // content centre, px from top
    view.offY = contentPx - (b.top + b.bottom) / 2;
    camera.setViewOffset(W, H, 0, view.offY, W, H);
    camera.updateProjectionMatrix();
    measureSquares(W, H);
    placeCamera(view.dist, view.yaw, view.pitch);
    requestRender();
  }

  // Pixels per square (CSS px) at the neutral pose (debug / bench).
  function measureSquares(W, H) {
    const proj = (x, z) => {
      _v.set(x, 0, z).project(camera);
      return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H };
    };
    const sizeAt = (cx, cz) => ({
      w: Math.abs(proj(cx + 0.5, cz).x - proj(cx - 0.5, cz).x),
      h: Math.abs(proj(cx, cz + 0.5).y - proj(cx, cz - 0.5).y),
    });
    const nearZ = view.orientation === 'b' ? -3.5 : 3.5;
    view.px = { center: sizeAt(0, 0), near: sizeAt(0, nearZ), far: sizeAt(0, -nearZ) };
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

  function setTilt(yaw, pitch) {
    view.yaw = yaw;
    view.pitch = pitch;
    placeCamera(view.dist, yaw, pitch);
    requestRender();
  }

  // World point -> CSS px relative to the canvas (debug / bench taps).
  function project(x, y, z) {
    _v.set(x, y, z).project(camera);
    return { x: (_v.x + 1) / 2 * view.W, y: (1 - _v.y) / 2 * view.H };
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
    renderer, camera, view, stats,
    get scene() { return scene; },
    get lost() { return lost; },
    get visible() { return visible; },
    buildScene, requestRender, setVisible, fit, setOrientation, setInsets, setTilt,
    placeCamera, project, dispose,
  };
}
