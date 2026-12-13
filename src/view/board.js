// board.js — procedural "Madeira" board + square highlights (ES module).
//
// Convention: 1 square = 1 unit, board centred on the origin, playing surface
// at y=0, a1 at (x=-3.5, z=+3.5), h8 at (+3.5, -3.5), white on +z.
//
// The whole top (64 squares + frame + labels) is ONE plane with ONE canvas
// texture (1024 px): maple light squares, walnut dark squares, both with a
// grain painted in 2D canvas, and a dark frame with small a-h / 1-8 labels
// written upright for the player's side (redrawn by setOrientation). A box
// underneath gives the frame its thickness. 2 draw calls, no image files.

import * as THREE from 'three';

export const FILES = 'abcdefgh';
export const FRAME = 0.45;                 // frame width outside the 8x8 squares
const HALF = 4 + FRAME;
const TEX = 1024;
const PPU = TEX / (2 * HALF);              // canvas px per board unit
const THICK = 0.3;

const WOOD = {
  light: '#e6cda4',      // maple
  dark: '#7b4f32',       // walnut
  frame: '#3a2417',      // dark frame
  side: 0x2a190f,
  label: 'rgba(236, 220, 186, 0.92)',
};

// ---------------------------------------------------------------- squares

export const isSquare = (s) => typeof s === 'string' && /^[a-h][1-8]$/.test(s);

export function squareToXZ(sq) {
  return { x: sq.charCodeAt(0) - 97 - 3.5, z: 3.5 - (sq.charCodeAt(1) - 49) };
}

// Board point -> square name, or null outside the 8x8 squares.
export function xzToSquare(x, z) {
  const f = Math.floor(x + 4);
  const r = Math.floor(4 - z);
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return FILES[f] + (r + 1);
}

// ---------------------------------------------------------------- wood painting

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Grain running along `horizontal` (canvas x) or vertical, clipped to the rect.
function paintWood(g, x, y, w, h, base, rand, { horizontal = true, dark = false, lines = 22 } = {}) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = base;
  g.fillRect(x, y, w, h);

  // Broad, soft tone variation across the piece of wood.
  const across = horizontal ? h : w;
  const grad = horizontal ? g.createLinearGradient(0, y, 0, y + h) : g.createLinearGradient(x, 0, x + w, 0);
  const a1 = 0.04 + rand() * 0.06, a2 = 0.03 + rand() * 0.05;
  grad.addColorStop(0, `rgba(255,240,215,${a1})`);
  grad.addColorStop(0.5 + (rand() - 0.5) * 0.4, 'rgba(0,0,0,0)');
  grad.addColorStop(1, `rgba(40,20,5,${a2})`);
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);

  // Grain lines: gently waving strokes, darker (and a few lighter) than the base.
  const len = horizontal ? w : h;
  const segs = 14;
  for (let i = 0; i < lines; i++) {
    const off = rand() * across;
    const amp = 0.6 + rand() * 2.4;
    const freq = (0.6 + rand() * 1.6) * Math.PI * 2 / len;
    const ph = rand() * Math.PI * 2;
    const light = rand() < 0.2;
    const alpha = light ? 0.04 + rand() * 0.06 : (dark ? 0.12 : 0.07) + rand() * 0.12;
    g.strokeStyle = light ? `rgba(255,236,205,${alpha})` : (dark ? `rgba(28,12,4,${alpha})` : `rgba(110,62,25,${alpha})`);
    g.lineWidth = 0.6 + rand() * (rand() < 0.15 ? 2.6 : 1.3);
    g.beginPath();
    for (let s = 0; s <= segs; s++) {
      const t = (s / segs) * (len + 8) - 4;
      const d = off + Math.sin(t * freq + ph) * amp + Math.sin(t * freq * 2.7 + ph * 1.3) * amp * 0.35;
      const px = horizontal ? x + t : x + d;
      const py = horizontal ? y + d : y + t;
      if (s === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.stroke();
  }
  // Pores: tiny short dashes.
  const pores = Math.round(w * h / 260);
  g.fillStyle = dark ? 'rgba(20,8,2,0.18)' : 'rgba(95,55,20,0.12)';
  for (let i = 0; i < pores; i++) {
    const px = x + rand() * w, py = y + rand() * h;
    if (horizontal) g.fillRect(px, py, 2 + rand() * 4, 0.8);
    else g.fillRect(px, py, 0.8, 2 + rand() * 4);
  }
  g.restore();
}

// Squares + frame, no labels (painted once, deterministic seed).
function paintBase() {
  const c = document.createElement('canvas');
  c.width = c.height = TEX;
  const g = c.getContext('2d');
  const rand = mulberry32(0x5eed1e);
  // Frame: four planks (grain along each side), mitred look by overlap order.
  paintWood(g, 0, 0, TEX, TEX, WOOD.frame, rand, { horizontal: true, dark: true, lines: 90 });
  const fpx = FRAME * PPU;
  paintWood(g, 0, fpx, fpx, TEX - 2 * fpx, WOOD.frame, rand, { horizontal: false, dark: true, lines: 10 });
  paintWood(g, TEX - fpx, fpx, fpx, TEX - 2 * fpx, WOOD.frame, rand, { horizontal: false, dark: true, lines: 10 });
  for (let f = 0; f < 8; f++) {
    for (let r = 0; r < 8; r++) {
      const darkSq = (f + r) % 2 === 0;           // a1 is dark
      const x0 = (f - 4 + HALF) * PPU;
      const y0 = (3 - r + HALF) * PPU;            // canvas y grows with world z
      const x1 = (f - 3 + HALF) * PPU;
      const y1 = (4 - r + HALF) * PPU;
      paintWood(g, x0, y0, x1 - x0, y1 - y0, darkSq ? WOOD.dark : WOOD.light, rand,
        { horizontal: true, dark: darkSq, lines: 16 });
    }
  }
  // Thin inlay line between squares and frame.
  g.strokeStyle = 'rgba(214, 180, 120, 0.55)';
  g.lineWidth = 2;
  const a = fpx - 2, b = TEX - fpx + 2;
  g.strokeRect(a, a, b - a, b - a);
  return c;
}

// ---------------------------------------------------------------- board

export function createBoard(renderer) {
  const base = paintBase();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEX;
  const g = canvas.getContext('2d');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0 });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF, 2 * HALF).rotateX(-Math.PI / 2), topMat);
  top.name = 'board-top';
  const sideMat = new THREE.MeshStandardMaterial({ color: WOOD.side, roughness: 0.6, metalness: 0 });
  const side = new THREE.Mesh(new THREE.BoxGeometry(2 * HALF, THICK, 2 * HALF), sideMat);
  side.position.y = -THICK / 2 - 0.002;
  side.name = 'board-side';
  const group = new THREE.Group();
  group.name = 'board';
  group.add(top, side);

  // Labels upright for the player: white reads letters on the near edge
  // (+z) and numbers on the left (-x); black the mirror image, rotated 180.
  function drawLabels(color) {
    g.drawImage(base, 0, 0);
    const flip = color === 'b';
    g.fillStyle = WOOD.label;
    g.font = `bold ${Math.round(0.24 * PPU)}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const edge = 4 + FRAME * 0.46;       // label centre, units from the board centre
    const put = (text, wx, wz) => {
      const px = (wx + HALF) * PPU, py = (wz + HALF) * PPU;
      g.save();
      g.translate(px, py);
      if (flip) g.rotate(Math.PI);
      g.fillText(text, 0, 0);
      g.restore();
    };
    for (let f = 0; f < 8; f++) put(FILES[f], f - 3.5, flip ? -edge : edge);
    for (let r = 0; r < 8; r++) put(String(r + 1), flip ? edge : -edge, 3.5 - r);
    tex.needsUpdate = true;
  }

  let orientation = null;
  function setOrientation(color) {
    const c = color === 'b' ? 'b' : 'w';
    if (c === orientation) return;
    orientation = c;
    drawLabels(c);
  }
  setOrientation('w');

  function dispose() {
    tex.dispose();
    topMat.dispose();
    sideMat.dispose();
    top.geometry.dispose();
    side.geometry.dispose();
  }

  return { group, setOrientation, dispose };
}

// ---------------------------------------------------------------- highlights

function radialTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64 * Math.SQRT2);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const MAX_TARGETS = 32;

// Selected square, legal targets (dot = empty, ring = capture; drawn over
// everything), last move (two tinted squares) and check (reddish king square).
export function createHighlights() {
  const group = new THREE.Group();
  group.name = 'highlights';
  const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const tintMat = (color, opacity, extra = {}) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra,
  });

  const lastMat = tintMat(0xe8c547, 0.42);
  const last = [new THREE.Mesh(quad, lastMat), new THREE.Mesh(quad, lastMat)];
  const checkTex = radialTexture('rgba(255,60,40,0.95)', 'rgba(255,60,40,0.12)');
  const checkMat = tintMat(0xffffff, 0.85, { map: checkTex });
  const check = new THREE.Mesh(quad, checkMat);
  const selMat = tintMat(0x3ddc84, 0.5);
  const sel = new THREE.Mesh(quad, selMat);
  for (const m of [...last, check, sel]) {
    m.visible = false;
    m.renderOrder = 1;
    group.add(m);
  }
  last[0].position.y = last[1].position.y = 0.003;
  check.position.y = 0.004;
  sel.position.y = 0.005;

  const markMat = new THREE.MeshBasicMaterial({
    color: 0x2fd27a, transparent: true, opacity: 0.88, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.18, 24).rotateX(-Math.PI / 2), markMat, MAX_TARGETS);
  const rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.37, 0.47, 40).rotateX(-Math.PI / 2), markMat, MAX_TARGETS);
  for (const m of [dots, rings]) {
    m.count = 0;
    m.frustumCulled = false;
    m.renderOrder = 10;
    group.add(m);
  }

  const _m = new THREE.Matrix4();
  const putAt = (mesh, sq, y) => {
    const p = squareToXZ(sq);
    mesh.position.set(p.x, y, p.z);
    mesh.visible = true;
  };

  function set(h) {
    sel.visible = false;
    check.visible = false;
    last[0].visible = last[1].visible = false;
    if (h.selected) putAt(sel, h.selected, sel.position.y);
    if (h.check) putAt(check, h.check, check.position.y);
    if (h.lastMove) {
      putAt(last[0], h.lastMove.from, last[0].position.y);
      putAt(last[1], h.lastMove.to, last[1].position.y);
    }
    let nd = 0, nr = 0;
    for (const t of h.targets) {
      const p = squareToXZ(t.sq);
      if (t.capture) {
        if (nr < MAX_TARGETS) rings.setMatrixAt(nr++, _m.makeTranslation(p.x, 0.02, p.z));
      } else if (nd < MAX_TARGETS) {
        dots.setMatrixAt(nd++, _m.makeTranslation(p.x, 0.02, p.z));
      }
    }
    dots.count = nd;
    rings.count = nr;
    dots.instanceMatrix.needsUpdate = true;
    rings.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    quad.dispose();
    lastMat.dispose(); checkMat.dispose(); checkTex.dispose(); selMat.dispose(); markMat.dispose();
    dots.geometry.dispose(); rings.geometry.dispose();
    dots.dispose(); rings.dispose();
  }

  return { group, set, dispose };
}
