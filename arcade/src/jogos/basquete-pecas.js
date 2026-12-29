// basquete-pecas.js: shapes and materials of the basketball game: court, mast, board, hoop, net, balls, flames, evening sky. No rules, no movement.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soft, puff, tube, mesh, V, PAL } from '../kit.js';
import { vinil } from './piao-pecas.js';
import { BOLA, ARO, TUBO, TAB, ARO_Y, ARO_Z } from './basquete-regra.js';

const hex = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; }, CREME = 0xfffaf2, BRANCO = hex(CREME);
export const REDE_Y = 1.5, FILAS = 6; // length of the net and rows of springs
const pinta = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const junta = (L, o = {}) => { const m = soft(0xffffff, o); m.vertexColors = true; const r = new THREE.Mesh(mergeGeometries(L.map(g => (g.deleteAttribute('uv'), g))), m); r.castShadow = r.receiveShadow = true; return r; };

// ---------------------------------------------------------------- court: a fat mattress with a striped roll around it
export const QUADRA = { x: 3.75, z0: 2.5, z1: -10.9, r: 1.5 };
export function quadra() {
  const G = new THREE.Group(), { x, z0, z1, r } = QUADRA, zm = (z0 + z1) / 2, L = z0 - z1, contorno = (e) => { // rounded rectangle, e = how far outside
    const s = new THREE.Shape(), a = x + e, b = L / 2 + e, q = r + e; s.moveTo(-a + q, -b); s.lineTo(a - q, -b); s.absarc(a - q, -b + q, q, -Math.PI / 2, 0); s.lineTo(a, b - q); s.absarc(a - q, b - q, q, 0, Math.PI / 2); s.lineTo(-a + q, b); s.absarc(-a + q, b - q, q, Math.PI / 2, Math.PI); s.lineTo(-a, -b + q); s.absarc(-a + q, -b + q, q, Math.PI, Math.PI * 1.5); return s; };
  const g = new THREE.ShapeGeometry(contorno(0.1), 20); g.rotateX(-Math.PI / 2); const zb = (ARO_Z - zm).toFixed(3), zl = (ARO_Z + 4.1 - zm).toFixed(3);
  // painted floor: key, free throw circle, three wide air chambers
  const piso = mesh(g, vinil(0xb79bff, { sss: 0.24, rim: 0.1, corpo: `
    vec2 p=vec2(vO.x,vO.z); vec3 c=mix(diffuseColor.rgb,${hex(0xa686fb)},aa(sin(p.x*2.6+.0)));
    float cr=length(p-vec2(0.,${zl})), k=aa(1.62-abs(p.x))*aa((${zl})-p.y);
    c=mix(c,${hex(0x7f55ee)},max(k,aa(1.62-cr)));
    float li=max(aa(.075-abs(abs(p.x)-1.62))*aa((${zl})-p.y),max(aa(.075-abs(p.y-(${zl})))*aa(1.66-abs(p.x)),aa(.075-abs(cr-1.62))));
    float ar=length((p-vec2(0.,${zb}))*vec2(1.,.82)); li=max(li,aa(.075-abs(ar-6.35))*aa(p.y-(${zb})));
    c=mix(c,${BRANCO},li); diffuseColor.rgb=c;` }), 0, 0, zm); piso.castShadow = false; G.add(piso);
  const anel = (e, y, raio, mat) => { const P = contorno(e).getSpacedPoints(90).slice(0, -1).map(p => V(p.x, y, -p.y + zm)); const m = mesh(tube(new THREE.CatmullRomCurve3(P, true), () => raio, 150, 12), mat); G.add(m); return m; };
  const listra = vinil(PAL.pink, { sss: 0.3, corpo: 'diffuseColor.rgb=mix(diffuseColor.rgb,' + BRANCO + ',aa(sin(vO.z*3.1+vO.x*3.1)));' });
  anel(0.28, 0.02, 0.33, listra); for (const m of [anel(0.2, -0.62, 0.46, soft(PAL.violet, { sss: 0.3 })), anel(0.05, -1.4, 0.55, soft(CREME, { sss: 0.3 }))]) m.castShadow = false; return G;
}
/** Small round stand of the others: stack of rings. h = height. */
export function estrado(cor, h) {
  const L = [], n = Math.max(1, Math.round(h / 0.34)); for (let i = 0; i < n; i++) L.push(pinta(new THREE.TorusGeometry(0.62 + i * 0.03, 0.2, 12, 40).rotateX(Math.PI / 2).translate(0, h - 0.2 - i * 0.33, 0), i % 2 ? CREME : cor)); L.push(pinta(new THREE.CylinderGeometry(0.66, 0.66, 0.1, 36).translate(0, h - 0.08, 0), CREME)); return junta(L, { sss: 0.32 });
}

// ---------------------------------------------------------------- mast: an air dancer that bends after the board
export function mastro() {
  const H = ARO_Y + 0.6, uni = { uB: { value: new THREE.Vector3() } }, vertDecl = 'uniform vec3 uB;', vert = `{ float k=clamp(position.y/${H.toFixed(2)},0.,1.), q=k*k*(3.-2.*k); transformed.x+=uB.x*q+uB.z*sin(k*3.1416); transformed.y+=uB.y*k; }`;
  const g = tube(new THREE.LineCurve3(V(0, 0, 0), V(0, H, 0.001)), (t) => 0.44 + 0.07 * Math.abs(Math.sin(t * Math.PI * 9)) - 0.1 * t, 108, 18);
  const m = new THREE.Mesh(g, vinil(PAL.violet, { uni, vertDecl, vert, sss: 0.3, corpo: `diffuseColor.rgb=mix(diffuseColor.rgb,${BRANCO},aa(sin(vO.y*${(Math.PI * 9 / H).toFixed(4)})));` })); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
  m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.customDepthMaterial.onBeforeCompile = (s) => { Object.assign(s.uniforms, uni); s.vertexShader = vertDecl + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert); }; m.customDepthMaterial.customProgramCacheKey = () => 'mastro';
  const G = new THREE.Group(); G.position.set(0, 0, TAB.z - 0.62); G.add(m, junta([pinta(new THREE.TorusGeometry(0.78, 0.36, 18, 48).rotateX(Math.PI / 2).translate(0, 0.3, 0), PAL.sun), pinta(new THREE.TorusGeometry(0.6, 0.27, 16, 44).rotateX(Math.PI / 2).translate(0, 0.78, 0), PAL.pink)], { sss: 0.32 })); return { G, uni, mat: m.customDepthMaterial };
}

// ---------------------------------------------------------------- board with bulbs, hoop with its neck. Origin = middle of the hoop
export const LUZES = 22;
export function tabela() {
  const G = new THREE.Group(), w = TAB.larg * 2, h = TAB.alto - TAB.baixo, cy = (TAB.alto + TAB.baixo) / 2, z = TAB.z - ARO_Z, uni = { uQ: { value: 0 } };
  const placa = mesh(puff(w, h, TAB.r * 2 + 0.06, 0.42, 14, 0.04), vinil(0xffffff, { sss: 1.35, rim: 0.1, uni, decl: 'uniform float uQ;', corpo: `
    vec2 p=vO.xy, b=vec2(${(w / 2 - 0.36).toFixed(3)},${(h / 2 - 0.36).toFixed(3)}); vec2 d=abs(p)-b+.22; float r=length(max(d,0.))+min(max(d.x,d.y),0.)-.22;
    vec3 c=mix(diffuseColor.rgb,mix(${hex(0x1a62e0)},${hex(0xe6307f)},uQ),aa(r)); vec2 e=abs(p-vec2(0.,${(-0.42 - TAB.baixo - h / 2 + 0.92).toFixed(3)}))-vec2(.62,.46)+.12; float s=length(max(e,0.))+min(max(e.x,e.y),0.)-.12;
    c=mix(c,${hex(0xf24a2c)},aa(.075-abs(s))*step(0.,vO.z)); c=mix(c,${hex(0xffb400)},aa(-s-.075)*uQ*step(0.,vO.z)); diffuseColor.rgb=mix(c,${hex(PAL.violet)},step(vO.z,-.05));` }), 0, cy, z); G.add(placa);
  // bulbs around the edge: they blink in the last seconds and when somebody scores
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }); mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb*.42;'); };
  const luz = new THREE.InstancedMesh(new THREE.SphereGeometry(0.095, 16, 12), mat, LUZES), M = new THREE.Matrix4(), a = w / 2 - 0.2, b = h / 2 - 0.2, P = 4 * (a + b); for (let i = 0; i < LUZES; i++) { let s = (i + 0.5) / LUZES * P, x, y; if (s < 2 * a) { x = -a + s; y = b; } else if ((s -= 2 * a) < 2 * b) { x = a; y = b - s; } else if ((s -= 2 * b) < 2 * a) { x = a - s; y = -b; } else { s -= 2 * a; x = -a; y = -b + s; } const k = 0.1; if (Math.abs(x) > a - k && Math.abs(y) > b - k) { x *= 0.96; y *= 0.95; } M.makeTranslation(x, cy + y, z + 0.2); luz.setMatrixAt(i, M); luz.setColorAt(i, new THREE.Color(0xffffff)); } luz.frustumCulled = false; G.add(luz);
  return { G, luz, uni };
}
export function aro() {
  const G = new THREE.Group(), uni = { uQ: { value: 0 } }, g = new THREE.TorusGeometry(ARO, TUBO, 18, 72); g.rotateX(Math.PI / 2);
  G.add(mesh(g, vinil(0xff5a36, { sss: 0.4, rim: 0.3, uni, decl: 'uniform float uQ;', corpo: `float a=atan(vO.x,vO.z); diffuseColor.rgb=mix(mix(diffuseColor.rgb,${hex(PAL.sun)},uQ),${BRANCO},aa(sin(a*9.)-.5));` })));
  G.add(mesh(puff(0.62, 0.3, 0.5, 0.14, 8), soft(0xff5a36, { sss: 0.4 }), 0, -0.06, -ARO - 0.2)); return { G, uni };
}

// ---------------------------------------------------------------- net: crossed cords; each row of springs moves the skin through uN (x, y, z, width)
export function rede() {
  const L = [], N = 9, raio = (t) => (ARO - 0.06) * (1 - 0.5 * Math.pow(t, 0.75)); const fio = (P, r, cor, fecha) => { const n = fecha ? 60 : 26, m = 7, c = new THREE.CatmullRomCurve3(P, !!fecha), g = tube(c, () => r, n, m); L.push(pinta(g, cor)); };
  for (let i = 0; i < N; i++) for (const s of [-1, 1]) { const P = []; for (let j = 0; j <= 12; j++) { const t = j / 12, a = (i + 0.5 * (s > 0)) / N * 6.2832 + s * t * 1.05, r = raio(t) + s * 0.012; P.push(V(Math.cos(a) * r, -t * REDE_Y, Math.sin(a) * r)); } fio(P, 0.046, CREME); }
  { const P = []; for (let j = 0; j < 24; j++) { const a = j / 24 * 6.2832; P.push(V(Math.cos(a) * raio(1), -REDE_Y, Math.sin(a) * raio(1))); } fio(P, 0.085, PAL.pink, true); }
  const g = mergeGeometries(L), uni = { uN: { value: Array.from({ length: FILAS + 1 }, () => new THREE.Vector4(0, 0, 0, 1)) } };
  const m = new THREE.Mesh(g, vinil(0xffffff, { uni, vertDecl: `uniform vec4 uN[${FILAS + 1}];`, vert: `{ float f=clamp(-position.y/${REDE_Y.toFixed(2)},0.,.999)*${FILAS}.; int i=int(f); vec4 n=mix(uN[i],uN[i+1],fract(f)); transformed.xz=position.xz*n.w+n.xz; transformed.y+=n.y; }`, sss: 1.5, rim: 0.12 })); m.material.vertexColors = true; m.frustumCulled = false; m.receiveShadow = true; return { m, uni, raio };
}

// ---------------------------------------------------------------- balls: one mesh for all of them
export function bolas(n) {
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(BOLA, 28, 18), vinil(0xffffff, { sss: 0.36, rim: 0.26, corpo: `
    vec3 q=vO/${BOLA.toFixed(3)}; float w=.062; float d=min(abs(q.x),abs(q.y)); d=min(d,abs(abs(q.x)-(.46+.5*q.y*q.y))); float s=aa(w-d); vec3 c=diffuseColor.rgb; diffuseColor.rgb=mix(c,${BRANCO},s);` }), n);
  m.castShadow = true; m.frustumCulled = false; for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(0xffffff)); return m;
}

// ---------------------------------------------------------------- flame: one soft body with three tongues that lick away from the movement. Lies across the view, behind the ball.
/** uni.f 0..1 how lit, uni.t seconds, uni.l length of the tongues. Local y = where the tongues point, z = towards the eye. */
export function chama() {
  const uni = { f: { value: 0 }, t: { value: 0 }, l: { value: 1 }, s: { value: Math.random() * 9 } }, vertDecl = 'uniform float f,t,l,s; varying float vR; float lb(float a,float c,float w){ float d=(a-c)/w; return exp(-d*d); }';
  const vert = `{ vec3 p=position; float m=length(p.xy), a=m>1e-4?atan(p.x,p.y):0.; float T=t*7.+s;
    float r=.6+.05*sin(a*3.+T*1.7); r+=l*(1.15+.14*sin(T*1.9))*lb(a,.07*sin(T),.27); r+=l*(.5+.18*sin(T*2.3+1.))*lb(a,.58+.07*sin(T*1.3),.17); r+=l*(.5+.18*sin(T*2.1+3.))*lb(a,-.58+.07*sin(T*1.5+2.),.17); r+=l*(.2+.1*sin(T*2.7+2.))*(lb(a,1.08,.16)+lb(a,-1.08,.16));
    r=mix(.3,r,f); vR=m*r; transformed=vec3(p.xy*r, p.z*.3); }`;
  const mat = vinil(0xffffff, { uni, vertDecl, vert, decl: 'varying float vR;', sss: 1.1, rim: 0.1, clearcoat: 0.3, corpo: `vec3 c=mix(${hex(0xffe23d)},${hex(0xffa012)},aa(vR-.68)); c=mix(c,${hex(0xff4a2e)},aa(vR-1.0)); diffuseColor.rgb=c;` });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 6), mat); m.geometry.rotateX(Math.PI / 2); m.frustumCulled = false; m.visible = false; return { m, uni };
}
/** Teardrop of vinyl left behind by a burning ball. */
export const gota = () => { const P = []; for (let i = 0; i <= 9; i++) { const a = i / 9 * Math.PI; P.push(new THREE.Vector2(Math.sin(a) * (1 - 0.35 * (1 - Math.cos(a)) / 2) * 0.8, -Math.cos(a) + (a > 2 ? (a - 2) * 0.35 : 0))); } P[0].x = P[9].x = 0.001; const g = new THREE.LatheGeometry(P, 9); g.deleteAttribute('uv'); return g; };

/** Small fat star, few triangles: dozens fly at once. */
export function estrelinha() { const s = new THREE.Shape(); for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, d = i & 1 ? 0.56 : 0.98; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * d, Math.sin(a) * d); } const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelThickness: 0.17, bevelSize: 0.13, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, -0.06); g.deleteAttribute('uv'); return g; }

/** Evening that comes in for the last seconds: same gradient on the screen as the stage's sky. */
export function tarde() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(140, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec4 p; void main(){ p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p; }', fragmentShader: `varying vec4 p; uniform float k; void main(){ float y=p.y/p.w*.5+.5; vec3 c=mix(${hex(0xffc46b)},${hex(0xff7da8)},smoothstep(.15,.6,y)); c=mix(c,${hex(0x7b4be0)},smoothstep(.5,1.,y)); gl_FragColor=vec4(c,k);\n#include <colorspace_fragment>\n}` })); m.frustumCulled = false; m.renderOrder = -5; m.visible = false; return m;
}
