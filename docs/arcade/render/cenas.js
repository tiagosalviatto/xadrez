// cenas.js: one still per scene. ?s=turma|cobrinhas|tinta|martelada|sinuca|retrato  &fin=vinil|pelucia|goma  &q=who
import * as THREE from 'three';
import { V, PAL, rng, soft, gloss, puff, tube, mesh, mascot, WHO, ell, cap, blend, netMesh, sky, cloud, studio, Post } from './kit.js';
const q = new URLSearchParams(location.search), name = q.get('s') || 'turma', fin = q.get('fin') || 'vinil';
const cv = document.getElementById('c'), W = Math.round(innerWidth * devicePixelRatio), H = Math.round(innerHeight * devicePixelRatio);
const renderer = new THREE.WebGLRenderer({ canvas: cv, preserveDrawingBuffer: true }); renderer.setSize(W, H, false); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), R = rng(42), cam = new THREE.PerspectiveCamera(26, W / H, 0.5, 400); let light = {}, post = {};
// Camera at (elevation, azimuth) backed off until every point fits inside the margins; shift moves the frame up/down (NDC).
function frame(el, az, pts, mx = 0.94, top = 0.86, bot = -0.9) {
  const z = Number(q.get('z')); if (z) { el = Number(q.get('el') || 40); az = Number(q.get('az') || -20); const cx = Number(q.get('x') || 0), cz = Number(q.get('y') || 0); pts = pts.map(v => V(v.x * z + cx, v.y, v.z * z * 0.6 + cz)); mx = 1; top = 1; bot = -1; } // thumbnails
  const e = el * Math.PI / 180, a = az * Math.PI / 180, dir = V(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)), c = new THREE.Box3().setFromPoints(pts).getCenter(V(0, 0, 0)), p = V(0, 0, 0);
  // Smallest distance that fits, then a vertical lens shift (no perspective change).
  for (let d = 4; d < 400; d *= 1.01) {
    cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); let lo = 9, hi = -9, m = 0;
    for (const t of pts) { p.copy(t).project(cam); m = Math.max(m, Math.abs(p.x)); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
    if (m <= mx && hi - lo <= top - bot) { cam.projectionMatrix.elements[9] = (hi + lo) / 2 - (top + bot) / 2; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); return; }
  }
}
const box = (w, h, y0, y1) => { const o = []; for (const x of [-w, w]) for (const y of [y0, y1]) for (const z of [-h, h]) o.push(V(x, y, z)); return o; };
const add = (...a) => { scene.add(...a); return a[0]; };
function clouds(n, y, spread, near = 0) { for (let i = 0; i < n; i++) { const c = cloud(R, 5 + R() * 6), a = i / n * 6.283 + R(); c.position.set(Math.cos(a) * spread * (0.8 + R() * 0.6), y - R() * 5, Math.sin(a) * spread * (0.9 + R() * 0.5) - near); add(c); } }
// Inflatable ring around a w x h arena: fat tube with candy stripes and end-to-end seams.
function ring(w, h, r, c1, c2, y = 0.1) {
  const k = 0.9, s = new THREE.CurvePath(), x = w / 2 + r * 0.9, z = h / 2 + r * 0.9, L = (a, b) => s.add(new THREE.LineCurve3(a, b)), Q = (a, b, c) => s.add(new THREE.QuadraticBezierCurve3(a, b, c));
  L(V(-x + k, y, -z), V(x - k, y, -z)); Q(V(x - k, y, -z), V(x, y, -z), V(x, y, -z + k)); L(V(x, y, -z + k), V(x, y, z - k)); Q(V(x, y, z - k), V(x, y, z), V(x - k, y, z)); L(V(x - k, y, z), V(-x + k, y, z)); Q(V(-x + k, y, z), V(-x, y, z), V(-x, y, z - k)); L(V(-x, y, z - k), V(-x, y, -z + k)); Q(V(-x, y, -z + k), V(-x, y, -z), V(-x + k, y, -z));
  const len = s.getLength(), n = Math.round(len / 1.5 / 2) * 2, g = tube(s, (t) => r * (0.9 + 0.1 * Math.pow(Math.abs(Math.sin(t * n * Math.PI)), 0.45)), 900, 28), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) / len * n);
  const cv2 = document.createElement('canvas'); cv2.width = 256; cv2.height = 4; const x2 = cv2.getContext('2d'); x2.fillStyle = '#' + new THREE.Color(c1).getHexString(); x2.fillRect(0, 0, 128, 4); x2.fillStyle = '#' + new THREE.Color(c2).getHexString(); x2.fillRect(128, 0, 128, 4);
  const T = new THREE.CanvasTexture(cv2); T.wrapS = THREE.RepeatWrapping; T.colorSpace = THREE.SRGBColorSpace; T.repeat.x = 0.5; add(mesh(g, soft(0xffffff, { map: T })));
}
function island(w, h, c, y = -0.95) { add(mesh(puff(w + 1.3, 1.7, h + 1.3, 0.75, 12), soft(c), 0, y, 0)); add(mesh(puff(w * 0.8, 1.6, h * 0.8, 0.8, 12), soft(PAL.violet), 0, y - 1.5, 0)); }
function pillows(w, h, a, b) { const g = puff(0.985, 0.5, 0.985, 0.2, 7, 0.035); [a, b].forEach((c, k) => { const l = []; for (let x = 0; x < w; x++) for (let z = 0; z < h; z++) if (((x + z) & 1) === k) l.push([x - w / 2 + 0.5, z - h / 2 + 0.5]); const m = new THREE.InstancedMesh(g, soft(c, { roughness: 0.5, clearcoat: 0.25 }), l.length); l.forEach(([x, z], i) => m.setMatrixAt(i, new THREE.Matrix4().setPosition(x, -0.25, z))); m.receiveShadow = m.castShadow = true; m.frustumCulled = false; add(m); }); }
const put = (m, x, y, z, ry = 0, s = 1, rz = 0, rx = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.multiplyScalar(s); return add(m); };
function confetti(n, w, y0, y1, d) { const g = puff(0.13, 0.03, 0.09, 0.015, 3), cs = [PAL.pink, PAL.sun, PAL.sky, PAL.mint, PAL.violet, 0xffffff]; for (const c of cs) for (let i = 0; i < n / 6; i++) { const m = mesh(g, soft(c), (R() - 0.5) * w, y0 + R() * (y1 - y0), (R() - 0.5) * d); m.rotation.set(R() * 6, R() * 6, R() * 6); add(m); } }

const S = {
  retrato() { sky(scene, PAL.lilac, 0xffe3f1); const m = mascot(q.get('q') || 'bolota', { fin, arms: [[-0.88, 0.95, 0.12], [0.86, 0.60, 0.2]] }); put(m, 0, 0, 0, 0.22); add(mesh(puff(3.4, 0.7, 3.4, 0.33, 14), soft(0xffffff), 0, -0.36, 0)); frame(9, 0, box(0.95, 0.5, 0, 2.05), 0.86, 0.86, -0.82); post = { tilt: 0.2, rad: 0.3 }; light = { size: 4 }; },
  cara() { const w = q.get('q') || 'bolota'; sky(scene, WHO[w].c2, WHO[w].c2); put(mascot(w, { fin }), 0, 0, 0, 0.12); frame(4, 0, box(0.62, 0.4, 0.72, 1.86), 0.9, 0.92, -0.99); post = { tilt: 0, rad: 0.3 }; light = { size: 4 }; },
  turma() {
    sky(scene, 0x58c4ff, 0xffd3ec); const tall = H > W;
    const st = (r, h, y, c, o) => add(mesh(tube(new THREE.LineCurve3(V(0, y, 0), V(0, y + h, 0.0001)), (t) => r * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 5), 0.2), 60, 90), soft(c, o)));
    st(3.5, 0.75, -0.75, 0xffffff, { c2: PAL.pink, pat: 'aa(sin(atan(vO.x,vO.z)*18.))' }); st(4.6, 0.8, -1.5, PAL.violet); st(5.9, 1.0, -2.6, PAL.sky); st(3.0, 0.16, -0.06, 0xffd3e6);
    put(mascot('bolota', { arms: [[-0.62, 1.42, 0.16], [0.62, 1.42, 0.16]], legs: [[-0.34, 0.16, 0.12], [0.36, 0.2, -0.02]], mood: 'uau', sq: 1.08, fin }), -0.62, tall ? 0.95 : 0.62, 0.35, 0.12, 1, 0.1);
    put(mascot('faisca', { arms: [[-0.80, 0.55, 0.2], [0.80, 1.22, 0.1]], fin }), 1.5, 0.1, 0.55, -0.35, 1, -0.06);
    put(mascot('onda', { arms: [[-0.82, 1.18, 0.1], [0.84, 0.52, 0.2]], mood: 'ri', fin }), -2.0, 0.1, -0.35, 0.35, 1, 0.07);
    put(mascot('broto', { arms: [[-0.78, 0.55, 0.25], [0.78, 0.55, 0.25]], sq: 0.86, mood: 'ri', fin }), 0.52, 0.1, -1.1, 0, 1.02);
    confetti(150, 9, -0.2, 6, 6); for (const [x, y, z, w] of [[-6, -3.4, -5, 8], [6, -3, -6, 8], [0, -4.2, -3, 10], [-7, 5, -16, 7], [7, 7.5, -18, 8]]) { const c = cloud(R, w); c.position.set(x, y, z); add(c); }
    frame(10, 0, tall ? box(2.75, 0.9, -0.4, 2.7) : box(3.3, 0.9, -0.9, 2.9), 0.95, tall ? 0.6 : 0.86, tall ? -0.62 : -0.86); post = { tilt: 0.5, rad: 0.45 }; light = { size: 7 };
  },
  cobrinhas() {
    sky(scene, 0x6fd6ff, 0xffd9c2); const w = 9, h = 14; island(w, h, PAL.violet); pillows(w, h, 0xf1eaff, 0xd9c9ff); ring(w, h, 0.42, PAL.sun, 0xffffff); clouds(9, -9, 13);
    const at = ([x, z]) => V(x - w / 2 + 0.5, 0.42, z - h / 2 + 0.5);
    const snake = (who, pts, mood) => {
      const c = WHO[who], P = []; pts.forEach((p, i) => { const a = at(p); if (i && i < pts.length - 1) { const u = at(pts[i - 1]).sub(a).setLength(0.42), v = at(pts[i + 1]).sub(a).setLength(0.42); P.push(a.clone().add(u), a.clone().add(u.multiplyScalar(0.3)).add(v.clone().multiplyScalar(0.3)), a.clone().add(v)); } else P.push(a); });
      const cu = new THREE.CatmullRomCurve3(P, false, 'centripetal'), L = cu.getLength(), g = tube(cu, (t, s) => { const e = L - s, b = 0.345 + 0.05 * Math.sin(s * 6.283 / 0.92 + 1.2); return b * Math.min(1, Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, 1 - e / 1.5), 2)))) * Math.min(1, 0.6 + s); }, 420, 30);
      const cc = document.createElement('canvas'); cc.width = 128; cc.height = 4; const x = cc.getContext('2d'); x.fillStyle = '#' + new THREE.Color(c.c).getHexString(); x.fillRect(0, 0, 128, 4); x.fillStyle = '#' + new THREE.Color(c.c2).getHexString(); x.fillRect(84, 0, 34, 4); const T = new THREE.CanvasTexture(cc); T.wrapS = THREE.RepeatWrapping; T.colorSpace = THREE.SRGBColorSpace; T.repeat.x = 1 / 0.92; add(mesh(g, soft(0xffffff, { map: T })));
      const a = at(pts[0]), d = a.clone().sub(at(pts[1])).normalize(), m = mascotHead(who, mood); m.position.set(a.x + d.x * 0.12, 0.02, a.z + d.z * 0.12); m.rotation.y = Math.atan2(d.x, d.z) * 0.55; add(m);
    };
    snake('onda', [[4, 8], [4, 11], [7, 11], [7, 13], [2, 13]], 'feliz'); snake('bolota', [[5, 5], [7, 5], [7, 1], [4, 1]], 'uau'); snake('broto', [[2, 5], [2, 2], [0, 2], [0, 0], [2, 0]], 'ri'); snake('faisca', [[1, 9], [0, 9], [0, 12]], 'feliz');
    for (const [x, z, c] of [[4, 3, 0], [6, 8, 1], [2, 11, 2]]) fruit(at([x, z]), c);
    frame(56, 0, box(w / 2 + 0.75, h / 2 + 0.6, 0, 0.6), 0.97, 0.74, -0.86); post = { tilt: 0.7, rad: 0.5 }; light = { size: 11 };
  },
  tinta() {
    sky(scene, 0x9adfff, 0xe3d2ff); const w = 9, h = 14; island(w, h, PAL.sky); ring(w, h, 0.42, PAL.violet, 0xffffff); clouds(9, -9, 13); add(paint(w, h));
    const go = (who, x, z, ry, o) => { const g = new THREE.Group(), m = mascot(who, { arms: [[-0.30, 0.74, 0.74], [0.30, 0.74, 0.74]], ...o }); g.add(m); const c = WHO[who];
      const rol = mesh(tube(new THREE.LineCurve3(V(-0.72, 0, 0), V(0.72, 0, 0.0001)), (t) => 0.33 * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 9), 0.25), 60, 40), soft(c.c, { fin: 'vinil', roughness: 0.2, clearcoat: 1 }), 0, 0.33, 1.42); g.add(rol);
      const bar = (a, b, r = 0.055, col = 0xffffff) => g.add(mesh(tube(new THREE.LineCurve3(a, b), () => r, 4, 16), soft(col))); bar(V(-0.8, 0.33, 1.42), V(0.8, 0.33, 1.42)); bar(V(0.8, 0.33, 1.42), V(0.8, 0.8, 1.1)); bar(V(0.82, 0.8, 1.1), V(-0.04, 0.8, 1.1)); bar(V(0, 0.8, 1.1), V(0, 0.76, 0.62), 0.09, PAL.violet); g.position.set(x, 0.06, z); g.rotation.y = ry; g.scale.setScalar(0.95); add(g); };
    go('onda', -2.6, 2.6, 2.5, {}); go('bolota', 2.4, -3.6, -0.7, { mood: 'uau' }); go('broto', -2.6, -4.4, 0.35, { mood: 'ri' }); go('faisca', 2.1, 3.0, -0.35, {});
    frame(54, 0, box(w / 2 + 0.75, h / 2 + 0.6, 0, 0.6), 0.97, 0.74, -0.86); post = { tilt: 0.7, rad: 0.5 }; light = { size: 11 };
  },
  martelada() {
    sky(scene, 0x66d3ff, 0xfff0c4); const w = 7.4, h = 10.4; island(w, h, PAL.sun); add(mesh(puff(w + 0.5, 1.0, h + 0.5, 0.45, 14), soft(PAL.mint, { c2: 0x55e6b8, pat: 'aa(sin((vO.x+vO.z)*2.2))' }), 0, -0.42, 0)); clouds(9, -8, 12);
    const col = [-2.35, 0, 2.35], row = [-3.6, -1.2, 1.2, 3.6], up = { '0,0': ['toupeira', 0.72], '2,0': ['bomba', 0.6], '1,1': ['toupeira', 1], '0,2': ['toupeira', 0.3], '2,2': ['ouro', 0.85], '1,3': ['hit', 0.35], '2,3': ['toupeira', 0.95], '0,3': ['bomba', 0.8] };
    col.forEach((x, i) => row.forEach((z, j) => {
      const g = new THREE.TorusGeometry(0.80, 0.27, 28, 64); g.rotateX(Math.PI / 2); add(mesh(g, soft((i + j) & 1 ? PAL.pink : PAL.coral, { c2: 0xffffff, pat: 'aa(sin(atan(vO.x,vO.z)*8.)-.35)' }), x, 0.16, z));
      const d = mesh(new THREE.CircleGeometry(0.8, 48), new THREE.MeshBasicMaterial({ color: 0x3a1650 }), x, 0.1, z); d.rotation.x = -Math.PI / 2; d.castShadow = false; add(d);
      const u = up[i + ',' + j]; if (u) add(mole(u[0], x, z, u[1]));
    }));
    const m = hammer(); m.position.set(1.15, 2.35, 3.55); m.rotation.set(0.35, -0.25, -0.75); add(m);
    const star = new THREE.Shape(); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283, r = i & 1 ? 0.95 : 1.42; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const sg = mesh(new THREE.ExtrudeGeometry(star, { depth: 0.05, bevelSize: 0.08, bevelThickness: 0.06, bevelSegments: 5 }), soft(0xffffff, { sss: 0.9 }), 0, 0.42, 3.6); sg.rotation.x = -Math.PI / 2; add(sg);
    frame(47, 0, box(w / 2 + 0.7, h / 2 + 0.6, 0, 1.4), 0.95, 0.72, -0.84); post = { tilt: 0.6, rad: 0.5 }; light = { size: 9 };
  },
  sinuca() {
    sky(scene, 0x86c9ff, 0xffd6f0); const w = 7, h = 12.6; island(w, h, PAL.violet); add(mesh(puff(w + 0.3, 0.6, h + 0.3, 0.12, 12), soft(PAL.mint, { fin: 'pelucia', sss: 0.24, rim: 0.1, c2: 0x34e0b0, pat: 'aa(sin((vO.x-vO.z)*3.4))*.55' }), 0, -0.3, 0)); clouds(9, -9, 12);
    const ho = []; for (const x of [-1, 1]) for (const z of [-1, 0, 1]) ho.push([x * (w / 2 + (z ? 0.02 : 0.22)), z * (h / 2 + 0.02)]);
    for (const [x, z] of ho) { const d = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 48), new THREE.MeshBasicMaterial({ color: 0x33124d }), x, 0.012, z); d.castShadow = false; add(d); const g = new THREE.TorusGeometry(0.62, 0.17, 20, 56); g.rotateX(Math.PI / 2); add(mesh(g, soft(PAL.sun), x, 0.16, z)); }
    const rail = (x, z, a, b) => { add(mesh(puff(a, 0.78, b, 0.34, 12, 0.03), soft(PAL.pink), x, 0.2, z)); const n = Math.round(Math.max(a, b) / 1.5); for (let i = 1; i < n; i++) { const t = (i / n - 0.5) * Math.max(a, b); add(mesh(new THREE.SphereGeometry(0.09, 20, 16), gloss(0xffffff), x + (a > b ? t : 0), 0.61, z + (a > b ? 0 : t))); } };
    for (const s of [-1, 1]) { rail(0, s * (h / 2 + 0.36), w - 1.25, 0.74); rail(s * (w / 2 + 0.36), h / 4, 0.74, h / 2 - 1.25); rail(s * (w / 2 + 0.36), -h / 4, 0.74, h / 2 - 1.25); }
    const ball = (x, z, c, c2, k) => { const m = mesh(new THREE.SphereGeometry(0.36, 48, 32), soft(c, { fin: 'goma', sss: 0.3, rim: 0.2, c2, pat: k ? 'aa(.13-abs(vO.y))+aa(.135-length(vO.xz))*step(0.,vO.y)' : 'aa(.15-length(vO.xz))*step(0.,vO.y)' }), x, 0.36, z); m.rotation.set(R() * 1.4 - 0.4, R() * 3, R() * 1.4 - 0.7); add(m); };
    const rk = [['bolota', 0, -3.2], ['onda', -0.39, -3.9], ['faisca', 0.42, -3.88], ['broto', -0.8, -4.55], ['bolota', 0.02, -4.6], ['onda', 0.84, -4.52], ['faisca', -2.1, -1.1], ['broto', 1.9, -1.9], ['bolota', 2.35, 1.0], ['onda', -2.55, 2.4], ['broto', -1.1, 0.35], ['faisca', 1.0, 3.9]]; rk.forEach(([n, x, z], i) => ball(x, z, WHO[n].c, 0xffffff, i % 2)); ball(-0.6, 2.7, 0xffffff, 0xffffff, 0);
    const A = V(-0.6, 0.36, 2.7), D = V(0.1, 0, -1).normalize(); for (let i = 1; i < 11; i++) { const m = mesh(new THREE.SphereGeometry(0.095 - i * 0.0045, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }), A.x + D.x * (0.35 + i * 0.5), 0.12, A.z + D.z * (0.35 + i * 0.5)); m.castShadow = false; add(m); }
    const c0 = A.clone().addScaledVector(D, -0.85).add(V(0, 0.05, 0)), c1 = A.clone().addScaledVector(D, -6.4).add(V(0, 1.25, 0)); add(mesh(tube(new THREE.LineCurve3(c0, c1), (t) => (0.09 + t * 0.12) * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 40), 0.5), 90, 24), soft(PAL.coral, { c2: 0xffffff, pat: 'aa(sin(vO.z*5.+atan(vO.x+.9,vO.y)*2.))' })));
    frame(58, 0, box(w / 2 + 0.8, h / 2 + 0.8, 0, 0.6), 0.95, 0.74, -0.86); post = { tilt: 0.6, rad: 0.45 }; light = { size: 11 };
  },
};
// ---------------------------------------------------------------- props
function mascotHead(who, mood) { const m = mascot(who, { mood }), s = 0.86; m.children.forEach(c => { c.position.y -= 0.62; }); const b = m.children[0]; b.material = soft(WHO[who].c); b.material.clippingPlanes = [new THREE.Plane(V(0, 1, 0), 0.02)]; renderer.localClippingEnabled = true; m.scale.multiplyScalar(s); return m; }
function fruit(p, k) { const c = [PAL.coral, PAL.violet, PAL.pink][k], f = blend([[ell(0, 0.34, 0, 0.36, 0.32, 0.36), 0], [ell(-0.13, 0.44, 0, 0.22, 0.2, 0.26), 0.1], [ell(0.13, 0.44, 0, 0.22, 0.2, 0.26), 0.1]]); const m = add(mesh(netMesh(f, [-0.5, -0.1, -0.5], [0.5, 0.85, 0.5], 0.03), soft(c, { fin: 'goma' }), p.x, 0.0, p.z)); m.rotation.y = 0.4; const l = add(mesh(netMesh(blend([[cap(0, 0.55, 0, 0.04, 0.78, 0, 0.035), 0], [ell(0.18, 0.80, 0, 0.17, 0.06, 0.09), 0.04]]), [-0.2, 0.4, -0.2], [0.5, 1, 0.2], 0.022), soft(PAL.mint), p.x, 0, p.z)); l.rotation.y = 0.4; }
function mole(k, x, z, up) {
  const G = new THREE.Group(), bomb = k === 'bomba', c = { toupeira: 0xc98a5a, ouro: 0xffcf2e, hit: 0xc98a5a, bomba: 0x4a2f7a }[k], y = -0.86 + up * 1.08, S = new THREE.SphereGeometry(1, 32, 24), hit = k === 'hit';
  const f = blend([[ell(0, 0.5, 0, 0.58, 0.72, 0.54), 0], [ell(0, 0.98, 0, 0.5, 0.44, 0.48), 0.3], ...(bomb ? [[cap(0, 1.35, 0, 0.1, 1.6, 0, 0.09), 0.1]] : [[ell(-0.38, 1.3, 0, 0.14, 0.14, 0.09), 0.08], [ell(0.38, 1.3, 0, 0.14, 0.14, 0.09), 0.08], [ell(0, 0.93, 0.42, 0.26, 0.18, 0.16), 0.12]])]);
  G.add(mesh(netMesh(f, [-0.8, -0.4, -0.75], [0.8, 1.8, 0.8], 0.034), soft(c, { fin: k === 'ouro' ? 'goma' : 'vinil', c2: 0xffdcb8, pat: bomb ? '0.' : 'aa(1.-length((vO.xy-vec2(0.,.90))/vec2(.27,.19)))*step(.2,vO.z)' })));
  const e = (g, m, a, b, d, s) => { const q = mesh(g, m, a, b, d); q.scale.set(...s); q.castShadow = false; G.add(q); };
  for (const s of [-1, 1]) { if (hit) { for (const r of [0.8, -0.8]) { const q = mesh(puff(0.2, 0.055, 0.05, 0.024, 4), gloss(PAL.ink), s * 0.2, 1.12, 0.47); q.rotation.z = r; G.add(q); } } else { e(S, gloss(bomb ? 0xffffff : PAL.ink), s * 0.19, 1.12, 0.45, [0.098, 0.135, 0.05]); e(S, new THREE.MeshBasicMaterial({ color: bomb ? 0x2a1746 : 0xffffff }), s * 0.19 + (bomb ? -s * 0.02 : 0.02), bomb ? 1.1 : 1.165, 0.492, bomb ? [0.035, 0.045, 0.012] : [0.034, 0.042, 0.014]); } }
  if (!bomb) { e(S, gloss(0xff5c8d), 0, 1.0, 0.585, [0.1, 0.07, 0.07]); for (const s of [-1, 1]) e(puff(0.1, 0.14, 0.05, 0.02, 4), gloss(0xffffff), s * 0.052, 0.80, 0.555, [1, 1, 1]); } else { const sp = mesh(new THREE.IcosahedronGeometry(0.13, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd24a).multiplyScalar(2.4) }), 0.12, 1.72, 0); G.add(sp); for (const s of [-1, 1]) { const b = mesh(puff(0.24, 0.05, 0.05, 0.024, 4), gloss(0xffffff), s * 0.2, 1.27, 0.40); b.rotation.z = -s * -0.4; G.add(b); } }
  if (hit) G.scale.set(1.12, 0.72, 1.12); G.position.set(x, y + (hit ? 0.35 : 0), z + 0.02); return G;
}
function hammer() { const g = new THREE.Group(); const rib = (t) => { const e = Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 12), 0.3), m = Math.abs(t - 0.5) < 0.27 ? 0.86 + 0.1 * Math.cos(t * 6.283 * 9.25) : 1.08; return 0.72 * m * e; }; const a = mesh(tube(new THREE.LineCurve3(V(0, -1.15, 0), V(0, 1.15, 0.0001)), rib, 220, 60), soft(PAL.sky, { c2: PAL.sun, pat: 'aa(abs(vO.y)-.62)' })); const h = mesh(tube(new THREE.LineCurve3(V(0.5, 0, 0), V(3.5, 0, 0.0001)), (t) => 0.2 * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 24), 0.4) * (t > 0.86 ? 1.35 : 1), 120, 30), soft(0xffffff, { c2: PAL.pink, pat: 'aa(sin(vO.x*7.+atan(vO.y,vO.z)))' })); g.add(a, h); return g; }
// Wet paint: distance field of the strokes -> colour + height map on one plane.
function paint(w, h) {
  const PX = 110, X = w * PX, Z = h * PX, st = { bolota: [[7.6, 0.8, 7.6, 4.2], [7.6, 4.2, 5, 5.2], [5, 5.2, 5.4, 1.4], [5.4, 1.4, 6.6, 2.6]], onda: [[1, 13, 1.2, 9.4], [1.2, 9.4, 4.2, 9], [1, 13, 4, 12.6], [2.2, 11, 3, 11]], broto: [[1, 1, 1.1, 5.4], [1.1, 5.4, 3, 6.6], [3, 1, 3, 4], [1, 1, 3, 1]], faisca: [[7.9, 7.6, 8, 13], [8, 13, 5.6, 12.8], [5.6, 12.8, 6, 9.8], [6, 9.8, 7.9, 7.6], [6.8, 11, 7, 11.4]] };
  const mk = () => { const c = document.createElement('canvas'); c.width = X; c.height = Z; return c; }, a = mk(), b = mk(), ga = a.getContext('2d'), gb = b.getContext('2d'), ia = ga.createImageData(X, Z), ib = gb.createImageData(X, Z), L = Object.entries(st).map(([k, s]) => [new THREE.Color(WHO[k].c).convertLinearToSRGB(), s]);
  for (let j = 0, o = 0; j < Z; j++) for (let i = 0; i < X; i++, o += 4) {
    const x = i / PX, z = j / PX, wob = Math.sin(x * 5.1 + Math.sin(z * 3.3)) * 0.05 + Math.sin(z * 6.7 + x * 2.1) * 0.045; let bd = 9, c = null; for (const [cc, s] of L) for (const [p, q2, r, t] of s) { const dx = r - p, dz = t - q2, u = Math.min(1, Math.max(0, ((x - p) * dx + (z - q2) * dz) / (dx * dx + dz * dz))), d = len2(x - p - dx * u, z - q2 - dz * u) - 0.66; if (d < bd) { bd = d; c = cc; } }
    const e = bd + wob, on = Math.min(1, Math.max(0, -e * PX * 0.7)), hgt = e < 0 ? 0.35 + 0.65 * Math.sqrt(1 - Math.pow(Math.max(0, 1 + e / 0.22), 2)) : 0; const gx = Math.min(x % 1, 1 - x % 1), gz = Math.min(z % 1, 1 - z % 1), gl = Math.min(1, Math.min(gx, gz) / 0.045), base = (Math.floor(x) + Math.floor(z)) & 1 ? [255, 252, 255] : [240, 236, 252], sh = 1 - 0.16 * (1 - gl);
    const col = [c.r, c.g, c.b]; for (let k = 0; k < 3; k++) ia.data[o + k] = base[k] * sh * (1 - on) + col[k] * 255 * on; ia.data[o + 3] = 255; const v = (on > 0.5 ? 60 + hgt * 180 : 40 * gl); ib.data[o] = ib.data[o + 1] = ib.data[o + 2] = v; ib.data[o + 3] = 255;
  }
  ga.putImageData(ia, 0, 0); gb.putImageData(ib, 0, 0); const T = new THREE.CanvasTexture(a), U = new THREE.CanvasTexture(b); T.colorSpace = THREE.SRGBColorSpace; T.anisotropy = U.anisotropy = 8; const m = mesh(new THREE.PlaneGeometry(w + 0.2, h + 0.2), soft(0xffffff, { map: T, bump: U, bs: 7, roughness: 0.22, clearcoat: 0.45, sss: 0.34, rim: 0 }), 0, 0.03, 0); m.rotation.x = -Math.PI / 2; return m;
}
const len2 = Math.hypot;
try {
  S[name](); studio(renderer, scene, light); const p = new Post(renderer, W, H); cam.updateMatrixWorld(); p.render(scene, cam, post);
  let t = 0, n = 0; scene.traverse(o => { if (o.isMesh) { n++; t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.count || 1); } }); document.title = `ok ${name} tris=${Math.round(t)} meshes=${n}`;
} catch (e) { document.getElementById('e').textContent += e.stack; document.title = 'erro'; }
