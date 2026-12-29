// arena.js: the stage: renderer, sky, light, camera, mascots. Used by the lobby, by Trombada, by medir.html and, through
// palcoDeJogo(), by every other game (docs: src/jogos/CONTRATO.md).
// Two layers per mascot: the DRIVER (circle on the floor: what the network carries) and the VISUAL springs (local, never sent).
import * as THREE from 'three';
import { V, PAL, WHO, rng, soft, tube, mesh, mascot, sky, studio, Post, lerMalha } from './kit.js';
export const AJUSTE = { kp: 70, kd: 5, lean: 1, squash: 1, recover: 5.2 }, RAIO = 4.1;
// The stage fits the group: a duel on a 4-player floor would feel empty.
export const PALCO = { 1: { raio: 3.2, larg: 6.1 }, 2: { raio: 3.2, larg: 6.1 }, 3: { raio: 3.7, larg: 6.6 }, 4: { raio: 4.1, larg: 7.4 } };
const VAGAS = { 1: [[0, 0.7]], 2: [[-1.0, 0.6], [1.0, 0.6]], 3: [[0, 0.95], [-1.75, 0], [1.75, 0]], 4: [[-0.95, 0.75], [0.95, 0.75], [-2.55, -0.35], [2.55, -0.35]] }; // lobby spots by group size
export const NIVEIS = { leve: null, medio: { ao: 8, rep: 2, foco: 1, msaa: 4 }, completo: { ao: 24, rep: 7, foco: 48, msaa: 4 } };

export async function criarArena(cv, { nivel = 'leve', evento = () => {}, adapta = true, cego = false } = {}) { // cego: everything runs, nothing is drawn (the computer player); the owner calls passo(t)
  const pasta = new URL('../assets/malhas/', import.meta.url), [mNuvem, ...mB] = await Promise.all(['nuvem', ...Object.keys(WHO)].map(n => lerMalha(new URL(n + '.bin', pasta)))), malhas = Object.fromEntries(Object.keys(WHO).map((w, i) => [w, mB[i]]));
  const P = AJUSTE, R = rng(5), nada = () => {}, r = cego ? { shadowMap: {}, setPixelRatio: nada, setSize: nada, setRenderTarget: nada, render: nada, dispose: nada, compileAsync: async () => {}, getContext: nada } : new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  r.shadowMap.enabled = true; let raio = RAIO, turma = 4; const piso = new THREE.Group(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.5, 400);
  sky(scene, 0x58c4ff, 0xffd3ec); studio(cego ? null : r, scene, { size: 7 }); scene.traverse(o => { if (o.isDirectionalLight) { o.shadow.mapSize.set(1024, 1024); o.shadow.radius = 4; } });
  scene.add(piso); const disc = (a, h, y, c, o) => piso.add(mesh(tube(new THREE.LineCurve3(V(0, y, 0), V(0, y + h, 0.0001)), (t) => a * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 5), 0.2), 40, 72), soft(c, o)));
  disc(RAIO + 0.95, 1, -1, 0xffffff, { c2: PAL.pink, pat: 'aa(sin(atan(vO.x,vO.z)*20.))' }); disc(RAIO + 2, 1, -1.9, PAL.violet);
  const chao = mesh(new THREE.CircleGeometry(RAIO + 0.55, 72), soft(0xffd3e6), 0, 0.012, 0); chao.rotation.x = -Math.PI / 2; piso.add(chao);
  const rg = new THREE.TorusGeometry(RAIO + 0.5, 0.2, 16, 90); rg.rotateX(Math.PI / 2); piso.add(mesh(rg, soft(PAL.sun), 0, 0.12, 0));
  const mn = soft(0xffffff, { roughness: 0.7, clearcoat: 0, sss: 0.55, rim: 0.3 }); for (const [x, y, z, w] of [[-9, -4, -8, 1], [9, -4, -9, 1.1], [-10, 3.5, -22, 0.9], [11, 5, -24, 1]]) { const c = mesh(mNuvem, mn, x, y, z); c.scale.set(x < 0 ? w : -w, w, w); c.castShadow = false; scene.add(c); }

  // One bend for body, face and ears: all vertices of a mascot are baked into the same space.
  const dobra = (u) => (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uL,uE,uA;').replace('#include <begin_vertex>', `#include <begin_vertex>
    { float y=max(position.y,0.), k=pow(y/1.3,1.5); transformed.xz += uL*k; transformed.y -= dot(uL,uL)*k*.35; transformed.xz += uE*smoothstep(1.4,2.,y);
      float a=smoothstep(.56,.95,abs(position.x))*step(.3,y)*step(y,1.4); transformed.y += a*(position.x<0.?uA.x:uA.y); }`); };
  const prontos = {}; // meshes by mascot, built once
  function corpo(w) {
    if (prontos[w]) return prontos[w]; const g = mascot(w, { malha: malhas[w] }), u = { uL: { value: new THREE.Vector2() }, uE: { value: new THREE.Vector2() }, uA: { value: new THREE.Vector2() } }, b = dobra(u);
    for (const m of g.children) {
      m.updateMatrix(); m.geometry = m.geometry.clone().applyMatrix4(m.matrix); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1); m.frustumCulled = false; const q = m.material;
      if (!q.userData.b) { q.userData.b = 1; const old = q.onBeforeCompile, key = q.customProgramCacheKey(); q.onBeforeCompile = (s, x) => { old.call(q, s, x); b(s); }; q.customProgramCacheKey = () => key + 'dobra'; }
      if (m.castShadow) { m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.customDepthMaterial.onBeforeCompile = b; m.customDepthMaterial.customProgramCacheKey = () => 'sombra'; }
    }
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.8, 40), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { o: { value: 0.5 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float o; void main(){ gl_FragColor=vec4(.42,.13,.5,o*pow(max(0.,1.-length(u)),1.3)); }' }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; return (prontos[w] = { g, u, blob });
  }
  const bolas = new Map(); let meu = null, modo = 'sala';
  const vaga = (l) => (VAGAS[turma] || VAGAS[4])[l] || [0, 0];
  function por(id, w, lugar) {
    let b = bolas.get(id); if (b && b.w === w) { b.lugar = lugar; return b; } if (b) tirar(id);
    const c = corpo(w), [x, z] = vaga(lugar); b = { id, w, lugar, ...c, x, z, y: 3.2, vx: 0, vy: 0, vz: 0, ry: 0, lx: 0, lz: 0, wx: 0, wz: 0, ex: 0, ez: 0, qx: 0, qz: 0, s: 1, vs: 0, ph: R() * 6, stop: 0, stun: 0, dx: 0, dz: 0, alvo: null, pulos: 0, esfria: 0, passo: 0 };
    scene.add(c.g, c.blob); bolas.set(id, b); return b;
  }
  function tirar(id) { const b = bolas.get(id); if (b) { scene.remove(b.g, b.blob); bolas.delete(id); } }
  const pular = (b, v = 6.4) => { if (b.y > 0.02) return; b.vy = v; b.y = 0.03; b.vs += 7 * P.squash; b.pulos++; evento('jump_boing', { b, v }); };
  const bater = (b, nx, nz, f, fisico = true) => { if (fisico) { b.vx += nx * f; b.vz += nz * f; } b.wx += nx * f * 1.1; b.wz += nz * f * 1.1; b.vs -= f * 0.75 * P.squash; b.stop = 0.045; if (f > P.recover && b.stun <= 0) { b.stun = 0.75; evento('stumble_wobble', { b }); } };

  // Lobby play (brincar.js). p jump, g flip in the air, v run to, s held at, l let go with speed, c poke, o small silent hop. Returns false for anything malformed.
  const num = (v, m) => (Number.isFinite(v) ? Math.max(-m, Math.min(m, v)) : 0), dentroX = (b, x) => { const l = Math.sqrt(Math.max(0.1, (raio - 0.45) ** 2 - b.z ** 2)); return Math.max(-l, Math.min(l, num(x, 9))); };
  function acao(id, a) {
    const b = bolas.get(id); if (!b || modo !== 'sala' || !Array.isArray(a)) return false; const [t, x, y, vx, vy] = a, chao = b.y < 0.03;
    if (t === 'p') pular(b); else if (t === 'g') { if (chao) pular(b); if (!b.gira && !b.preso) { b.gira = 0.001; b.vy = Math.max(b.vy, 5); evento('dive_whoosh', { b }); } }
    else if (t === 'v') { const p = [num(x, 9), num(y, 9)], d = Math.hypot(...p), k = Math.min(1, (raio - 0.6) / (d || 1)); b.ir = [p[0] * k, p[1] * k]; b.irAte = 5; }
    else if (t === 's') { if (!b.preso) { evento('grab_squeak', { b }); b.gira = 0; b.vs += 5; } b.preso = [dentroX(b, x), Math.max(0.1, Math.min(3.4, num(y, 9)))]; b.solta = 1.5; }
    else if (t === 'l') { if (!b.preso) return false; b.preso = null; b.bracoE = b.bracoD = 0; b.lancado = true; b.vx = num(vx, 11); b.vy = Math.max(-6, num(vy, 9)); if (b.y < 0.03) b.y = 0.03; evento('grab_squeak', { b, release: true }); if (Math.hypot(b.vx, b.vy) > 3) { evento('throw_toss', { b }); if (Math.hypot(b.vx, b.vy) > 7) b.gira = 0.001; } }
    else if (t === 'c') { const l = x > 0 ? 1 : -1; bater(b, l, 0, 2.6); b.vs -= 3; evento('bean_bump', { b, v: 3 }); }
    else if (t === 'o') { if (chao) { b.vy = 3.2; b.y = 0.03; b.vs += 4; b.mudo = true; } } else return false; return true;
  }

  // Springs of one mascot: read only its driver (x, y, z, vx, vz, vy). ovx/ovz = speed one step before.
  function molas(b, h, ovx, ovz) {
    if (b.stop > 0) { b.stop -= h; return; } // hitstop: visual only, the driver never stops
    const kp = P.kp * (b.stun > 0 ? 0.18 : 1), kd = P.kd * (b.stun > 0 ? 0.6 : 1), dax = Math.max(-60, Math.min(60, (b.vx - ovx) / h)), daz = Math.max(-60, Math.min(60, (b.vz - ovz) / h)), gx = b.vx * 0.028 * P.lean, gz = b.vz * 0.028 * P.lean;
    b.wx += (kp * (gx - b.lx) - kd * b.wx - dax * 0.1 * P.lean) * h; b.wz += (kp * (gz - b.lz) - kd * b.wz - daz * 0.1 * P.lean) * h; b.lx += b.wx * h; b.lz += b.wz * h;
    const m = Math.hypot(b.lx, b.lz); if (m > 0.6) { b.lx *= 0.6 / m; b.lz *= 0.6 / m; b.wx *= 0.6; b.wz *= 0.6; }
    b.qx += (90 * (-b.wx * 0.09 - b.ex) - 5 * b.qx) * h; b.qz += (90 * (-b.wz * 0.09 - b.ez) - 5 * b.qz) * h; b.ex += b.qx * h; b.ez += b.qz * h;
    const st = b.y > (b.chao || 0) + 0.02 ? 1 + Math.min(0.16, Math.abs(b.vy) * 0.02) * P.squash : 1; b.vs += (260 * (st - b.s) - 13 * b.vs) * h; b.s = Math.min(1.5, Math.max(0.55, b.s + b.vs * h));
  }
  function posar(b) {
    const k = b.tam || 1, w = k / Math.sqrt(b.s), sp = Math.min(1, Math.hypot(b.vx, b.vz) / 4), c = Math.cos(-b.ry), s = Math.sin(-b.ry), sw = Math.sin(b.ph * 2), fl = b.stun > 0 ? 0.45 : 0.08 + sp * 0.3, alt = b.y - (b.chao || 0);
    b.g.position.set(b.x, b.y + Math.abs(Math.sin(b.ph)) * 0.09 * sp * k * (alt < 0.02 ? 1 : 0), b.z); b.g.rotation.y = b.ry; b.g.scale.set(w, b.s * k, w); b.u.uL.value.set(b.lx * c + b.lz * s, -b.lx * s + b.lz * c); b.u.uE.value.set(b.ex * c + b.ez * s, -b.ex * s + b.ez * c); if (b.gira) { const a = b.gira * b.gira * (3 - 2 * b.gira) * 6.2832, c = 0.9 * k, n = c * Math.sin(a); b.g.rotation.order = 'YXZ'; b.g.rotation.x = a; b.g.position.x -= n * Math.sin(b.ry); b.g.position.z -= n * Math.cos(b.ry); b.g.position.y += c * (1 - Math.cos(a)); b.girou = true; } else if (b.girou) { b.g.rotation.x = 0; b.girou = false; }
    b.u.uA.value.set(sw * fl + Math.min(1, alt) * 0.4 + (b.bracoE || 0), -sw * fl + Math.min(1, alt) * 0.4 + (b.bracoD || 0));
    b.blob.position.set(b.x, (b.chao || 0) + 0.02, b.z); b.blob.scale.setScalar(k); b.blob.material.uniforms.o.value = 0.75 / (1 + alt * 2);
  }
  function passo(h) {
    const L = [...bolas.values()];
    for (const b of L) {
      let ax = 0, az = 0; b.esfria -= h; const eu = b.id === meu, ovx = b.vx, ovz = b.vz; if (b.gira) { b.gira += h / 0.5; if (b.gira >= 1) b.gira = 0; }
      if (b.preso) { // in somebody's fingers: hangs, kicks, swings
        const q = Math.min(1, 16 * h), x0 = b.x; b.x += (b.preso[0] - b.x) * q; b.y += (b.preso[1] - b.y) * q; b.vx += ((b.x - x0) / h - b.vx) * Math.min(1, 20 * h); b.vz = b.vy = 0; b.ph += h * 16; b.bracoE = 0.35 + 0.25 * Math.sin(b.ph); b.bracoD = 0.35 - 0.25 * Math.sin(b.ph); b.ry += -b.ry * Math.min(1, 7 * h); molas(b, h, ovx, ovz); if ((b.solta -= h) < 0) acao(b.id, ['l', 0, 0, 0, 0]); continue;
      }
      if (modo === 'sala') { b.irAte = (b.irAte || 0) - h; const ir = b.irAte > 0, [x, z] = ir ? b.ir : vaga(b.lugar), m = ir ? 1 : 0.5, k = (v) => Math.max(-m, Math.min(m, v * (ir ? 2.2 : 0.8))); ax = k(x - b.x); az = k(z - b.z); if (Math.hypot(ax, az) < 0.06) ax = az = 0; }
      else if (eu || b.auto) { ax = b.dx; az = b.dz; }
      if (b.stun > 0) { b.stun -= h; ax = az = 0; if (b.stun <= 0) { evento('recover_pop', { b }); pular(b, 4.2); } }
      if (b.alvo && modo === 'jogo' && !eu) { // remote: follow the last report, moved ahead by its own speed
        const a = b.alvo; a.x += a.vx * h; a.z += a.vz * h; const d = Math.exp(-2.5 * h); a.vx *= d; a.vz *= d; b.vx = a.vx + (a.x - b.x) * 7; b.vz = a.vz + (a.z - b.z) * 7;
      } else { const gr = b.y > 0.01 ? 3 : b.stun > 0 ? 2.2 : 9, q = Math.min(1, gr * h); b.vx += (ax * 4.6 - b.vx) * q; b.vz += (az * 4.6 - b.vz) * q; }
      b.x += b.vx * h; b.z += b.vz * h; b.vy -= 19 * h; b.y += b.vy * h;
      if (b.y < 0) { if (b.vy < -1.5) { b.vs += b.vy * 1.15 * P.squash; if (!b.mudo) evento('land_squish', { b, v: -b.vy }); if (modo === 'sala' && b.vy < -8.6 && b.lancado) { b.stun = 0.75; evento('stumble_wobble', { b }); } } b.mudo = b.lancado = false; b.y = 0; b.vy = 0; }
      const d = Math.hypot(b.x, b.z); if (d > raio - 0.28) { const nx = b.x / d, nz = b.z / d, v = b.vx * nx + b.vz * nz; b.x = nx * (raio - 0.28); b.z = nz * (raio - 0.28); if (v > 0.5) { b.vx -= nx * v; b.vz -= nz * v; const f = 1.8 + v * 0.7; bater(b, -nx, -nz, f, !b.alvo || eu); evento('bumper_bounce', { b, v: f }); } }
      molas(b, h, ovx, ovz);
      const sp = Math.hypot(b.vx, b.vz), ph0 = b.ph; b.ph += h * (5 + sp * 3.2); if (sp > 0.5 && b.y < 0.02 && b.stun <= 0 && Math.floor(b.ph / Math.PI) !== Math.floor(ph0 / Math.PI)) evento('footstep_bean', { b, v: sp });
      const quer = modo === 'sala' && sp < 0.5 ? 0 : sp > 0.4 && b.stun <= 0 ? Math.atan2(b.vx, b.vz) : null; if (quer != null) { const a = Math.atan2(Math.sin(quer - b.ry), Math.cos(quer - b.ry)); b.ry += a * Math.min(1, 7 * h); }
    }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-3; if (d >= 1.22 || Math.abs(a.y - b.y) > 1.1) continue;
      const nx = dx / d, nz = dz / d, o = 1.22 - d, v = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz, solto = (q) => !q.alvo || q.id === meu || modo === 'sala', A = solto(a), B = solto(b), k = A && B ? 0.5 : 1; // only what this phone drives is pushed
      if (A) { a.x -= nx * o * k; a.z -= nz * o * k; } if (B) { b.x += nx * o * k; b.z += nz * o * k; }
      if (v > 0.2 && a.esfria <= 0 && b.esfria <= 0) { a.esfria = b.esfria = 0.12; const f = 0.9 + v * 0.65; bater(a, -nx, -nz, f, A); bater(b, nx, nz, f, B); evento('bean_bump', { b: a.id === meu ? a : b, v }); }
    }
  }

  // ---- drawing
  let W = 0, H = 0, vivo = true, pausa = false, acc = 0, ult = 0, pos = null, niv = nivel, area = [0, 1], extra = null, jogoAtual = null, quadroFixo = null, tetoDpr = 2, lentos = 0, vistos = 0; const quadros = [];
  function ajusta() {
    W = cv.clientWidth; H = cv.clientHeight; if (!W || !H) return; const dpr = Math.min(tetoDpr, devicePixelRatio || 1); r.setPixelRatio(dpr); r.setSize(W, H, false); if (pos) { pos.solta(); pos = null; }
    r.toneMapping = NIVEIS[niv] ? THREE.NoToneMapping : THREE.NeutralToneMapping; if (NIVEIS[niv]) pos = new Post(r, Math.round(W * dpr), Math.round(H * dpr), NIVEIS[niv]);
    cam.aspect = W / H; if (quadroFixo) return enquadrar(); const el = modo === 'sala' ? 0.3 : 0.98, larg = modo === 'sala' ? PALCO[turma].larg : raio * 2 + 2.2, t = Math.tan(14 * Math.PI / 180), d = Math.max(modo === 'sala' ? 11 : 17, larg / 2 / t / cam.aspect); cam.position.set(0, Math.sin(el) * d + 0.8, Math.cos(el) * d); cam.lookAt(0, modo === 'sala' ? 0.9 : 0.2, 0); cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[9] = (area[0] + area[1]) - 1; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); // area = visible band (fractions from the top)
  }
  // Camera for a game: backs off until every point fits inside the band, then shifts the lens (no distortion).
  function enquadrar() {
    const { pts, el, az, faixa, margem, fov } = quadroFixo, e = el * Math.PI / 180, a = az * Math.PI / 180, dir = V(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)), c = new THREE.Box3().setFromPoints(pts).getCenter(V(0, 0, 0)), p = V(0, 0, 0), top = 1 - 2 * faixa[0], bot = 1 - 2 * faixa[1]; cam.fov = fov;
    for (let d = 3; d < 300; d *= 1.012) {
      cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); let lo = 9, hi = -9, m = 0;
      for (const t of pts) { p.copy(t).project(cam); if (p.z > 1) m = 9; m = Math.max(m, Math.abs(p.x)); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
      if (m <= margem && hi - lo <= top - bot) { cam.projectionMatrix.elements[9] = (hi + lo) / 2 - (top + bot) / 2; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); return; }
    }
  }
  // A clean stage for one game: hides the lobby floor and mascots, keeps sky, clouds and light.
  function palcoDeJogo() {
    const grupo = new THREE.Group(), masc = [], raio = new THREE.Raycaster(), pl = new THREE.Plane(), v = V(0, 0, 0); piso.visible = false; for (const id of [...bolas.keys()]) tirar(id); scene.add(grupo); jogoAtual = { masc };
    const px = (x, y) => { const q = cv.getBoundingClientRect(); return new THREE.Vector2((x - q.left) / q.width * 2 - 1, 1 - (y - q.top) / q.height * 2); };
    return { grupo, luz: scene.children.find(o => o.isDirectionalLight),
      camera({ pontos, el = 54, az = 0, faixa = [0.14, 0.94], margem = 0.96, fov = 28 }) { quadroFixo = { pts: pontos, el, az, faixa, margem, fov }; enquadrar(); },
      // One body per mascot kind. Move x, y, z, vx, vz, ry yourself; the springs follow. tam = size, chao = floor height.
      mascote(w, tam = 1) { const c = corpo(w), b = { w, ...c, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ry: 0, lx: 0, lz: 0, wx: 0, wz: 0, ex: 0, ez: 0, qx: 0, qz: 0, s: 1, vs: 0, ph: R() * 6, stop: 0, stun: 0, tam, chao: 0, pai(o) { o.add(c.g); c.blob.visible = false; }, empurra(ix, iz, f = 3) { b.wx += ix * f; b.wz += iz * f; }, aperta(f = 4) { b.vs -= f; }, estica(f = 6) { b.vs += f; } }; c.g.visible = c.blob.visible = true; grupo.add(c.g, c.blob); masc.push(b); return b; },
      chaoEm(x, y, alt = 0) { raio.setFromCamera(px(x, y), cam); pl.set(V(0, 1, 0), -alt); return raio.ray.intersectPlane(pl, v) ? { x: v.x, z: v.z } : null; },
      acerta(x, y, objs) { raio.setFromCamera(px(x, y), cam); return raio.intersectObjects(objs, true)[0] || null; },
      naTela(x, y, z) { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; },
      preparar() { return r.compileAsync(scene, cam); },
      fechar() { scene.remove(grupo); const meus = new Set(Object.values(prontos).flatMap(c => [c.g, c.blob])); for (const m of masc) { m.g.removeFromParent(); m.blob.removeFromParent(); m.g.rotation.set(0, 0, 0); m.blob.visible = true; m.blob.scale.setScalar(1); } grupo.traverse(o => { if (!meus.has(o) && o.isMesh) { o.geometry.dispose(); for (const q of [].concat(o.material)) { q.map?.dispose(); q.bumpMap?.dispose(); q.dispose(); } o.dispose?.(); } }); jogoAtual = null; quadroFixo = null; cam.fov = 28; piso.visible = true; ajusta(); } };
  }
  const ro = new ResizeObserver(ajusta); ro.observe(cv);
  function quadro(t) {
    if (!vivo) return; if (!cego) requestAnimationFrame(quadro); if (pausa || document.hidden || !W) { ult = t; return; }
    const bruto = t - ult, dt = Math.min(0.1, bruto / 1000 || 0); ult = t; if (bruto > 0 && bruto < 1000) { quadros.push(bruto); if (quadros.length > 1200) quadros.shift(); }
    // Slow phone: every 90 frames, if a third took over 22 ms, draw fewer pixels (2 -> 1.6 -> 1.3 -> 1).
    if (adapta && !cego && bruto > 0 && bruto < 250) { vistos++; if (bruto > 22) lentos++; if (vistos >= 90) { if (lentos > 30 && Math.min(tetoDpr, devicePixelRatio || 1) > 1) { tetoDpr = Math.max(1, Math.min(tetoDpr, devicePixelRatio || 1) * 0.8); ajusta(); } vistos = lentos = 0; } } acc += dt; while (acc > 1 / 120) { if (jogoAtual) for (const b of jogoAtual.masc) { b.ovx ??= b.vx; b.ovz ??= b.vz; molas(b, 1 / 120, b.ovx, b.ovz); b.ovx = b.vx; b.ovz = b.vz; } else passo(1 / 120); acc -= 1 / 120; } if (extra) extra(t, dt); if (jogoAtual) for (const b of jogoAtual.masc) posar(b);
    for (const b of bolas.values()) posar(b);
    if (pos) pos.render(scene, cam, { tilt: niv === 'completo' ? 0.6 : 0, rad: 0.45 }); else { r.setRenderTarget(null); r.render(scene, cam); }
  }
  // Compile without freezing the page: nothing is drawn until the shaders are ready.
  for (const w of Object.keys(WHO)) { const c = corpo(w); scene.add(c.g, c.blob); } ajusta(); if (!cego) cv.style.opacity = 0; await r.compileAsync(scene, cam); for (const w of Object.keys(WHO)) scene.remove(prontos[w].g, prontos[w].blob);
  if (!cego) { cv.style.opacity = 1; requestAnimationFrame(quadro); } const v3 = V(0, 0, 0), rc = new THREE.Raycaster(), plano = new THREE.Plane(), dedo = new THREE.Vector2();
  return {
    passo: quadro, turma(n) { n = Math.min(4, Math.max(1, n)); if (n === turma) return; turma = n; raio = PALCO[n].raio; const e = (raio + 0.95) / (RAIO + 0.95); piso.scale.set(e, 1, e); ajusta(); }, get raio() { return raio; }, get dpr() { return Math.min(tetoDpr, devicePixelRatio || 1); },
    palcoDeJogo, THREE, cena: scene, por, tirar, bolas, quadros, ajusta, pular: (id) => { const b = bolas.get(id); if (b) pular(b); },
    acao, // screen -> who is under the finger; where a held mascot goes (upright plane through it); point on the floor
    quem(x, y) { let m = null, md = 1e9; for (const b of bolas.values()) { v3.set(b.x, b.y + 0.9, b.z).project(cam); const px = (v3.x + 1) / 2 * W, py = (1 - v3.y) / 2 * H; v3.set(b.x + 1.05, b.y + 0.9, b.z).project(cam); const r0 = Math.max(34, Math.abs((v3.x + 1) / 2 * W - px)), d = Math.hypot(x - px, (y - py) * 0.8) / r0; if (d < 1 && d < md) { md = d; m = b.id; } } return m; },
    noAr(id, x, y) { const b = bolas.get(id); if (!b || modo !== 'sala') return null; rc.setFromCamera(dedo.set(x / W * 2 - 1, 1 - y / H * 2), cam); plano.set(V(0, 0, 1), -b.z); return rc.ray.intersectPlane(plano, v3) ? [v3.x, Math.max(0, v3.y - 0.9)] : null; },
    noChao(x, y) { rc.setFromCamera(dedo.set(x / W * 2 - 1, 1 - y / H * 2), cam); plano.set(V(0, 1, 0), 0); return rc.ray.intersectPlane(plano, v3) && Math.hypot(v3.x, v3.z) < raio + 2.5 ? [v3.x, v3.z] : null; },
    ids: () => [...bolas.keys()], modo(m, faixa = [0, 1]) { modo = m; area = faixa; for (const b of bolas.values()) { b.alvo = null; b.dx = b.dz = 0; b.preso = null; b.irAte = b.gira = 0; b.bracoE = b.bracoD = 0; } ajusta(); }, dono(id) { meu = id; }, pausar(p) { pausa = p; }, cadaQuadro(f) { extra = f; },
    nivel(n) { niv = n; ajusta(); }, get nivelAtual() { return niv; }, tela(b, alto = 2.35) { v3.set(b.x, b.y + alto * b.s, b.z).project(cam); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H]; },
    remoto(id, m, atraso) { const b = bolas.get(id); if (!b) return; const [x, z, vx, vz, j] = m, q = Math.min(0.35, Math.max(0, atraso)); b.alvo = { x: x + vx * q, z: z + vz * q, vx, vz }; if (b.pj != null && j > b.pj) pular(b); b.pj = j; },
    gpu() { try { const g = r.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return String(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)).slice(0, 80); } catch { return '?'; } },
    fechar() { vivo = false; ro.disconnect(); r.dispose(); },
  };
}
