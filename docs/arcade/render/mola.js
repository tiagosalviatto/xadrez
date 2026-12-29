// mola.js: the bouncy feel, playable. Two layers per mascot:
//   driver  = invisible circle on the floor (x, z, y, velocity, collisions). The ONLY thing a real game would send.
//   visual  = springs that chase the driver: lean (Kp/Kd torque), squash, ear lag, arm flail. Local, never sent.
import * as THREE from 'three';
import { V, PAL, WHO, rng, soft, puff, tube, mesh, mascot, sky, cloud, studio } from './kit.js';
export function start(cv, P, onFps) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, R = rng(5);
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); r.shadowMap.enabled = true; r.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.5, 400); sky(scene, 0x58c4ff, 0xffd3ec); studio(r, scene, { size: 7 });
  scene.traverse(o => { if (o.isDirectionalLight) { o.shadow.mapSize.set(1024, 1024); o.shadow.radius = 4; } });
  const RAD = 4.1, disc = (a, h, y, c, o) => scene.add(mesh(tube(new THREE.LineCurve3(V(0, y, 0), V(0, y + h, 0.0001)), (t) => a * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 5), 0.2), 40, 72), soft(c, o)));
  disc(RAD + 0.95, 1, -1, 0xffffff, { c2: PAL.pink, pat: 'aa(sin(atan(vO.x,vO.z)*20.))' }); disc(RAD + 2, 1, -1.9, PAL.violet); const flo = mesh(new THREE.CircleGeometry(RAD + 0.55, 72), soft(0xffd3e6), 0, 0.012, 0); flo.rotation.x = -Math.PI / 2; scene.add(flo);
  const rg = new THREE.TorusGeometry(RAD + 0.5, 0.2, 16, 90); rg.rotateX(Math.PI / 2); scene.add(mesh(rg, soft(PAL.sun), 0, 0.12, 0));
  for (const [x, y, z, w] of [[-9, -4, -8, 9], [9, -4, -9, 10], [-10, 3.5, -22, 8], [11, 5, -24, 9]]) { const c = cloud(R, w); c.position.set(x, y, z); c.castShadow = false; scene.add(c); }
  // All vertices of a mascot live in one space, so one bend deforms body, eyes, mouth and ears together.
  const bend = (u) => (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uL,uE; uniform vec2 uA;').replace('#include <begin_vertex>', `#include <begin_vertex>
    { float y=max(position.y,0.), k=pow(y/1.3,1.5); transformed.xz += uL*k; transformed.y -= dot(uL,uL)*k*.35; transformed.xz += uE*smoothstep(1.4,2.,y);
      float a=smoothstep(.56,.95,abs(position.x))*step(.3,y)*step(y,1.4); transformed.y += a*(position.x<0.?uA.x:uA.y); }`); };
  const mk = (who, x, z) => {
    const g = mascot(who, { arms: [[-0.86, 0.66, 0.16], [0.86, 0.66, 0.16]] }), u = { uL: { value: new THREE.Vector2() }, uE: { value: new THREE.Vector2() }, uA: { value: new THREE.Vector2() } };
    for (const m of [...g.children]) { m.updateMatrix(); m.geometry = m.geometry.clone().applyMatrix4(m.matrix); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1); m.material = m.material.clone === undefined ? m.material : m.material; const old = m.material.onBeforeCompile, key = m.material.customProgramCacheKey(), b = bend(u); const q = m.material; if (!q.userData.b) { q.userData.b = 1; q.onBeforeCompile = (s, rr) => { old.call(q, s, rr); b(s); }; q.customProgramCacheKey = () => key + 'bend' + who; } m.frustumCulled = false; if (m.castShadow) { m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.customDepthMaterial.onBeforeCompile = b; m.customDepthMaterial.customProgramCacheKey = () => 'dep' + who; } }
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.8, 40), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { o: { value: 0.5 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float o; void main(){ gl_FragColor=vec4(.42,.13,.5,o*pow(max(0.,1.-length(u)),1.3)); }' })); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; scene.add(g, blob);
    return { who, g, u, blob, x, z, y: 0, vx: 0, vy: 0, vz: 0, tx: 0, tz: 0, ry: 0, lx: 0, lz: 0, wx: 0, wz: 0, ex: 0, ez: 0, qx: 0, qz: 0, s: 1, vs: 0, ph: R() * 6, stop: 0, stun: 0, next: 1 + R() * 2 };
  };
  const all = [mk('bolota', 0, 1.7), mk('onda', -2.1, -0.6), mk('faisca', 2.1, -0.5), mk('broto', 0, -2.1)], me = all[0];
  const jump = (b, v = 6.4) => { if (b.y > 0.02) return; b.vy = v; b.y = 0.03; b.vs += 7 * P.squash; };
  const hit = (b, nx, nz, f) => { b.vx += nx * f; b.vz += nz * f; b.wx += nx * f * 1.1; b.wz += nz * f * 1.1; b.vs -= f * 0.75 * P.squash; b.stop = 0.045; if (f > P.recover) b.stun = 0.75; };
  let drag = null, idle = 0;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dy: 0 }; idle = 0; });
  cv.addEventListener('pointermove', (e) => { if (!drag) return; drag.dx = e.clientX - drag.x; drag.dy = e.clientY - drag.y; });
  const up = () => { if (drag && performance.now() - drag.t < 260 && Math.hypot(drag.dx, drag.dy) < 12) jump(me); drag = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', () => { drag = null; });
  function step(h) {
    for (const b of all) {
      b.next -= h; let ax = 0, az = 0;
      if (b === me && drag) { const L = Math.hypot(drag.dx, drag.dy), k = L < 10 ? 0 : Math.min(1, L / 60); ax = drag.dx / (L || 1) * k; az = drag.dy / (L || 1) * k; }
      else if (!calm && (b !== me || idle > 4)) { if (b.next < 0) { b.next = 0.9 + R() * 1.6; const a = R() * 6.283, k = R() < 0.3 ? 0 : 0.75; b.tx = Math.cos(a) * k - b.x * 0.12; b.tz = Math.sin(a) * k - b.z * 0.12; if (R() < 0.45) jump(b, 5 + R() * 2); } ax = b.tx; az = b.tz; }
      if (b.stun > 0) { b.stun -= h; ax = az = 0; if (b.stun <= 0) jump(b, 4.2); }
      // driver: accelerate towards the wanted speed, gravity, floor, wall
      const pvx = b.vx, pvz = b.vz, gr = b.y > 0.01 ? 3 : b.stun > 0 ? 2.2 : 9; b.vx += (ax * 4.6 - b.vx) * Math.min(1, gr * h); b.vz += (az * 4.6 - b.vz) * Math.min(1, gr * h);
      b.x += b.vx * h; b.z += b.vz * h; b.vy -= 19 * h; b.y += b.vy * h;
      if (b.y < 0) { if (b.vy < -1.5) { b.vs += b.vy * 1.15 * P.squash; } b.y = 0; b.vy = 0; }
      const d = Math.hypot(b.x, b.z); if (d > RAD - 0.28) { const nx = b.x / d, nz = b.z / d, v = b.vx * nx + b.vz * nz; b.x = nx * (RAD - 0.28); b.z = nz * (RAD - 0.28); if (v > 0.5) { b.vx -= nx * v; b.vz -= nz * v; hit(b, -nx, -nz, 1.8 + v * 0.7); } }
      // visual springs: they only read the driver
      if (b.stop > 0) { b.stop -= h; continue; }
      const kp = P.kp * (b.stun > 0 ? 0.18 : 1), kd = P.kd * (b.stun > 0 ? 0.6 : 1), dax = (b.vx - pvx) / h, daz = (b.vz - pvz) / h;
      const goX = b.vx * 0.028 * P.lean, goZ = b.vz * 0.028 * P.lean; b.wx += (kp * (goX - b.lx) - kd * b.wx - dax * 0.10 * P.lean) * h; b.wz += (kp * (goZ - b.lz) - kd * b.wz - daz * 0.10 * P.lean) * h; b.lx += b.wx * h; b.lz += b.wz * h; const m = Math.hypot(b.lx, b.lz); if (m > 0.6) { b.lx *= 0.6 / m; b.lz *= 0.6 / m; b.wx *= 0.6; b.wz *= 0.6; }
      b.qx += (90 * (-b.wx * 0.09 - b.ex) - 5 * b.qx) * h; b.qz += (90 * (-b.wz * 0.09 - b.ez) - 5 * b.qz) * h; b.ex += b.qx * h; b.ez += b.qz * h;
      const st = b.y > 0.02 ? 1 + Math.min(0.16, Math.abs(b.vy) * 0.02) * P.squash : 1; b.vs += (260 * (st - b.s) - 13 * b.vs) * h; b.s = Math.min(1.5, Math.max(0.55, b.s + b.vs * h));
      const sp = Math.hypot(b.vx, b.vz); b.ph += h * (5 + sp * 3.2); if (sp > 0.4 && b.stun <= 0) { let a = Math.atan2(b.vx, b.vz) - b.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); b.ry += a * Math.min(1, 7 * h); }
    }
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const a = all[i], b = all[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-3, D = 1.22; if (d < D && Math.abs(a.y - b.y) < 1.1) { const nx = dx / d, nz = dz / d, o = (D - d) / 2, v = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; a.x -= nx * o; a.z -= nz * o; b.x += nx * o; b.z += nz * o; if (v > 0.2) { hit(a, -nx, -nz, 0.9 + v * 0.65); hit(b, nx, nz, 0.9 + v * 0.65); } } }
  }
  let W = 0, H = 0, on = true, acc = 0, last = 0, n = 0, ft = 0, secs = 0;
  const fit = () => { W = cv.clientWidth; H = cv.clientHeight; if (!W) return; r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.setSize(W, H, false); cam.aspect = W / H; const d = Math.max(17, 24 / cam.aspect * 0.72); cam.position.set(0, d * 0.46, d * 0.88); cam.lookAt(0, 0.55, 0); cam.updateProjectionMatrix(); }; const ro = new ResizeObserver(fit); ro.observe(cv); const io = new IntersectionObserver((e) => { on = e[0].isIntersecting; }); io.observe(cv);
  function frame(t) {
    requestAnimationFrame(frame); if (!on) { last = t; ft = 0; return; } const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; idle += dt; acc += dt; while (acc > 1 / 120) { step(1 / 120); acc -= 1 / 120; }
    for (const b of all) { const w = 1 / Math.sqrt(b.s), sp = Math.min(1, Math.hypot(b.vx, b.vz) / 4), c = Math.cos(-b.ry), s = Math.sin(-b.ry), sw = Math.sin(b.ph * 2), fl = b.stun > 0 ? 0.45 : 0.08 + sp * 0.3; b.g.position.set(b.x, b.y + Math.abs(Math.sin(b.ph)) * 0.09 * sp * (b.y < 0.02 ? 1 : 0), b.z); b.g.rotation.y = b.ry; b.g.scale.set(w, b.s, w); b.u.uL.value.set(b.lx * c + b.lz * s, -b.lx * s + b.lz * c); b.u.uE.value.set(b.ex * c + b.ez * s, -b.ex * s + b.ez * c); b.u.uA.value.set(sw * fl + b.y * 0.4, -sw * fl + b.y * 0.4); b.blob.position.x = b.x; b.blob.position.z = b.z; b.blob.material.uniforms.o.value = 0.75 / (1 + b.y * 2); b.blob.scale.setScalar(1 + b.y * 0.3); }
    r.render(scene, cam); n++; if (!ft) { ft = t; n = 0; } else if (t - ft > 1000) { if (++secs > 2) onFps(Math.round(n * 1000 / (t - ft))); ft = t; n = 0; }
  }
  fit(); requestAnimationFrame(frame);
  return { jump: () => { idle = 0; jump(me); }, shove: () => { idle = 0; const a = R() * 6.283; hit(me, Math.cos(a), Math.sin(a), 5.2); }, all };
}
