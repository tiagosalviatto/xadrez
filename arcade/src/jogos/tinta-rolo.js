// tinta-rolo.js: what the mascot pushes (a paint roller with a push bar), the paint balloon and the drops.
import { V, PAL, soft, tube, mesh } from '../kit.js';
export const FRENTE = 1.18, RAIO = 0.34; // roller ahead of the mascot, roller radius

export function criarRolo(THREE, cor) {
  const g = new THREE.Group(), cabo = new THREE.Group(), claro = new THREE.Color(cor).lerp(new THREE.Color(0xffffff), 0.42), brilho = soft(cor, { c2: claro, pat: '.75*aa(sin(atan(vO.y,vO.z)*3.+vO.x*4.6)-.35)', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.03 }), branco = soft(0xffffff), roxo = soft(PAL.violet);
  const pontas = (r, L) => (t) => r * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 9 * L), 0.28);
  const rolo = mesh(tube(new THREE.LineCurve3(V(-0.72, 0, 0), V(0.72, 0, 0.0001)), pontas(RAIO, 1), 44, 36), brilho); rolo.position.y = RAIO; g.add(rolo);
  // One bent bar from hand to hand around the roller; pivots on the axle so it follows the bounce of the hands.
  cabo.position.y = RAIO; const p = [[-0.93, 0.36, -1.30], [-0.92, 0.35, -0.95], [-0.90, 0.22, -0.45], [-0.88, 0.02, -0.04], [-0.80, 0, 0]].map(a => V(...a)), curva = (s) => new THREE.CatmullRomCurve3(p.map(q => V(q.x * s, q.y, q.z)), false, 'centripetal');
  for (const s of [1, -1]) { cabo.add(mesh(tube(curva(s), pontas(0.062, 3), 40, 14), branco)); cabo.add(mesh(tube(new THREE.CatmullRomCurve3([V(-0.93 * s, 0.365, -1.40), V(-0.925 * s, 0.355, -1.1), V(-0.915 * s, 0.32, -0.8)]), pontas(0.098, 1), 24, 18), roxo)); const c = mesh(tube(new THREE.LineCurve3(V(-0.96 * s, 0, 0), V(-0.76 * s, 0, 0.0001)), pontas(0.13, 0.5), 14, 20), roxo); cabo.add(c); }
  cabo.add(mesh(tube(new THREE.CatmullRomCurve3([V(-0.9, 0.2, -0.42), V(-0.5, 0.27, -0.46), V(0, 0.29, -0.47), V(0.5, 0.27, -0.46), V(0.9, 0.2, -0.42)]), () => 0.05, 30, 12), branco)); g.add(cabo);
  return { g, rolo, cabo };
}

export function criarBalao(THREE, cores) {
  const pts = []; for (let i = 0; i <= 36; i++) { const a = i / 36 * Math.PI, y = -Math.cos(a), r = Math.sin(a) * (1 - 0.26 * Math.max(0, y) ** 1.5); pts.push(new THREE.Vector2(Math.max(0.0001, r * 0.56), y * 0.62 + 0.62)); } // plump bottom, narrower neck
  const corpo = new THREE.LatheGeometry(pts, 40), no = tube(new THREE.CatmullRomCurve3([V(0, 1.2, 0), V(0, 1.27, 0), V(0, 1.36, 0.0001)]), (t) => 0.055 + 0.075 * Math.max(0, t - 0.35) * 1.5, 12, 18);
  const c = cores.map(x => new THREE.Color(x)), v3 = (k) => `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`, mat = soft(0xffffff, { fin: 'goma', roughness: 0.1, pat: `(diffuseColor.r>.985&&diffuseColor.g>.985&&diffuseColor.b>.985)?0.:0.` });
  // candy swirl with the colours of who is playing; one colour once somebody owns it
  const u = { uDono: { value: 0 }, uCor: { value: new THREE.Color(1, 1, 1) } }, antes = mat.onBeforeCompile; mat.onBeforeCompile = (s) => { antes(s); Object.assign(s.uniforms, u); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDono; uniform vec3 uCor;').replace('#include <roughnessmap_fragment>', `
    { float f = (atan(vO.x,vO.z)/6.28318+.5)*${(c.length * 2).toFixed(1)}+vO.y*2.1, n = floor(f), q = fract(f), w = fwidth(vO.y*2.1)*1.5+.01; int i = int(mod(n,${(c.length * 2).toFixed(1)})); vec3 k = vec3(1.); ${c.map((x, i) => `if(i==${i * 2}) k=${v3(x)};`).join(' ')}
      k = mix(k, vec3(1.), i%2==0 ? smoothstep(1.-w,1.,q)+smoothstep(w,0.,q) : 0.); diffuseColor.rgb = mix(k, uCor, uDono); }
    #include <roughnessmap_fragment>`); }; mat.customProgramCacheKey = () => 'balao' + c.map(x => x.getHexString()).join();
  const g = new THREE.Group(), m = mesh(corpo, mat), n = mesh(no, mat); g.add(m, n); g.visible = false; g.userData = u; return g;
}

// Drops: one instanced mesh, fixed pool. They fly, flatten on the floor and are absorbed.
export function criarGotas(THREE, max = 150) {
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), soft(0xffffff, { fin: 'goma' }), max), L = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = V(0, 0, 0), S = V(0, 0, 0), nulo = new THREE.Matrix4().makeScale(0, 0, 0), eixo = V(0, 1, 0), dir = V(0, 0, 0), c = new THREE.Color(); let prox = 0;
  m.castShadow = true; m.frustumCulled = false; for (let i = 0; i < max; i++) { L.push(null); m.setMatrixAt(i, nulo); m.setColorAt(i, c); }
  return {
    malha: m,
    solta(x, y, z, cor, f = 1, r = 0.07, vx = 0, vz = 0) { const a = Math.random() * 6.283, h = f * (0.5 + Math.random()); L[prox] = { x, y, z, vx: Math.cos(a) * h + vx, vy: f * (1.6 + Math.random() * 1.6), vz: Math.sin(a) * h + vz, r: r * (0.6 + Math.random() * 0.8), t: 0 }; m.setColorAt(prox, c.set(cor)); m.instanceColor.needsUpdate = true; prox = (prox + 1) % max; },
    passo(dt) {
      let mexeu = false; for (let i = 0; i < max; i++) { const o = L[i]; if (!o) continue; mexeu = true;
        if (o.t > 0) { o.t += dt; const k = o.t / 0.32; if (k >= 1) { L[i] = null; m.setMatrixAt(i, nulo); continue; } P.set(o.x, 0.02, o.z); S.set(o.r * (1 + 1.1 * Math.sqrt(k)), o.r * 0.55 * (1 - k), o.r * (1 + 1.1 * Math.sqrt(k))); Q.identity(); }
        else { o.vy -= 15 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; if (o.y < o.r * 0.5) { o.t = 1e-4; continue; } const v = Math.hypot(o.vx, o.vy, o.vz), e = Math.min(1.7, 1 + v * 0.09); dir.set(o.vx / v, o.vy / v, o.vz / v); Q.setFromUnitVectors(eixo, dir); P.set(o.x, o.y, o.z); S.set(o.r / Math.sqrt(e), o.r * e, o.r / Math.sqrt(e)); }
        m.setMatrixAt(i, M.compose(P, Q, S)); } if (mexeu) m.instanceMatrix.needsUpdate = true;
    },
  };
}
