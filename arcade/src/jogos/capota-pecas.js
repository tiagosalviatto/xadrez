// capota-pecas.js: shapes and materials of Capotagem: track, car, wheels, bubble, background. No rules, no animation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soft, tube, netMesh, V, PAL } from '../kit.js';
import { vinil } from './piao-pecas.js';
import { FORMA, RODA, EIXO, CUBO } from './capota-regra.js';

const hex = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; };
export const CREME = 0xfffaf2; const BRANCO = hex(CREME);
/** Gives a geometry one flat colour (vertex colours), so many parts become one draw. */
export const pinta = (g, c) => {
  const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g;
};
const junta = (L) => { const g = mergeGeometries(L); for (const o of L) o.dispose(); return g; };
const colorido = (o) => { const m = soft(0xffffff, o); m.vertexColors = true; return m; };

// ---------------------------------------------------------------- track
/** Points of the skin from left to right: x, y, normal, arc length. `alto`: how far up the walls go. */
export function contorno(q, passo = 0.16, alto = 18) {
  let x = 0, y = 0, a = 0, s = 0; const D = [{ x, y, nx: 0, ny: 1, s }];
  const poe = () => D.push({ x, y, nx: -Math.sin(a), ny: Math.cos(a), s });
  for (const [R, graus] of FORMA[q]) {
    const total = Math.abs(R) * graus * Math.PI / 180, n = Math.ceil(total / passo), cx = x - Math.sin(a) * R, cy = y + Math.cos(a) * R, a0 = a;
    for (let i = 1; i <= n; i++) { a = a0 + total * i / n / R; x = cx + Math.sin(a) * R; y = cy - Math.cos(a) * R; s += total / n; poe(); }
  }
  const n = Math.ceil(alto / 0.5); for (let i = 0; i < n; i++) { x += Math.cos(a) * alto / n; y += Math.sin(a) * alto / n; s += alto / n; poe(); }
  return [...D.slice(1).reverse().map(p => ({ x: -p.x, y: p.y, nx: -p.nx, ny: p.ny, s: -p.s })), ...D];
}
export const FUNDURA = 1.95; // half the depth of the lane
/** Lane, lip and front of the track in one skin. uni.uS: shadow under each car (x, height of the skin, size, strength). */
export function pista(q) {
  const L = contorno(q), uni = { uS: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 0)) } }, F = FUNDURA;
  // section, from the back to the front: depth into the ground, z, part (0 back roll, 1 lane, 2 lip, 3 roll under it)
  const S = []; const arco = (d, z, r, a0, a1, n, p, e = 1) => { for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; S.push([d - Math.sin(a) * r * e, z + Math.cos(a) * r, p]); } };
  arco(0.0, -F - 0.32, 0.34, 200, 0, 12, 0); S.push([0, -F + 0.04, 1]); for (let i = 1; i <= 6; i++) S.push([0, -F + (2 * F - 0.1) * i / 6, 1]);
  arco(0.4, F - 0.1, 0.4, 90, -20, 9, 2); arco(1.16, F - 0.12, 0.46, 62, -75, 10, 3, 1.05);
  const m = S.length, P = new Float32Array(L.length * m * 3), A = new Float32Array(L.length * m * 3), I = [];
  L.forEach((p, i) => S.forEach(([d, z, parte], j) => { const k = (i * m + j) * 3; P.set([p.x - p.nx * d, p.y - p.ny * d, z], k); A.set([p.s, d, parte], k); }));
  for (let i = 0; i < L.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aT', new THREE.BufferAttribute(A, 3)); g.setIndex(I); g.computeVertexNormals();
  const mat = vinil(0xe9ddff, { uni, sss: 0.26, rim: 0.12, vertDecl: 'attribute vec3 aT; varying vec3 vT; varying vec3 vL;', vert: 'vT=aT; vL=position;', decl: 'varying vec3 vT; varying vec3 vL; uniform vec4 uS[4];', corpo: `
    float s=vT.x, z=vL.z; vec3 c=diffuseColor.rgb;
    c=mix(c,${hex(0xd2bcff)},aa(sin(s*2.4)-.15)*.75);
    c=mix(c,${BRANCO},aa(.075-abs(abs(z)-1.5)));
    c=mix(c,${BRANCO},aa(.09-abs(z))*aa(sin(s*4.2)));
    if(vT.z<.5) c=mix(${hex(PAL.sun)},${BRANCO},aa(sin(s*3.2)));
    if(vT.z>1.5) c=mix(${hex(PAL.sun)},${BRANCO},aa(sin(s*3.2)));
    if(vT.z>2.5) c=mix(${hex(PAL.violet)},${hex(0x7a4af0)},aa(sin(s*3.2)));
    if(vT.z<1.8) for(int i=0;i<4;i++){ vec2 d=vec2(vL.x-uS[i].x,(z)*.8)/uS[i].z; c=mix(c,c*${hex(0x5a35b8)},uS[i].w*smoothstep(1.,.3,length(d))*step(abs(vL.y-uS[i].y),1.6)); }
    diffuseColor.rgb=c;` });
  const o = new THREE.Mesh(g, mat); o.receiveShadow = true; o.frustumCulled = false; return { m: o, uni };
}
/** The fat upright rolls the track stands on, like the wall of a bouncy castle, from the lip down into the clouds. */
export function saia(q, larg = 15, baixo = -20) {
  const L = contorno(q, 0.16, 26), topo = (x) => { let y = -99; for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i]; if ((a.x <= x && b.x >= x) || (a.x >= x && b.x <= x)) y = Math.max(y, a.y + (b.y - a.y) * ((x - a.x) / ((b.x - a.x) || 1e-6))); } return y; };
  const T = 1.5, n = Math.round(larg * 2 / T) * 12, P = [], U = [], I = [];
  for (let i = 0; i <= n; i++) {
    const x = -larg + larg * 2 * i / n, u = ((x / T + 0.5) % 1 + 1) % 1 * 2 - 1, z = FUNDURA - 0.95 + 0.5 * Math.sqrt(Math.max(0, 1 - u * u * 0.96)), y = topo(x) - 1.05;
    for (const f of [0, 0.25, 0.5, 1]) { P.push(x, y + (baixo - y) * f, z); U.push(Math.floor(x / T + 0.5), y - (y + (baixo - y) * f), u); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j, b = a + 4; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(U, 3)); g.setIndex(I); g.computeVertexNormals();
  const o = new THREE.Mesh(g, vinil(0x8f63f7, { sss: 0.3, rim: 0.12, vertDecl: 'attribute vec3 aT; varying vec3 vT;', vert: 'vT=aT;', decl: 'varying vec3 vT;', corpo: `
    vec3 c=mix(${hex(0x9a70fa)},${hex(0x7f50f2)},mod(vT.x+40.,2.)); c*=1.-.3*smoothstep(.7,1.,abs(vT.z)); c=mix(c,${hex(0xc3a6ff)},smoothstep(2.,14.,vT.y)*.7); c*=.62+.38*smoothstep(.1,1.5,vT.y); diffuseColor.rgb=c;` }));
  o.receiveShadow = true; o.frustumCulled = false; return o;
}

// ---------------------------------------------------------------- car: a fat inflatable buggy. Its nose is at +x
export const ALTURA_GENTE = 0.0, TAM = 1.1; // where the driver sits, its size: the drawn head fills the circle of the rule
let casco = null; // the shell is the same for the four of them
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const caixa = (x, y, z, cx, cy, hx, hy, hz, r) => { const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(0, Math.max(a, b, c)) - r; };
/** Tub, bonnet, tail and four fenders that hug the wheels, with the wheel wells cut out: one smooth skin. */
function formaCasco() {
  if (casco) return casco;
  const f = (x, y, z) => {
    let d = smin(caixa(x, y, z, 0, 0.0, 1.22, 0.34, 0.6, 0.3), caixa(x, y, z, 0, -0.3, 0.62, 0.3, 0.72, 0.26), 0.2); d = smin(d, caixa(x, y, z, 0.82, 0.2, 0.44, 0.2, 0.4, 0.19), 0.25); d = smin(d, caixa(x, y, z, -0.86, 0.24, 0.36, 0.22, 0.44, 0.2), 0.25);
    const l = Math.hypot(Math.abs(x) - EIXO, y - CUBO - 0.06), w = Math.abs(Math.abs(z) - 0.74); // fender: a slice of a drum around the axle
    d = smin(d, smax(smax(l - 0.82, w - 0.25, 0.22), -0.36 - y, 0.12), 0.14); return smax(d, -smax(l - 0.65, 0.4 - Math.abs(z), 0.1), 0.09);
  };
  casco = netMesh(f, [-1.85, -0.72, -1.1], [1.85, 0.6, 1.1], 0.086); return casco;
}
/** A plain star with few triangles: hubs and sparks. */
export function estrelinha(r, e) { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832 + 1.5708, d = i & 1 ? r * 0.56 : r; i ? s.lineTo(Math.cos(a) * d, Math.sin(a) * d) : s.moveTo(Math.cos(a) * d, Math.sin(a) * d); } s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: e * 0.4, bevelThickness: e * 0.4, bevelSize: e * 0.35, bevelSegments: 2, curveSegments: 1 }).translate(0, 0, -e * 0.2); g.deleteAttribute('uv'); return g; }
/** Everything on the car that is not the shell: collar, bumpers, lamps, exhausts. */
function acessorios() {
  const L = [], roll = (x, y, r, w, c) => L.push(pinta(new THREE.CapsuleGeometry(r, w, 6, 14).rotateX(Math.PI / 2).translate(x, y, 0), c));
  L.push(pinta(new THREE.TorusGeometry(0.62, 0.17, 10, 30).rotateX(Math.PI / 2).scale(1.05, 1, 0.98).translate(0, 0.38, 0), CREME));
  roll(1.4, -0.06, 0.16, 0.8, CREME); roll(-1.4, -0.04, 0.16, 0.8, CREME);
  for (const z of [-0.36, 0.36]) { L.push(pinta(new THREE.SphereGeometry(0.19, 14, 10).scale(0.7, 1, 1).translate(1.24, 0.26, z), 0xfff3a8)); L.push(pinta(new THREE.CapsuleGeometry(0.09, 0.2, 6, 12).rotateZ(-0.5).translate(-1.24, 0.44, z * 0.8), PAL.sun)); }
  return junta(L);
}
/** Wheel around z: fat tyre with knobs, white rim, star hub. */
function roda() {
  const L = 0.27, pts = [[0.02, L * 0.8], [0.2, L * 0.86], [0.3, L * 1.02], [0.42, L * 1.06], [0.52, L * 0.8], [RODA, L * 0.3], [RODA, -L * 0.3], [0.52, -L * 0.8], [0.42, -L * 1.06], [0.3, -L * 1.02], [0.02, -L * 0.8]];
  const g = new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(15).map(p => new THREE.Vector2(Math.max(0.005, p.x), p.y)), 40).rotateX(Math.PI / 2), p = g.attributes.position, cor = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), a = Math.atan2(y, x); if (r > 0.44) { const k = 1 + 0.028 * Math.cos(a * 8) * Math.min(1, (r - 0.44) / 0.08); p.setX(i, x * k); p.setY(i, y * k); } c.set(r < 0.29 ? CREME : 0x4a2c96).toArray(cor, i * 3); }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(cor, 3)); g.deleteAttribute('uv'); return junta([g, pinta(estrelinha(0.2, 0.14).translate(0, 0, L * 0.98), PAL.sun)].map(o => (o.index ? o.toNonIndexed() : o)));
}
/** The four cars as three instanced draws: shells, trims and wheels (four per car). */
export function frota(cores) {
  const q = cores.length, casca = new THREE.InstancedMesh(formaCasco(), vinil(0xffffff, { sss: 0.34, rim: 0.3, corpo: `vec3 c=diffuseColor.rgb; float t=vO.y; c=mix(c,${BRANCO},(aa(.2-abs(vO.z))*aa(t-.02))); c=mix(c,c*.72,aa(-.2-t)); diffuseColor.rgb=c;` }), q);
  const extra = new THREE.InstancedMesh(acessorios(), colorido({ sss: 0.34 }), q), rodas = new THREE.InstancedMesh(roda(), colorido({ sss: 0.3, rim: 0.2 }), q * 4), k = new THREE.Color();
  cores.forEach((c, i) => casca.setColorAt(i, k.set(c))); for (const m of [casca, extra, rodas]) { m.castShadow = m === casca; m.receiveShadow = true; m.frustumCulled = false; } return { casca, extra, rodas };
}
export const soltaCasco = () => { casco = null; };
/** Bits that fly at a burst: a curled scrap of vinyl. */
export function retalho() { const g = new THREE.SphereGeometry(1, 10, 6, 0, 2.4, 0.5, 1.2); g.deleteAttribute('uv'); return g; }

/** Soap bubble around whoever has just come back. One draw for all; strength in the instance colour. */
export function bolhas(q) {
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec3 n,v,p; varying float o; void main(){ o=instanceColor.r; p=position; vec4 w=modelViewMatrix*instanceMatrix*vec4(position,1.); n=normalize(mat3(modelViewMatrix)*mat3(instanceMatrix)*normal); v=normalize(-w.xyz); gl_Position=projectionMatrix*w; }',
    fragmentShader: `varying vec3 n,v,p; varying float o; uniform float t; void main(){ float f=1.-abs(dot(normalize(n),normalize(v))); vec3 c=mix(vec3(.75,.93,1.),vec3(1.,.72,.92),.5+.5*sin(p.y*5.+p.x*3.+t*3.)); float b=smoothstep(.965,.985,dot(normalize(n),normalize(vec3(-.6,.7,.36)))); float a=(.1+.8*pow(f,2.4)+b)*o; if(a<.01) discard; gl_FragColor=vec4(mix(c,vec3(1.),max(b,pow(f,5.))),a);\n#include <colorspace_fragment>\n}` }), q);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(q * 3).fill(1), 3); m.frustumCulled = false; m.renderOrder = 4; return m;
}
/** Arrow over my head: the only sign of which car is mine, besides the colour of the pads. */
export function seta(c) {
  const f = (e, h, z) => { const s = new THREE.Shape(); s.moveTo(-0.42 - e, 0.3 + e); s.lineTo(0.42 + e, 0.3 + e); s.lineTo(0, -0.34 - e * 1.5); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: h, bevelThickness: 0.07, bevelSize: 0.09, bevelSegments: 4, curveSegments: 3 }).translate(0, 0, z); };
  const o = new THREE.Mesh(junta([pinta(f(0.1, 0.05, -0.1), CREME), pinta(f(0, 0.08, 0.02), c)]), colorido({ sss: 0.6, rim: 0.3 })); o.frustumCulled = false; return o;
}

// ---------------------------------------------------------------- background: nothing here is ever touched
/** Inflatable gate with segments, behind the track. */
export function portal(R, r, c1, c2) {
  const n = 15, L = []; for (let i = 0; i < n; i++) { const a = Math.PI * i / n - 0.02, b = Math.PI * (i + 1) / n + 0.02, P = []; for (let j = 0; j <= 4; j++) { const t = a + (b - a) * j / 4; P.push(V(-Math.cos(t) * R, Math.sin(t) * R * 1.5, 0)); } L.push(pinta(tube(new THREE.CatmullRomCurve3(P), (t) => r * (0.8 + 0.2 * Math.pow(Math.sin(Math.PI * t), 0.4)), 10, 18), i % 2 ? c1 : c2)); }
  for (const s of [-1, 1]) L.push(pinta(tube(new THREE.LineCurve3(V(s * R, -9, 0), V(s * R + 0.0001, 0.1, 0)), (t) => r * (0.94 + 0.06 * Math.cos(t * 44)), 44, 18), s < 0 ? c1 : c2));
  const o = new THREE.Mesh(junta(L), colorido({ sss: 0.45, rim: 0.2 })); o.frustumCulled = false; return o;
}
/** Hot-air balloon with stripes and a basket. */
export function balao(c1, c2) {
  const L = [], n = 12; for (let i = 0; i < n; i++) { const a0 = i / n * 6.2832, g = new THREE.SphereGeometry(1, 6, 18, a0, 6.2832 / n), p = g.attributes.position; for (let j = 0; j < p.count; j++) { let x = p.getX(j), y = p.getY(j), z = p.getZ(j); const a = Math.atan2(z, -x), u = ((a - a0) % 6.2832 + 6.2832) % 6.2832 / (6.2832 / n), k = (1 + 0.07 * Math.sin(Math.PI * Math.min(1, u))) * (y < 0 ? 1 - 0.42 * y * y : 1); p.setXYZ(j, x * k, y * 1.12, z * k); } g.computeVertexNormals(); L.push(pinta(g, i % 2 ? c1 : c2)); }
  L.push(pinta(new THREE.TorusGeometry(0.36, 0.09, 10, 24).rotateX(Math.PI / 2).translate(0, -1.14, 0), PAL.sun), pinta(new THREE.CapsuleGeometry(0.24, 0.12, 6, 14).translate(0, -1.62, 0), 0xf0a25e)); for (const s of [-1, 1]) L.push(pinta(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6).translate(s * 0.2, -1.35, 0), CREME));
  const o = new THREE.Mesh(junta(L), colorido({ sss: 0.5, rim: 0.25 })); return o;
}
/** Bunting between two points: a rope that sags and fat little flags. */
export function bandeirolas(a, b, n, cai) {
  const C = new THREE.QuadraticBezierCurve3(a, a.clone().add(b).multiplyScalar(0.5).add(V(0, -cai, 0)), b), cor = [PAL.pink, PAL.sun, PAL.sky, PAL.mint, CREME], L = [pinta(tube(C, () => 0.05, 40, 8), CREME)];
  for (let i = 0; i < n; i++) { const p = C.getPoint((i + 0.5) / n), s = new THREE.Shape(); s.moveTo(-0.34, 0); s.lineTo(0.34, 0); s.lineTo(0, -0.72); s.closePath(); L.push(pinta(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3, curveSegments: 2 }).toNonIndexed().translate(p.x, p.y - 0.08, p.z), cor[i % 5])); }
  const o = new THREE.Mesh(junta(L.map(g => (g.index ? g.toNonIndexed() : g))), colorido({ sss: 0.5 })); return o;
}
/** Round hills on the horizon. */
export function morros(q) {
  const L = [], poe = (x, y, r, a, c) => L.push(pinta(new THREE.SphereGeometry(r, 30, 16).scale(1, a, 0.6).translate(x, y, -Math.abs(x) * 0.2), c)); poe(-8.5, -9, 7.5, 1.15, 0x9ee9c9); poe(8.8, -9.5, 8, 1.05, 0x8fe3c0); poe(0.5, -11.5, 8.4, 1.1, 0xb4f0d6);
  const o = new THREE.Mesh(junta(L), colorido({ sss: 0.5, rim: 0.25, roughness: 0.8, clearcoat: 0 })); return o;
}
