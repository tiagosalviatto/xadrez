// pick.js — screen point -> squares (ES module). F1b.
//
// pick(clientX, clientY, piecesGroup, targets) returns
//   target      the legal target that wins "TARGET FIRST", or null: with a
//               piece selected, the centre of every target square is
//               projected to the screen and the closest one within
//               max(TARGET_MIN_PX, TARGET_K x its on-screen size) of the
//               finger wins, BEFORE any piece the ray hits. Measured in
//               screen px, because the far squares are only ~38x22 px at
//               39 deg and a finger lands 10-15 px off easily (bug C2: the
//               promotion square right behind the own pawn).
//   square      target if there is one, else the square under the finger on
//               the board plane (y=0); null outside the 8x8 squares.
//   pieceSquare the square of the first live piece the ray hits (tall pieces
//               cover the squares behind them, so the UI can prefer this).
//   pieces      every live piece square the ray crosses, front to back.
//   client      {x, y} of the tap (CSS px, client coordinates).
// The old plane "snap" (0.5 square around a target) is gone: a circle of
// radius 0.5 fits inside its own square, so it never helped a near miss.
//
// Everything maps through getBoundingClientRect of the canvas and the CURRENT
// camera (zoom, azimuth, gyro), the same ones the last frame was drawn with.

import * as THREE from 'three';
import { squareToXZ, xzToSquare, isSquare } from './board.js?v=f4b';

export const TARGET_MIN_PX = 28;   // a legal target within this many px of the finger wins...
export const TARGET_K = 0.6;       // ...or within 0.6 x its on-screen size, whichever is larger

// Walks up from a hit mesh to the piece record stored on its root.
function recordOf(obj) {
  for (let o = obj; o; o = o.parent) {
    if (o.userData && o.userData.rec) return o.userData.rec;
  }
  return null;
}

const CORNERS = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

export function createPicker(camera, canvas) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const _v = new THREE.Vector3();

  const rect = () => canvas.getBoundingClientRect();

  // World point -> client px through the canvas rectangle.
  function toClient(x, y, z, r) {
    _v.set(x, y, z).project(camera);
    return { x: r.left + (_v.x + 1) / 2 * r.width, y: r.top + (1 - _v.y) / 2 * r.height, behind: _v.z > 1 };
  }

  // Square -> {x, y, w, h}: centre and bounding box size on screen (client
  // CSS px) with the current camera. null for a bad square or a 0-size canvas.
  function projectSquare(sq, r = rect()) {
    if (!isSquare(sq) || !r.width || !r.height) return null;
    const c = squareToXZ(sq);
    const ctr = toClient(c.x, 0, c.z, r);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [dx, dz] of CORNERS) {
      const p = toClient(c.x + dx, 0, c.z + dz, r);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    return { x: ctr.x, y: ctr.y, w: x1 - x0, h: y1 - y0 };
  }

  function rayAt(clientX, clientY, r) {
    ndc.set((clientX - r.left) / r.width * 2 - 1, -(clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }

  // Square of the board plane under a client point (null off the squares).
  function planeSquare(clientX, clientY, r = rect()) {
    if (!r.width || !r.height) return null;
    rayAt(clientX, clientY, r);
    return ray.ray.intersectPlane(plane, hit) ? xzToSquare(hit.x, hit.z) : null;
  }

  // Closest legal target within reach of the finger, or null.
  function targetAt(clientX, clientY, targets, r = rect()) {
    let best = null, bestD = Infinity;
    for (const sq of targets || []) {
      const p = projectSquare(sq, r);
      if (!p) continue;
      const d = Math.hypot(clientX - p.x, clientY - p.y);
      const reach = Math.max(TARGET_MIN_PX, TARGET_K * Math.max(p.w, p.h));
      if (d <= reach && d < bestD) { bestD = d; best = sq; }
    }
    return best;
  }

  // targets: array of square names currently marked (may be empty).
  // selected: the selected square (optional). When the finger is closer to
  // ITS projected centre than to the winning target, no target wins: on the
  // far ranks adjacent centres are only ~23 px apart (< the 28 px reach), so
  // a tap meant to deselect a far piece would otherwise play its move one
  // square ahead (same exception as the UI front's resolveTap). The C2
  // promotion strip above the pawn is still closer to the target's centre.
  function pick(clientX, clientY, piecesGroup, targets, selected = null) {
    const client = { x: clientX, y: clientY };
    const r = rect();
    if (!r.width || !r.height) return { square: null, pieceSquare: null, pieces: [], target: null, client };
    rayAt(clientX, clientY, r);

    const pieces = [];
    if (piecesGroup) {
      // Pieces created since the last render still have stale world matrices.
      piecesGroup.updateMatrixWorld(true);
      const hits = ray.intersectObject(piecesGroup, true);
      for (const h of hits) {
        const rec = recordOf(h.object);
        if (rec && !rec.dying && rec.square && !pieces.includes(rec.square)) pieces.push(rec.square);
      }
    }
    const planeSq = ray.ray.intersectPlane(plane, hit) ? xzToSquare(hit.x, hit.z) : null;
    let target = targets && targets.length ? targetAt(clientX, clientY, targets, r) : null;
    if (target && selected && isSquare(selected) && !targets.includes(selected)) {
      const t = projectSquare(target, r), s = projectSquare(selected, r);
      if (t && s && Math.hypot(clientX - s.x, clientY - s.y) < Math.hypot(clientX - t.x, clientY - t.y)) target = null;
    }
    return { square: target || planeSq, pieceSquare: pieces[0] || null, pieces, target, client };
  }

  return { pick, projectSquare, planeSquare, targetAt, rect };
}
