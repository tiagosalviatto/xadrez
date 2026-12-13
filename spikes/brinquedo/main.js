// Spike F0c: showcase of the procedural "Brinquedo" set.
// Showcase mode: slow turntable + drag to rotate + wheel zoom.
// Game camera: 62 deg elevation, FOV 32, distance chosen so one square at the
// target measures 47 CSS px (the in-game legibility budget).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBrinquedoSet, BRINQUEDO_INFO } from '../../src/sets/brinquedo.js?v=f0a';

const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
const NAMES = { p: 'Peão', n: 'Cavalo', b: 'Bispo', r: 'Torre', q: 'Dama', k: 'Rei' };
let PX_PER_SQUARE = 47;
const GAME_ELEV = THREE.MathUtils.degToRad(62);
const GAME_FOV = 32;
const ROW_Z = 1.5;          // whites at +z, blacks at -z (two empty ranks between)

const canvas = document.getElementById('c');
const hud = document.getElementById('hud');

function fail(msg) {
  const e = document.getElementById('err');
  e.style.display = 'grid';
  e.textContent = msg;
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (err) {
  fail('WebGL indisponível: ' + err.message);
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2d33);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.75;

const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(-3, 8, 5);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);

// ---- stage ----
const stage = new THREE.Group();
scene.add(stage);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(7, 48).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x8d9099, roughness: 0.9 }));
floor.position.y = -0.003;
stage.add(floor);

// Checker squares under the pieces (6 x 4), wood-ish colors.
const squares = new THREE.Group();
{
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const light = new THREE.MeshStandardMaterial({ color: 0xe6cfa6, roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x9b6a44, roughness: 0.7 });
  for (let ix = 0; ix < 6; ix++) {
    for (let iz = 0; iz < 4; iz++) {
      const m = new THREE.Mesh(geo, (ix + iz) % 2 ? light : dark);
      m.position.set(-2.5 + ix, 0, -1.5 + iz);
      squares.add(m);
    }
  }
}
stage.add(squares);

// Blob shadow texture (the game plans blob shadows instead of shadow maps).
const blobTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });

// ---- pieces ----
const t0 = performance.now();
const set = createBrinquedoSet(THREE);
const buildMs = performance.now() - t0;
const measured = {};
const placed = [];
TYPES.forEach((type, i) => {
  for (const color of ['w', 'b']) {
    const piece = set.makePiece(type, color);
    piece.position.set(-2.5 + i, 0, color === 'w' ? ROW_Z : -ROW_Z);
    stage.add(piece);
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.scale.setScalar(0.85);
    blob.position.set(piece.position.x, 0.002, piece.position.z);
    stage.add(blob);
    placed.push({ type, color, piece, blob });
    if (color === 'w') {
      piece.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(piece);
      let tris = 0;
      piece.traverse((o) => { if (o.isMesh) tris += o.geometry.index.count / 3; });
      measured[type] = { h: box.max.y, minY: box.min.y, w: box.max.x - box.min.x, tris };
    }
  }
});

// ---- camera modes ----
let mode = 'show';          // 'show' | 'game'
let side = 'w';
let spin = true;
let yaw = 0.6;
let showDist = 9.5;
let lastDrag = -1e9;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  placeCamera();
}

function placeCamera() {
  const h = window.innerHeight;
  if (mode === 'game') {
    camera.fov = GAME_FOV;
    // One unit at the target spans PX_PER_SQUARE CSS pixels.
    const d = h / (2 * PX_PER_SQUARE * Math.tan(THREE.MathUtils.degToRad(GAME_FOV / 2)));
    const s = side === 'w' ? 1 : -1;
    camera.position.set(0, d * Math.sin(GAME_ELEV), s * d * Math.cos(GAME_ELEV));
    camera.lookAt(0, 0, 0);
  } else {
    camera.fov = 35;
    const elev = THREE.MathUtils.degToRad(22);
    camera.position.set(0, 0.55 + showDist * Math.sin(elev), showDist * Math.cos(elev));
    camera.lookAt(0, 0.55, 0);
  }
  camera.updateProjectionMatrix();
}

const btnCam = document.getElementById('btnCam');
const btnSide = document.getElementById('btnSide');
const btnSq = document.getElementById('btnSq');
const btnSpin = document.getElementById('btnSpin');

btnCam.addEventListener('click', () => {
  mode = mode === 'show' ? 'game' : 'show';
  btnCam.textContent = mode === 'game' ? 'VITRINE' : 'CÂMERA DE JOGO';
  btnSide.hidden = mode !== 'game';
  btnSpin.hidden = mode === 'game';
  if (mode === 'game') yaw = 0;
  placeCamera();
});
btnSide.addEventListener('click', () => {
  side = side === 'w' ? 'b' : 'w';
  btnSide.textContent = side === 'w' ? 'LADO: BRANCAS' : 'LADO: PRETAS';
  placeCamera();
});
btnSq.addEventListener('click', () => {
  squares.visible = !squares.visible;
  btnSq.textContent = squares.visible ? 'CASAS: SIM' : 'CASAS: NÃO';
});
btnSpin.addEventListener('click', () => {
  spin = !spin;
  btnSpin.textContent = spin ? 'GIRO: SIM' : 'GIRO: NÃO';
});

// Drag to rotate (both modes; game mode starts aligned with the board).
let dragX = null;
canvas.addEventListener('pointerdown', (e) => { dragX = e.clientX; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (dragX === null) return;
  yaw += (e.clientX - dragX) * 0.01;
  dragX = e.clientX;
  lastDrag = performance.now();
});
const endDrag = () => { dragX = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => {
  if (mode !== 'show') return;
  e.preventDefault();
  showDist = THREE.MathUtils.clamp(showDist * (e.deltaY > 0 ? 1.1 : 0.9), 2.5, 20);
  placeCamera();
}, { passive: false });

// Debug hooks for screenshots from devtools.
window.__brinquedo = {
  setMode(m, s) {
    mode = m; side = s || 'w'; yaw = 0;
    btnSide.hidden = m !== 'game'; btnSpin.hidden = m === 'game';
    btnCam.textContent = m === 'game' ? 'VITRINE' : 'CÂMERA DE JOGO';
    btnSide.textContent = side === 'w' ? 'LADO: BRANCAS' : 'LADO: PRETAS';
    placeCamera();
  },
  setYaw(v) { yaw = v; spin = false; },
  setDist(v) { showDist = v; placeCamera(); },
  // Close-up: orbit the camera around a world point (stage rotation frozen).
  closeUp(x, y, z, dist, azDeg, elevDeg) {
    spin = false; yaw = 0; mode = 'close';
    const az = THREE.MathUtils.degToRad(azDeg), el = THREE.MathUtils.degToRad(elevDeg);
    camera.fov = 30;
    camera.position.set(x + dist * Math.cos(el) * Math.sin(az), y + dist * Math.sin(el), z + dist * Math.cos(el) * Math.cos(az));
    camera.lookAt(x, y, z);
    camera.updateProjectionMatrix();
  },
  hud(v) { hud.style.display = v ? '' : 'none'; },
  // Pixels per square in game mode (47 = in-game budget; larger = zoomed check).
  setPx(v) { PX_PER_SQUARE = v; placeCamera(); },
  // Show only the given types ('' = all).
  solo(types) {
    for (const o of placed) o.piece.visible = o.blob.visible = !types || types.includes(o.type);
  },
  info: BRINQUEDO_INFO,
};

// ---- HUD ----
function setTriangles() {
  // 8 pawns, 2 knights, 2 bishops, 2 rooks, 1 queen, 1 king per side.
  const per = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
  return TYPES.reduce((s, t) => s + measured[t].tris * per[t], 0) * 2;
}

let fps = 0, frames = 0, fpsT = performance.now();
function drawHud() {
  const rows = TYPES.map((t) => {
    const m = measured[t];
    const target = BRINQUEDO_INFO.targetHeights[t];
    const hWarn = Math.abs(m.h - target) > 0.06 ? ' class="warn"' : '';
    const tWarn = m.tris > 1500 ? ' class="warn"' : '';
    const bWarn = Math.abs(m.minY) > 1e-3 ? ' class="warn"' : '';
    return `<tr><td>${NAMES[t]}</td><td>${target.toFixed(2)}</td><td${hWarn}>${m.h.toFixed(3)}</td>` +
      `<td${bWarn}>${m.minY.toFixed(3)}</td><td>${m.w.toFixed(2)}</td><td${tWarn}>${m.tris}</td></tr>`;
  }).join('');
  hud.innerHTML =
    `<table><tr><th>peça</th><th>alvo</th><th>altura</th><th>base y</th><th>largura</th><th>tri</th></tr>${rows}</table>` +
    `<div>set de 32 peças: ${setTriangles()} tri · desenhado: ${renderer.info.render.triangles} tri</div>` +
    `<div>geração: ${buildMs.toFixed(1)} ms · ${fps} fps · ${mode === 'game' ? `câmera 62° FOV 32 · ${PX_PER_SQUARE} px/casa` : 'vitrine'}</div>`;
}

// ---- loop ----
let prev = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - prev) / 1000);
  prev = now;
  if (mode === 'show' && spin && dragX === null && now - lastDrag > 1500) yaw += dt * 0.25;
  stage.rotation.y = yaw;
  renderer.render(scene, camera);
  frames++;
  if (now - fpsT > 500) {
    fps = Math.round((frames * 1000) / (now - fpsT));
    frames = 0;
    fpsT = now;
    drawHud();
  }
  requestAnimationFrame(frame);
}

window.addEventListener('resize', resize);
resize();
drawHud();
requestAnimationFrame(frame);
