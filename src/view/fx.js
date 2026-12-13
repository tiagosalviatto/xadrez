// fx.js — cheap particles and the check glow for the 3D view (ES module).
//
// ONE THREE.Points (a fixed pool of MAX particles, CPU simulated, nothing
// allocated per frame) + ONE glow disc (a plane under the king in check).
// Kinds of burst:
//   'dust'     Clássico landing / fall: a few soft warm-grey puffs, low.
//   'glint'    Clássico capture and promotion: small white-gold sparks.
//   'confetti' Brinquedo capture / mate "puf": coloured squares that spin.
//   'pop'      Brinquedo landing: 5 tiny light puffs.
// Which kind each set uses per event is data (src/sets/manifest.js
// `particles`, read through src/view/motion.js); a set may add kinds
// (defineKind, below).
// burst() only writes into the pool (oldest particles are reused when it is
// full); step(now) moves them and returns true while any is alive, so the
// view's on-demand loop stops as soon as the last one dies. clear() kills
// everything (skip / context loss).
//
// Colours are given in sRGB hex and converted once (THREE.Color), the shader
// writes linear + colorspace_fragment like the built-in materials. No
// shadows, no post-processing, depthWrite off (never hides a piece).

import * as THREE from 'three';

export const FX_MAX = 640;

const KINDS = {
  dust: {
    n: 9, life: [380, 560], size: [0.10, 0.18], up: [0.25, 0.6], out: [0.5, 1.1],
    grav: -0.6, drag: 3.2, alpha: 0.5, shape: 0, grow: 1.2,
    colors: [0xcfc2a8, 0xb9ad96, 0xd9d0bf],
  },
  glint: {
    n: 12, life: [420, 680], size: [0.07, 0.12], up: [0.9, 1.7], out: [0.3, 0.9],
    grav: -1.4, drag: 1.6, alpha: 1, shape: 0, grow: -0.6,
    colors: [0xffffff, 0xffe7a8, 0xffd27a],
  },
  confetti: {
    n: 46, life: [700, 980], size: [0.12, 0.17], up: [2.2, 3.6], out: [1.1, 2.4],
    grav: -7.5, drag: 1.4, alpha: 1, shape: 1, grow: 0,
    colors: [0xff6a55, 0xf0b62e, 0x3fc1c9, 0x9b6cff, 0x4cd07d, 0xf3e6c8, 0xff8fc7],
  },
  pop: {
    n: 5, life: [260, 360], size: [0.07, 0.11], up: [0.3, 0.6], out: [0.7, 1.2],
    grav: -1.0, drag: 4, alpha: 0.65, shape: 0, grow: 0.8,
    colors: [0xffffff, 0xfff4dc],
  },
};

// F5: the particle kinds a set's motion profile may name (manifest
// `particles`), and new kinds declared by a set (manifest `fxKinds`, registered
// by src/sets/registry.js before the set is used). Same fields as above;
// shape 0 = soft round puff, 1 = spinning paper rectangle. A kind that already
// exists is never replaced (two sets cannot fight over 'dust').
const RANGE = (a) => Array.isArray(a) && a.length === 2 && a.every((x) => typeof x === 'number' && isFinite(x));
const NUM = (x) => typeof x === 'number' && isFinite(x);
export function kindNames() { return Object.keys(KINDS); }
export function hasKind(name) { return Object.prototype.hasOwnProperty.call(KINDS, name); }
// Returns '' when registered (or already there with the same name), else the
// reason in Portuguese.
export function defineKind(name, def) {
  if (typeof name !== 'string' || !/^[a-z][a-z0-9_-]{0,23}$/.test(name)) return 'nome de partícula inválido: ' + name;
  if (hasKind(name)) return '';
  const d = def || {};
  const bad = ['life', 'size', 'up', 'out'].filter((k) => !RANGE(d[k]))
    .concat(['n', 'grav', 'drag', 'alpha', 'grow'].filter((k) => !NUM(d[k])));
  if (!Array.isArray(d.colors) || !d.colors.length || !d.colors.every((c) => Number.isInteger(c) && c >= 0 && c <= 0xffffff)) bad.push('colors');
  if (bad.length) return `partícula ${name}: campos inválidos (${bad.join(', ')})`;
  KINDS[name] = Object.freeze({
    n: Math.max(1, Math.min(FX_MAX, Math.round(d.n))), life: d.life.slice(), size: d.size.slice(), up: d.up.slice(), out: d.out.slice(),
    grav: d.grav, drag: d.drag, alpha: Math.max(0, Math.min(1, d.alpha)), shape: d.shape === 1 ? 1 : 0, grow: d.grow, colors: d.colors.slice(),
  });
  return '';
}

const VERT = `
attribute float aSize;
attribute float aAlpha;
attribute float aShape;
attribute float aRot;
attribute vec3 aColor;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
varying float vShape;
varying float vRot;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vShape = aShape;
  vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aAlpha > 0.0 ? aSize * projectionMatrix[1][1] * uScale / max(0.001, -mv.z) : 0.0;
}`;

const FRAG = `
varying vec3 vColor;
varying float vAlpha;
varying float vShape;
varying float vRot;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a;
  if (vShape > 0.5) {
    // confetti: a 1 x 0.55 paper rectangle spinning (squashed by cos = flip)
    float cs = cos(vRot), sn = sin(vRot);
    vec2 r = vec2(cs * c.x - sn * c.y, sn * c.x + cs * c.y);
    float flip = 0.25 + 0.75 * abs(cos(vRot * 1.7));
    a = step(abs(r.x), 0.5) * step(abs(r.y), 0.275 * flip);
  } else {
    a = 1.0 - smoothstep(0.05, 0.5, length(c));
  }
  a *= vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}`;

function discTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// getBufferHeight(): drawing-buffer height in device px (for the point size).
export function createFx(getBufferHeight) {
  const N = FX_MAX;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const alpha = new Float32Array(N);
  const shape = new Float32Array(N);
  const rot = new Float32Array(N);
  // simulation state (not uploaded)
  const vel = new Float32Array(N * 3);
  const age = new Float32Array(N);
  const life = new Float32Array(N);    // 0 = dead
  const size0 = new Float32Array(N);
  const alpha0 = new Float32Array(N);
  const grow = new Float32Array(N);
  const grav = new Float32Array(N);
  const drag = new Float32Array(N);
  const spin = new Float32Array(N);

  const geo = new THREE.BufferGeometry();
  const attr = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  const aPos = attr(pos, 3), aCol = attr(col, 3), aSize = attr(size, 1), aAlpha = attr(alpha, 1);
  const aShape = attr(shape, 1), aRot = attr(rot, 1);
  geo.setAttribute('position', aPos);
  geo.setAttribute('aColor', aCol);
  geo.setAttribute('aSize', aSize);
  geo.setAttribute('aAlpha', aAlpha);
  geo.setAttribute('aShape', aShape);
  geo.setAttribute('aRot', aRot);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);

  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uScale: { value: 800 } },
    transparent: true, depthWrite: false, depthTest: true,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'fx-particles';
  points.frustumCulled = false;
  points.renderOrder = 20;
  points.visible = false;           // no draw call while nothing is alive

  // Check / mate glow under the king: one plane, additive, fades in and out.
  const discTex = discTexture();
  const discMat = new THREE.MeshBasicMaterial({
    map: discTex, color: 0xff3b2e, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), discMat);
  disc.name = 'fx-disc';
  disc.position.y = 0.012;
  disc.renderOrder = 3;
  disc.visible = false;

  const group = new THREE.Group();
  group.name = 'fx';
  group.add(disc, points);

  let next = 0;        // ring index
  let alive = 0;
  let last = -1;       // time of the previous step (ms)
  let lifeK = 1;       // speed multiplier for lifetimes
  let rnd = 0x9e3779b9;
  const random = () => {   // xorshift, deterministic: no Math.random per particle needed
    rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5;
    return ((rnd >>> 0) % 100000) / 100000;
  };
  const lerp = (r) => r[0] + (r[1] - r[0]) * random();
  const _c = new THREE.Color();
  let dirty = false;

  function burst(kind, x, y, z, count) {
    const k = KINDS[kind];
    if (!k) return 0;
    const n = Math.max(1, Math.min(N, count || k.n));
    if (!alive) last = -1;          // first frame after a quiet spell: dt = 16 ms, not the gap
    for (let j = 0; j < n; j++) {
      const i = next;
      next = (next + 1) % N;
      if (life[i] <= 0) alive++;
      const a = random() * Math.PI * 2;
      const out = lerp(k.out);
      pos[i * 3] = x + Math.cos(a) * 0.08;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z + Math.sin(a) * 0.08;
      vel[i * 3] = Math.cos(a) * out;
      vel[i * 3 + 1] = lerp(k.up);
      vel[i * 3 + 2] = Math.sin(a) * out;
      _c.setHex(k.colors[(random() * k.colors.length) | 0]);
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
      size0[i] = size[i] = lerp(k.size);
      alpha0[i] = alpha[i] = k.alpha;
      shape[i] = k.shape;
      rot[i] = random() * 6.283;
      spin[i] = (random() - 0.5) * 18;
      grow[i] = k.grow;
      grav[i] = k.grav;
      drag[i] = k.drag;
      age[i] = 0;
      life[i] = lerp(k.life) * lifeK;
    }
    dirty = true;
    points.visible = true;
    return n;
  }

  let discAmt = 0;
  // Glow disc at (x, z): amount 0..1 (0 hides it), radius in squares.
  function setDisc(x, z, amount, radius = 0.62, color = 0xff3b2e) {
    discAmt = Math.max(0, Math.min(1, amount || 0));
    disc.visible = discAmt > 0.002;
    if (!disc.visible) return;
    disc.position.x = x;
    disc.position.z = z;
    const s = 2 * radius * (0.85 + 0.15 * discAmt);
    disc.scale.set(s, 1, s);
    discMat.color.setHex(color);
    discMat.opacity = 0.9 * discAmt;
  }

  // Advances the simulation to `now` (ms). True while anything is alive.
  function step(now) {
    const H = getBufferHeight ? getBufferHeight() : 0;
    if (H > 0) mat.uniforms.uScale.value = H / 2;
    if (!alive) { last = now; points.visible = false; return false; }
    let dt = last < 0 ? 16 : now - last;
    last = now;
    if (dt > 50) dt = 50;           // after a stall: no teleporting
    if (dt <= 0) return true;
    const s = dt / 1000;
    let count = 0;
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) continue;
      age[i] += dt;
      const t = age[i] / life[i];
      if (t >= 1) {
        life[i] = 0;
        alpha[i] = 0;
        size[i] = 0;
        continue;
      }
      count++;
      const d = Math.max(0, 1 - drag[i] * s);
      vel[i * 3] *= d;
      vel[i * 3 + 2] *= d;
      vel[i * 3 + 1] = vel[i * 3 + 1] * d + grav[i] * s;
      pos[i * 3] += vel[i * 3] * s;
      pos[i * 3 + 1] += vel[i * 3 + 1] * s;
      pos[i * 3 + 2] += vel[i * 3 + 2] * s;
      if (pos[i * 3 + 1] < 0.01) {       // the board stops them
        pos[i * 3 + 1] = 0.01;
        vel[i * 3 + 1] = 0;
        vel[i * 3] *= 0.5;
        vel[i * 3 + 2] *= 0.5;
        spin[i] *= 0.6;
      }
      rot[i] += spin[i] * s;
      size[i] = Math.max(0, size0[i] * (1 + grow[i] * t));
      // fade in fast, out over the last 45 %
      alpha[i] = alpha0[i] * Math.min(1, t * 12) * (t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1);
    }
    alive = count;
    if (!alive) points.visible = false;
    dirty = true;
    flush();
    return alive > 0;
  }

  function flush() {
    if (!dirty) return;
    dirty = false;
    aPos.needsUpdate = true; aCol.needsUpdate = true; aSize.needsUpdate = true;
    aAlpha.needsUpdate = true; aShape.needsUpdate = true; aRot.needsUpdate = true;
  }

  function clear() {
    life.fill(0);
    alpha.fill(0);
    size.fill(0);
    alive = 0;
    points.visible = false;
    dirty = true;
    flush();
    setDisc(0, 0, 0);
  }

  function setSpeed(k) { lifeK = k > 0 ? k : 1; }

  function dispose() {
    geo.dispose();
    mat.dispose();
    disc.geometry.dispose();
    discMat.dispose();
    discTex.dispose();
  }

  return {
    group, points, disc, burst, setDisc, step, clear, setSpeed, dispose,
    get alive() { return alive; },
    get discOn() { return discAmt > 0.002; },
  };
}
