// pick.js — screen point -> {square, pieceSquare} (ES module).
//
// pieceSquare: the square of the first live piece the ray hits (tall pieces
//   cover the squares behind them at 39 deg, so the UI can prefer this).
// square: the square under the finger on the board plane (y=0), "sticking"
//   to a marked target when the hit is within SNAP_RADIUS of its centre
//   (closest target wins). null outside the 8x8 squares.

import * as THREE from 'three';
import { squareToXZ, xzToSquare } from './board.js?v=f1a';

export const SNAP_RADIUS = 0.5;   // squares, from the target centre

// Walks up from a hit mesh to the piece record stored on its root.
function recordOf(obj) {
  for (let o = obj; o; o = o.parent) {
    if (o.userData && o.userData.rec) return o.userData.rec;
  }
  return null;
}

export function createPicker(camera, canvas) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();

  // targets: array of square names currently marked (may be empty).
  function pick(clientX, clientY, piecesGroup, targets) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { square: null, pieceSquare: null };
    ndc.set((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
    ray.setFromCamera(ndc, camera);

    let pieceSquare = null;
    if (piecesGroup) {
      // Pieces created since the last render still have stale world matrices.
      piecesGroup.updateMatrixWorld(true);
      const hits = ray.intersectObject(piecesGroup, true);
      for (const h of hits) {
        const rec = recordOf(h.object);
        if (rec && !rec.dying && rec.square) { pieceSquare = rec.square; break; }
      }
    }

    let square = null;
    if (ray.ray.intersectPlane(plane, hit)) {
      let best = SNAP_RADIUS + 1e-9;
      for (const sq of targets || []) {
        const c = squareToXZ(sq);
        const d = Math.hypot(hit.x - c.x, hit.z - c.z);
        if (d <= best) { best = d; square = sq; }
      }
      if (!square) square = xzToSquare(hit.x, hit.z);
    }
    return { square, pieceSquare };
  }

  return { pick };
}
