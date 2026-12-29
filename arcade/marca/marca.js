// marca.js: logo, icon and share image. ?s=logo|icone|fundo|capa &w= &h=   (gerar.mjs drives it)
import * as THREE from 'three';
import { V, PAL, WHO, rng, soft, gloss, puff, tube, mesh, mascot, ell, cap, blend, netMesh, grad, sky, cloud, studio, Post } from '../../docs/arcade/render/kit.js';
import { wordmark } from './letras.js';
const q = new URLSearchParams(location.search), name = q.get('s') || 'logo', W = +(q.get('w') || 1600), H = +(q.get('h') || 480), cv = document.getElementById('c'), R = rng(7);
const renderer = new THREE.WebGLRenderer({ canvas: cv, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true }); renderer.setSize(W, H, false); renderer.setClearColor(0, 0); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, W / H, 0.5, 400); let light = {}, post = {};
const add = (...a) => { scene.add(...a); return a[0]; };
// Post with alpha: MSAA resolve leaves colour premultiplied by coverage, so divide, tone map, and write straight alpha.
class PostA extends Post { constructor(...a) { super(...a); const m = this.fin; m.fragmentShader = m.fragmentShader.replace('void main(){ float R=', 'void main(){ float A=clamp(texture2D(t,vUv).a,0.,1.); float R=').replace('c/=max(w,1.);', 'c/=max(w,1.); c/=max(A,.004);').replace('gl_FragColor=vec4(tm(c),1.);', 'gl_FragColor=vec4(tm(c),A);'); } }

const CORES = { p: [PAL.pink, 0xe0187f], y: [0xffdf1a, 0xff9d0a], b: [0x35b2ff, 0x1c6cf0], g: [0x27e0a6, 0x04b092] };
async function logo() {
  const C = (k, o) => ({ c: CORES[k][0], c2: CORES[k][1], pat: 'smoothstep(.12,-.62,vO.y)*.62', ...o });
  const g = await wordmark([
    { t: 'I', ...C('p'), r: 0.09, dy: -0.03 }, { t: 'N', ...C('y'), r: -0.05, dy: 0.06, k: -0.10 }, { t: 'F', ...C('b'), r: 0.06, dy: -0.04, k: -0.10 }, { t: 'L', vc: 0x7df0cc, valve: [[-0.13, -0.27, 0.95]], ...C('g'), r: -0.06, dy: 0.05, k: -0.12 },
    { t: 'A', ...C('p'), r: 0.05, dy: -0.02, k: -0.19 }, { t: 'D', ...C('y'), r: -0.06, dy: 0.06, k: -0.12 }, { t: 'O', ...C('b'), r: 0.1, dy: -0.03, k: -0.12, s: 1.05 }, { t: 'S', ...C('g'), r: -0.09, dy: 0.05, k: -0.12 }], { mat: { clearcoat: 0.8, clearcoatRoughness: 0.11, sss: 0.34 } });
  return g;
}
// Icon: bolota pressed into the frame. |x|,|y| <= 1 is the 1024 canvas, <= .667 is what Android shows, .61 the safe circle.
function bolota() {
  const G = new THREE.Group(), my = -0.135, mr = 0.205, mouth = (x, y) => Math.max(Math.hypot(x, (y - my) * 0.92) - mr, y - my - 0.7 * x * x);
  const skin = blend([[ell(0, -0.16, 0, 0.60, 0.56, 0.52), 0], [ell(0, -0.95, -0.05, 1.12, 0.62, 0.62), 0.42], [ell(-0.37, -0.22, 0.24, 0.21, 0.18, 0.19), 0.26], [ell(0.37, -0.22, 0.24, 0.21, 0.18, 0.19), 0.26], [ell(-0.36, 0.345, 0, 0.155, 0.155, 0.12), 0.09], [ell(0.36, 0.345, 0, 0.155, 0.155, 0.12), 0.09]]);
  const f = (x, y, z) => { const d = skin(x, y, z); if (z < -0.05) return d; const c = Math.max(mouth(x, y) * 0.9 + 0.45 * Math.max(0, -d), 0.02 - z), k = 0.04, h = Math.max(k - Math.abs(d + c), 0) / k; return Math.max(d, -c) + h * h * k / 4; };
  G.add(mesh(netMesh(f, [-1.4, -1.45, -0.6], [1.4, 0.62, 0.8], 0.0115), soft(0xff3f92, { c2: 0x6a0c3a, pat: `aa(-(max(length(vec2(vO.x,(vO.y-(${my}))*.92))-${mr},vO.y-(${my})-.7*vO.x*vO.x)+.022))*step(-.05,vO.z)`, sheen: 0, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.24, sss: 0.30, rim: 0.10 })));
  const at = (x, y) => { let z = 1; for (let i = 0; i < 80; i++) z -= skin(x, y, z) * 0.7; return [V(x, y, z), grad(skin, x, y, z)]; }, Sg = new THREE.SphereGeometry(1, 64, 48);
  const stick = (m, x, y, out, a, b, c, rz = 0) => { const [p, n] = at(x, y), o = mesh(Sg, m); o.position.copy(p).addScaledVector(n, out); o.lookAt(o.position.clone().add(n)); o.rotateZ(rz); o.scale.set(a, b, c); o.castShadow = false; G.add(o); };
  const ink = gloss(PAL.ink, { envMapIntensity: 0.3, specularIntensity: 0.4, clearcoat: 0.3 }), wh = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const s of [-1, 1]) { stick(ink, s * 0.21, 0.055, 0, 0.100, 0.143, 0.045); stick(wh, s * 0.21 + 0.030, 0.114, 0.036, 0.034, 0.041, 0.014); stick(wh, s * 0.21 - 0.030, 0.0, 0.038, 0.016, 0.019, 0.009); stick(soft(0xff1f5e, { sss: 0.35, clearcoat: 0.2 }), s * 0.40, -0.095, -0.012, 0.085, 0.055, 0.024); }
  const t = mesh(netMesh(blend([[ell(-0.045, my - 0.17, 0.40, 0.085, 0.075, 0.09), 0], [ell(0.045, my - 0.17, 0.40, 0.085, 0.075, 0.09), 0.05]]), [-0.2, my - 0.3, 0.25], [0.2, my, 0.55], 0.01), soft(0xff7fa6, { sss: 0.4 })); G.add(t); const throat = mesh(new THREE.PlaneGeometry(0.5, 0.4), new THREE.MeshBasicMaterial({ color: 0x3d0626 }), 0, my - 0.05, 0.425); throat.castShadow = false; G.add(throat); G.scale.setScalar(1.1); G.position.y = -0.085; return G;
}
// Background: an inflatable sun mattress, ribs radiating from behind the head.
function colchao(c = 0xfff04e, c2 = 0xffce1f) {
  const N = 16, P = [], I = [], a = 480, b = 60; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const t = i / a * Math.PI * 2, r = j / b * 2.2, k = Math.pow(Math.abs(Math.cos(t * N / 2)), 0.55); P.push(Math.sin(t) * r, Math.cos(t) * r, k * r * 0.10); } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const p = j * (a + 1) + i, s = p + a + 1; I.push(p, p + 1, s, s, p + 1, s + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const m = mesh(g, soft(c, { c2, pat: 'smoothstep(.2,1.5,length(vO.xy))', roughness: 0.55, clearcoat: 0.1, sss: 0.8, rim: 0 }), 0, -0.1, -1.0); m.material.side = THREE.DoubleSide; return m;
}
const S = {
  icone() { const v = q.get('v') || 'ambos', z = +(q.get('z') || 1); if (v !== 'fundo') add(bolota()); if (v !== 'frente') add(colchao(...(q.get('cor') ? q.get('cor').split(',').map(Number) : []))); cam.fov = 2 * Math.atan(z / 6) * 180 / Math.PI; cam.position.set(0, 0.25, 6); cam.lookAt(0, 0.0, 0); cam.updateProjectionMatrix(); light = { size: 2.6, keyPos: [-6, 13, 8], env: 0.42 }; post = { tilt: 0, rad: 0.16, bloom: 0.12, ao: 0.75 }; },
  async capa() {
    sky(scene, 0x4fc0ff, 0xffd3ec); const g = add(await logo()); g.scale.setScalar(1.07); g.position.set(0, 1.13, -0.35); g.rotation.x = -0.03;
    const st = (r, h, y, c, o) => { const m = add(mesh(tube(new THREE.LineCurve3(V(0, y, 0), V(0, y + h, 0.0001)), (t) => r * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 5), 0.2), 60, 120), soft(c, o))); m.position.z = -0.4; };
    st(4.3, 0.7, -2.50, 0xffffff, { c2: PAL.pink, pat: 'aa(sin(atan(vO.x,vO.z)*20.))' }); st(3.8, 0.16, -1.87, 0xffd3e6);
    const put = (w, o, x, y, z, ry, rz, s = 0.95) => { const m = add(mascot(w, o)); m.position.set(x, y, z); m.rotation.set(0, ry, rz); m.scale.multiplyScalar(s); };
    put('onda', { arms: [[-0.82, 1.10, 0.1], [0.84, 0.55, 0.2]], mood: 'ri' }, -2.66, -1.74, 0.35, 0.28, 0.10, 0.9);
    put('bolota', { arms: [[-0.66, 1.36, 0.16], [0.66, 1.36, 0.16]], legs: [[-0.34, 0.16, 0.12], [0.36, 0.2, -0.02]], mood: 'feliz', sq: 1.03 }, -0.92, -1.44, 0.75, 0.10, 0.07);
    put('faisca', { arms: [[-0.80, 0.55, 0.2], [0.80, 1.16, 0.1]] }, 0.92, -1.73, 0.75, -0.10, -0.05);
    put('broto', { arms: [[-0.80, 0.60, 0.25], [0.80, 1.0, 0.2]], sq: 0.94, mood: 'ri' }, 2.72, -1.74, 0.35, -0.28, -0.08, 0.92);
    const cf = puff(0.10, 0.025, 0.07, 0.012, 3), cs = [PAL.pink, PAL.sun, PAL.sky, PAL.mint, PAL.violet, 0xffffff]; for (let i = 0; i < 110; i++) { const m = mesh(cf, soft(cs[i % 6]), (R() - 0.5) * 9, -1.6 + R() * 4.2, -2.6 + R() * 1.7); m.rotation.set(R() * 6, R() * 6, R() * 6); m.castShadow = false; add(m); }
    for (const [x, y, z, w] of [[-5.2, -2.3, -5, 6], [5.4, -2.0, -6, 7]]) { const c = cloud(R, w); c.position.set(x, y, z); add(c); }
    cam.fov = 18; const d = 2.02 / Math.tan(9 * Math.PI / 180); cam.position.set(0, 0.9, d); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); light = { size: 6, keyPos: [-6, 13, 11] }; post = { tilt: 0, rad: 0.3, bloom: 0.2 };
  },
  async logo() { const g = add(await logo()); cam.fov = 14; const d = (g.userData.total + 0.42) / 2 / Math.tan(7 * Math.PI / 180) / (W / H); cam.position.set(0, d * 0.10, d); cam.lookAt(0, -0.02, 0); cam.updateProjectionMatrix(); light = { size: 4, keyPos: [-5, 11, 12] }; post = { tilt: 0, rad: 0.12, bloom: 0.12, ao: 0.9 }; },
};
await S[name](); studio(renderer, scene, light); const p = new PostA(renderer, W, H); cam.updateMatrixWorld(); p.render(scene, cam, post);
window.saida = cv.toDataURL('image/png'); if (!document.title.startsWith('erro')) document.title = 'ok ' + name;
