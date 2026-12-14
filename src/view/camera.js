// camera.js — the manual camera of the 3D view (ES module, F1b).
//
// State (what the player chose, remembered in localStorage 'xadrez-view'):
//   preset  'padrao' | 'cima' | 'baixa'   (the last preset picked)
//   elev    elevation in degrees, 20..85
//   az      azimuth in degrees RELATIVE to the player's side (0 = own side
//           at the bottom), normalised to (-180, 180]
//   zoom    1..3 (1 = whole board framed between the UI bars, as in F1)
//   tx, tz  point of the board plane the camera looks at (zoom target)
//
// The rig turns that state + the frame (canvas size, free band between the
// UI bars, player orientation) + the gyroscope offset into the THREE camera
// pose. Zoom 1 framing is the F1 fit (whole board across the width, view
// offset into the band), recomputed for each elevation; it does NOT depend on
// the azimuth, so twisting never changes the scale (like a map). The gyro is
// added ON TOP of the manual pose, never replacing it.
//
// No DOM events here (gestures.js), no animation engine (view3d.js drives
// transitions through set()).

import * as THREE from 'three';

export const PRESETS = Object.freeze({
  padrao: Object.freeze({ elev: 39, label: 'PADRÃO' }),
  cima: Object.freeze({ elev: 85, label: 'DE CIMA' }),
  baixa: Object.freeze({ elev: 25, label: 'BAIXA' }),
});
export const PRESET_ORDER = Object.freeze(['padrao', 'cima', 'baixa']);

export const LIMITS = Object.freeze({
  MIN_ELEV: 20,
  MAX_ELEV: 85,
  MIN_ZOOM: 1,
  MAX_ZOOM: 3,
  SNAP_AZ: 8,            // released within this many degrees of the player's side => snap to it
  RECENTER_ZOOM: 1.06,   // released below this zoom => back to exactly 1 (centred)
  FINAL_MIN_ELEV: 12,    // with the gyro on top
  FINAL_MAX_ELEV: 88,
});

export const FIT = Object.freeze({
  FOV: 32,             // vertical FOV, degrees
  FIT_HALF: 4.10,      // half-size framed across the width: 8 squares + a sliver of frame (F5c: 4.25 -> 4.10, +3.7 % board; the frame is 0.45 wide, so only the frame gets thinner)
  FIT_NDC: 0.98,       // 1% side margin
  PIECE_TOP: 1.45,     // piece tops that must stay inside the band
  BAND_MIN: 0.4,       // free band smaller than this fraction of H => ignore insets (landscape)
  BOARD_HALF: 4,       // the zoom target never leaves the 8x8 squares
});

export const STORE_KEY = 'xadrez-view';

const D2R = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);

// (-180, 180]
export function normAz(a) {
  a = ((a % 360) + 360) % 360;
  return a > 180 ? a - 360 : a;
}

export function presetState(name) {
  const p = PRESETS[name] || PRESETS.padrao;
  return { preset: PRESETS[name] ? name : 'padrao', elev: p.elev, az: 0, zoom: 1, tx: 0, tz: 0 };
}

// Validates anything (localStorage, callers) into a state.
export function sanitize(s, fallback = presetState('padrao')) {
  s = s || {};
  const out = {
    preset: PRESETS[s.preset] ? s.preset : fallback.preset,
    elev: clamp(num(s.elev, fallback.elev), LIMITS.MIN_ELEV, LIMITS.MAX_ELEV),
    az: normAz(num(s.az, fallback.az)),
    zoom: clamp(num(s.zoom, fallback.zoom), LIMITS.MIN_ZOOM, LIMITS.MAX_ZOOM),
    tx: num(s.tx, fallback.tx),
    tz: num(s.tz, fallback.tz),
  };
  clampTarget(out);
  return out;
}

// The look-at point may wander at most R = 4*(1 - 1/zoom) from the centre:
// 0 at zoom 1 (so coming back to 1x recentres smoothly), 2.67 at 3x (the
// board edge then sits at the screen edge, never beyond).
export function clampTarget(s) {
  const R = FIT.BOARD_HALF * (1 - 1 / s.zoom);
  s.tx = clamp(s.tx, -R, R);
  s.tz = clamp(s.tz, -R, R);
  return s;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    return sanitize(JSON.parse(raw));
  } catch (err) {
    return null;
  }
}

export function saveState(s) {
  try {
    const r = (v, k) => Math.round(v * k) / k;
    localStorage.setItem(STORE_KEY, JSON.stringify({
      preset: s.preset, elev: r(s.elev, 100), az: r(s.az, 100), zoom: r(s.zoom, 1000), tx: r(s.tx, 1000), tz: r(s.tz, 1000),
    }));
  } catch (err) { /* private mode / quota: not remembering is fine */ }
}

export function createRig(camera) {
  const state = presetState('padrao');
  const frame = { W: 0, H: 0, top: 0, bottom: 0, base: 0 };   // base: 0 white, 180 black
  const tilt = { yaw: 0, pitch: 0 };
  let fitCache = { key: '', dist: 30, offY: 0 };

  const _v = new THREE.Vector3();
  const _ndc = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const FIT_POINTS = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    FIT_POINTS.push(new THREE.Vector3(sx * FIT.FIT_HALF, 0, sz * FIT.FIT_HALF));
    FIT_POINTS.push(new THREE.Vector3(sx * 4, FIT.PIECE_TOP, sz * 3.5));
  }

  // ---------------------------------------------------------------- pose

  function place(dist, elevDeg, azDeg, tx, tz) {
    const e = elevDeg * D2R, a = azDeg * D2R;
    camera.position.set(
      tx + dist * Math.cos(e) * Math.sin(a),
      dist * Math.sin(e),
      tz + dist * Math.cos(e) * Math.cos(a),
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(tx, 0, tz);
    camera.updateMatrixWorld(true);
  }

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

  // Zoom-1 framing for an elevation (F1 fitCamera): the smallest distance that
  // keeps the board across the width and the pieces inside the band, then the
  // view offset (px) that centres that content in the band.
  function fitFor(elevDeg) {
    const { W, H, top, bottom, base } = frame;
    const key = `${W}|${H}|${top}|${bottom}|${base}|${elevDeg.toFixed(3)}`;
    if (key === fitCache.key) return fitCache;
    camera.fov = FIT.FOV;
    camera.aspect = W / H;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    const bandH = bottom - top;
    let lo = 4, hi = 600;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      place(mid, elevDeg, base, 0, 0);
      const e = projectedExtents();
      const ok = e && e.xMax <= FIT.FIT_NDC && (e.yMax - e.yMin) / 2 * H <= bandH * 0.98;
      if (ok) hi = mid; else lo = mid;
    }
    place(hi, elevDeg, base, 0, 0);
    const e = projectedExtents() || { yMin: -1, yMax: 1 };
    const contentPx = (1 - (e.yMin + e.yMax) / 2) / 2 * H;   // content centre, px from top
    fitCache = { key, dist: hi, offY: contentPx - (top + bottom) / 2 };
    return fitCache;
  }

  // State + frame + gyro -> camera matrices. Cheap enough to run per pointermove.
  function apply() {
    const { W, H } = frame;
    if (!W || !H) return false;
    const fit = fitFor(state.elev);
    camera.fov = FIT.FOV;
    camera.aspect = W / H;
    camera.setViewOffset(W, H, 0, fit.offY, W, H);
    camera.updateProjectionMatrix();
    const elev = clamp(state.elev + tilt.pitch, LIMITS.FINAL_MIN_ELEV, LIMITS.FINAL_MAX_ELEV);
    place(fit.dist / state.zoom, elev, frame.base + state.az + tilt.yaw, state.tx, state.tz);
    return true;
  }

  // ---------------------------------------------------------------- frame

  // band: {top, bottom} in px (already validated by the stage).
  function setFrame(W, H, band, orientation) {
    frame.W = W;
    frame.H = H;
    frame.top = band.top;
    frame.bottom = band.bottom;
    frame.base = orientation === 'b' ? 180 : 0;
  }

  function setTilt(yaw, pitch) {
    tilt.yaw = num(yaw, 0);
    tilt.pitch = num(pitch, 0);
  }

  // ---------------------------------------------------------------- state changes

  function set(partial) {
    Object.assign(state, sanitize({ ...state, ...partial }, state));
  }

  function get() { return { ...state }; }

  // Canvas-relative CSS px -> point on the board plane (y=0), or null.
  function planeAt(px, py) {
    const { W, H } = frame;
    if (!W || !H) return null;
    _ndc.set(px / W * 2 - 1, -(py / H) * 2 + 1);
    ray.setFromCamera(_ndc, camera);
    const hit = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, hit) ? hit : null;
  }

  // Zoom by `factor` keeping the board point under (px, py) under it.
  function zoomAt(factor, px, py) {
    if (!isFinite(factor) || factor <= 0) return;
    apply();
    const a = planeAt(px, py);
    state.zoom = clamp(state.zoom * factor, LIMITS.MIN_ZOOM, LIMITS.MAX_ZOOM);
    clampTarget(state);
    if (!a) { apply(); return; }
    // Two passes: perspective makes one correction slightly short.
    for (let i = 0; i < 2; i++) {
      apply();
      const b = planeAt(px, py);
      if (!b) break;
      state.tx += a.x - b.x;
      state.tz += a.z - b.z;
      clampTarget(state);
    }
    apply();
  }

  // Degrees. dAz > 0 turns the board clockwise on screen.
  function orbit(dAz, dElev) {
    state.az = normAz(state.az + (dAz || 0));
    state.elev = clamp(state.elev + (dElev || 0), LIMITS.MIN_ELEV, LIMITS.MAX_ELEV);
  }

  // Differs from its preset (for the UI: "PADRÃO*").
  function isCustom() {
    const p = PRESETS[state.preset];
    return Math.abs(state.elev - p.elev) > 0.5 || Math.abs(state.az) > 0.5 ||
      Math.abs(state.zoom - 1) > 0.01 || Math.abs(state.tx) > 0.01 || Math.abs(state.tz) > 0.01;
  }

  return {
    state, frame, tilt,
    apply, setFrame, setTilt, set, get, planeAt, zoomAt, orbit, isCustom, fitFor,
  };
}
