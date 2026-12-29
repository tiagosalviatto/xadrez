// volei-pecas.js: shapes and materials of the beach volleyball: sand, float, nets, ball machine, ball, sea, palms, marks. No rules, no movement.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soft, puff, tube, mesh, V, PAL, WHO } from '../kit.js';
import { vinil } from './piao-pecas.js';
import { BOLA } from './volei-regra.js';

const hex = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; }, CREME = 0xfffaf2, BRANCO = hex(CREME);
const pinta = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const junta = (L, o = {}) => { const m = soft(0xffffff, o); m.vertexColors = true; const r = new THREE.Mesh(mergeGeometries(L.map(g => (g.deleteAttribute('uv'), g.index ? g : g))), m); r.castShadow = r.receiveShadow = true; return r; };
const FATIA = 'float fat=floor(mod(atan(vO.x,vO.z)/6.28318531*uQ+.5+uQ,uQ)); vec3 dona=fat<.5?uC[0]:fat<1.5?uC[1]:fat<2.5?uC[2]:uC[3];';
export const coresDe = (gente) => ({ uQ: { value: gente.length }, uC: { value: [0, 1, 2, 3].map(i => new THREE.Color(WHO[(gente[i] || gente[0]).w].c)) } });

// ---------------------------------------------------------------- sand: colour of each slice at its edge, wind ripples, the shadow of the ball and the mark of where it lands
/** uni.uT = x, z, reach, strength of the mark; uT2 = radius of the closing ring, 1 when it is mine, pulse, slice; uS = x, z, size, strength of the shadow; uMeu = my slice, glow. */
export function areia(rx, rz, cores) {
  const uni = { ...cores, uT: { value: new THREE.Vector4(0, 0, 1, 0) }, uT2: { value: new THREE.Vector4(3, 0, 0, 0) }, uS: { value: new THREE.Vector4(0, 0, 1, 0) }, uMeu: { value: new THREE.Vector2(-1, 0) }, uK: { value: new THREE.Color(0xffffff) } };
  const g = new THREE.CircleGeometry(1, 96); g.rotateX(-Math.PI / 2); g.scale(rx + 0.12, 1, rz + 0.12);
  const m = new THREE.Mesh(g, vinil(0xffe0a0, { uni, roughness: 0.95, clearcoat: 0, sheen: 0.2, sss: 0.3, rim: 0, decl: 'uniform float uQ; uniform vec3 uC[4],uK; uniform vec4 uT,uT2,uS; uniform vec2 uMeu;', corpo: `
    vec2 p=vO.xz; float e=length(p/vec2(${rx.toFixed(3)},${rz.toFixed(3)})); ${FATIA} vec3 c=diffuseColor.rgb;
    float on=sin(p.x*.9+sin(p.y*.7)*1.3+sin(p.y*1.9+p.x)*.35)*1.1+p.y*2.7; float cr=sin(on*1.35);
    c=mix(c,${hex(0xf6c57c)},smoothstep(.62,.95,cr)*.55); c=mix(c,${hex(0xfff0c8)},smoothstep(.55,.95,-cr)*.6);
    c*=.965+.07*hh(vec3(floor(p*34.),1.));
    c=mix(c,mix(dona,vec3(1.),.35),.13); float meu=step(abs(fat-uMeu.x),.1); c=mix(c,${hex(0xfffbe0)},meu*uMeu.y*.5);
    float fx=aa(e-.915); c=mix(c,mix(dona,vec3(1.),.12),fx*.92); c=mix(c,${BRANCO},aa(.007-abs(e-.915)));
    float ds=length(p-uS.xy)/uS.z; c=mix(c,c*${hex(0x9a5a86)},uS.w*smoothstep(1.08,.72,ds));
    { vec2 d=p-uT.xy; float r=length(d), a=uT.w; if(a>.01&&r<uT2.x+1.){ float R=uT.z, an=atan(d.y,d.x);
      vec3 forte=mix(uK*.82,uK,.4); float dentro=aa(R-r);
      c=mix(c,mix(uK,vec3(1.),.45+.3*uT2.z),dentro*a*mix(.34,.62,uT2.y));
      float grosso=mix(.07,.13,uT2.y); c=mix(c,vec3(1.),aa(grosso*1.75-abs(r-R))*a*mix(.75,1.,uT2.y)); c=mix(c,forte,aa(grosso-abs(r-R))*a);
      float gomo=mix(1.,aa(sin(an*8.)+.35),step(uT2.y,.5)); float w=mix(.045,.1,uT2.y); c=mix(c,vec3(1.),aa(w*1.9-abs(r-uT2.x))*a*gomo*.9); c=mix(c,forte,aa(w-abs(r-uT2.x))*a*gomo);
      c=mix(c,forte,(aa(.2-r))*a*uT2.y); } }
    diffuseColor.rgb=c;` })); m.receiveShadow = true; m.position.y = 0; return { m, uni };
}
/** The float the sand lies in: a fat roll in the colour of each slice, a white one under it. */
export function boia(rx, rz, cores) {
  const G = new THREE.Group(), elipse = (a, b, y, r, seg = 20) => { const g = new THREE.TorusGeometry(1, 0.1, seg, 120); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getY(i), h = p.getZ(i), l = Math.hypot(x, z), ux = x / l, uz = z / l, o = (l - 1) / 0.1 * r; p.setXYZ(i, ux * a + ux * o, y + h / 0.1 * r, uz * b + uz * o); } g.index.array.reverse(); g.computeVertexNormals(); g.deleteAttribute('uv'); return g; };
  const rolo = new THREE.Mesh(elipse(rx + 0.36, rz + 0.36, 0.12, 0.42), vinil(0xffffff, { uni: cores, sss: 0.34, rim: 0.3, decl: 'uniform float uQ; uniform vec3 uC[4];', corpo: `${FATIA} float a=atan(vO.x,vO.z); float n=uQ*floor(28./uQ); float li=aa(sin(a*n+1.5708*(uQ<2.5?1.:uQ>3.5?0.:-1.))-.25); diffuseColor.rgb=mix(dona,${BRANCO},li);` }));
  const baixo = new THREE.Mesh(elipse(rx + 0.5, rz + 0.5, -0.56, 0.5, 16), vinil(CREME, { sss: 0.4, corpo: `diffuseColor.rgb=mix(diffuseColor.rgb,${hex(PAL.sky)},aa(sin(atan(vO.x,vO.z)*24.)-.3)*.0);` })); rolo.castShadow = rolo.receiveShadow = baixo.receiveShadow = true; G.add(rolo, baixo); return G;
}

// ---------------------------------------------------------------- net between two slices: from the machine in the middle to the edge, along +z
export const REDE_ALTO = 1.12;
export function rede(L, uni) {
  const partes = [], z0 = 0.55, z1 = L + 0.18, h = REDE_ALTO, n = Math.round((z1 - z0) / 0.42), fio = (a, b, r, c) => partes.push(pinta(tube(new THREE.LineCurve3(a, b), () => r, 3, 6), c));
  for (let i = 1; i < n; i++) { const z = z0 + (z1 - z0) * i / n; fio(V(0, 0.2, z), V(0, h - 0.05, z + 0.0001), 0.034, CREME); } for (let j = 1; j < 3; j++) fio(V(0, 0.2 + (h - 0.25) * j / 3, z0), V(0.0001, 0.2 + (h - 0.25) * j / 3, z1), 0.034, CREME);
  const gomos = Math.round((z1 - z0) / 0.62), cano = (y, r, c1, c2) => { for (let i = 0; i < gomos; i++) { const a = z0 + (z1 - z0) * i / gomos, b = z0 + (z1 - z0) * (i + 1) / gomos; partes.push(pinta(tube(new THREE.LineCurve3(V(0, y, a - 0.02), V(0.0001, y, b + 0.02)), (t) => r * (0.8 + 0.2 * Math.pow(Math.sin(Math.PI * t), 0.35)), 8, 12), i % 2 ? c1 : c2)); } }; cano(h, 0.165, PAL.coral, CREME); cano(0.17, 0.12, CREME, CREME);
  const poste = (z, c) => { partes.push(pinta(tube(new THREE.LineCurve3(V(0, -0.1, z), V(0, h + 0.34, z + 0.0001)), (t) => 0.24 * (0.94 + 0.06 * Math.cos(t * 25)) * Math.pow(1 - Math.pow(t, 9), 0.5) + 0.002, 26, 16), c)); partes.push(pinta(new THREE.SphereGeometry(0.21, 18, 14).translate(0, h + 0.46, z), PAL.sun)); }; poste(z1 + 0.12, PAL.violet);
  const m = new THREE.Mesh(mergeGeometries(partes), vinil(0xffffff, { uni, sss: 0.42, rim: 0.2, vertDecl: 'uniform float uTempo; uniform vec2 uBate;', vert: `{ float k=smoothstep(.0,1.,position.y)*smoothstep(0.,1.2,position.z-.5)*smoothstep(0.,1.2,${z1.toFixed(2)}-position.z); transformed.x+=k*(.05*sin(position.z*1.7+uTempo*2.1)+uBate.x*exp(-pow((position.z-uBate.y)*.8,2.))); transformed.y-=k*.07; }` })); m.material.vertexColors = true; m.castShadow = m.receiveShadow = true; return m;
}

// ---------------------------------------------------------------- the machine in the middle: a fat jar that spits the ball out
export function maquina() {
  const p = new THREE.SplineCurve([[0.02, 0], [0.62, 0], [0.86, 0.12], [0.88, 0.42], [0.7, 0.74], [0.56, 0.98], [0.62, 1.2], [0.78, 1.33], [0.8, 1.46], [0.66, 1.52], [0.52, 1.42], [0.44, 1.18], [0.02, 0.95]].map(a => new THREE.Vector2(...a))).getPoints(48), g = new THREE.LatheGeometry(p, 48); g.deleteAttribute('uv');
  const m = new THREE.Mesh(g, vinil(PAL.violet, { sss: 0.32, rim: 0.3, corpo: `float a=atan(vO.x,vO.z); vec3 c=mix(diffuseColor.rgb,${BRANCO},aa(sin(a*6.+vO.y*2.2)-.1)*aa(1.08-vO.y)); c=mix(c,${hex(PAL.sun)},aa(vO.y-1.1)*aa(length(vO.xz)-.5)); c=mix(c,${hex(0x4a2a9a)},aa(vO.y-.9)*aa(.5-length(vO.xz))); diffuseColor.rgb=c;` })); m.castShadow = m.receiveShadow = true; m.material.side = THREE.DoubleSide; return m;
}

// ---------------------------------------------------------------- ball: six panels and two white caps
export function bola() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(BOLA, 48, 32), vinil(0xffffff, { sss: 0.34, rim: 0.24, clearcoat: 0.8, corpo: `
    vec3 q=normalize(vO); float a=atan(q.x,q.z)/6.28318531*6.+6.; float i=floor(mod(a,6.)), f=abs(fract(a)-.5);
    vec3 c=i<.5?${hex(PAL.coral)}:i<1.5?${BRANCO}:i<2.5?${hex(PAL.sky)}:i<3.5?${BRANCO}:i<4.5?${hex(PAL.sun)}:${BRANCO};
    float s=sqrt(max(0.,1.-q.y*q.y)); float junta=aa(.016-(.5-f)*1.047*s); c=mix(c,c*.86,junta); float topo=acos(clamp(abs(q.y),0.,1.)); c=mix(c,${BRANCO},aa(.3-topo)); c=mix(c,c*.86,aa(.016-abs(topo-.3))); c=mix(c,${hex(PAL.pink)},aa(.085-topo));
    diffuseColor.rgb=c;` })); m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; return m; // the only shadow of the ball is the round one straight below it: a slanted one would lie about where it lands
}
/** Arrow over the spot when the ball is mine. */
export function seta() { const s = new THREE.Shape(), P = [[-0.24, 0.95], [0.24, 0.95], [0.24, 0.42], [0.58, 0.42], [0, -0.22], [-0.58, 0.42], [-0.24, 0.42]]; P.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelThickness: 0.12, bevelSize: 0.11, bevelSegments: 5, curveSegments: 2 }); g.translate(0, 0, -0.05); g.deleteAttribute('uv'); return g; }
/** Aim: a flat arrow that leaves my feet along +z. */
export function mira() { const uni = { c: { value: new THREE.Color(0xffffff) }, o: { value: 0 } }, m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.2).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 1.6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni, vertexShader: 'varying vec2 u; void main(){ u=vec2((uv.x*2.-1.)*.85,uv.y*3.2); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float o; float aa(float d){ float w=fwidth(d)*.8; return smoothstep(-w,w,d); } float f(vec2 p,float e){ float corpo=min(.24+e-abs(p.x),min(p.y-.9+e,2.2-p.y)); float ponta=min(p.y-2.05+e,(2.95+e*1.4-p.y)*.72-abs(p.x)*.9); return max(corpo,ponta); } void main(){ float k=aa(f(u,.1)); if(k*o<.01) discard; vec3 q=mix(vec3(1.),c,aa(f(u,0.))); gl_FragColor=vec4(q,k*o);\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.renderOrder = 2; m.visible = false; return { m, uni }; }
/** Ring that opens on the sand where the ball fell. */
export function onda() { const uni = { e: { value: 1 }, c: { value: new THREE.Color(CREME) } }, m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float e; uniform vec3 c; float aa(float d){ float w=fwidth(d)*.8; return smoothstep(-w,w,d); } void main(){ float r=length(u)+.03*sin(atan(u.y,u.x)*11.), R=.94*(1.-pow(1.-e,3.)); float k=aa(.16*(1.-e)-abs(r-R)); if(k<.01) discard; gl_FragColor=vec4(c,k*(1.-e*e));\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.renderOrder = 1; m.visible = false; return { m, uni }; }
/** Marks of feet and bellies in the sand: n flat ovals that fade. poe(x, z, angle, width, length) */
export function pegadas(n) {
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), f = new Float32Array(n).fill(0), at = new THREE.InstancedBufferAttribute(f, 1); g.setAttribute('aF', at);
  const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute float aF; varying float f; varying vec2 u; void main(){ f=aF; u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying float f; varying vec2 u; void main(){ float r=length(u); float k=smoothstep(1.,.62,r); vec3 c=mix(vec3(.76,.46,.2),vec3(1.,.9,.66),smoothstep(.55,.95,r)*step(0.,-u.y)); gl_FragColor=vec4(c,k*f*.42);\n#include <colorspace_fragment>\n}' }), n), O = new THREE.Object3D(); let i = 0; m.frustumCulled = false; O.scale.setScalar(0); O.updateMatrix(); for (let j = 0; j < n; j++) m.setMatrixAt(j, O.matrix);
  return { m, poe(x, z, a, l, c) { O.position.set(x, 0.012, z); O.rotation.set(0, a, 0); O.scale.set(l, 1, c); O.updateMatrix(); m.setMatrixAt(i, O.matrix); m.instanceMatrix.needsUpdate = true; f[i] = 1; i = (i + 1) % n; }, passo(dt) { for (let j = 0; j < n; j++) f[j] = Math.max(0, f[j] - dt * 0.2); at.needsUpdate = true; } };
}

// ---------------------------------------------------------------- sea, palms, toys that float
/** One big disc: turquoise near the island, foam around it, fades into the sky far away. */
export function mar(rx, rz, giro) {
  const uni = { t: { value: 0 } }, c = Math.cos(giro), s = Math.sin(giro), m = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, uniforms: uni, vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 p; uniform float t; float aa(float d){ float w=fwidth(d)*.8; return smoothstep(-w,w,d); }
    float cel(vec2 q){ q+=.35*vec2(sin(q.y*1.1+t*.7),cos(q.x*1.2-t*.6)); vec2 i=floor(q),f=fract(q); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 h=fract(sin(vec2(dot(i+g,vec2(12.7,31.1)),dot(i+g,vec2(26.9,18.3))))*4375.5); vec2 r=g+.5+.38*sin(t*.8+6.283*h)-f; float d=dot(r,r); if(d<a){b=a;a=d;}else if(d<b)b=d; } return sqrt(b)-sqrt(a); }
    void main(){ vec2 q=vec2(p.x*${c.toFixed(4)}-p.y*${s.toFixed(4)},p.x*${s.toFixed(4)}+p.y*${c.toFixed(4)}); float e=length(q/vec2(${(rx + 0.95).toFixed(2)},${(rz + 0.95).toFixed(2)})), an=atan(q.y,q.x), d=(e-1.)*${((rx + rz) / 2).toFixed(2)};
      vec3 col=mix(${hex(0x3fe0dc)},${hex(0x1fb4f0)},smoothstep(.0,7.,d)); float k=cel(p*.42); col=mix(col,${hex(0x9df6ee)},(1.-smoothstep(.02,.08,k))*.6*smoothstep(14.,3.,d));
      col=mix(col,${hex(0x1c93cf)},.42*(1.-smoothstep(-.2,.75,d-.15)));
      float o1=.42+.12*sin(an*9.+t*1.3)+.07*sin(an*17.-t), o2=1.25+.25*sin(t*.9)+.14*sin(an*7.-t*.8); col=mix(col,vec3(1.),aa(.17-abs(d-o1))*.95); col=mix(col,vec3(1.),aa(.05-abs(d-o2))*.55);
      gl_FragColor=vec4(col,smoothstep(34.,16.,length(p-vec2(0.,4.))));\n#include <colorspace_fragment>\n}` })); m.renderOrder = -4; return { m, uni };
}
const CURVA = (p) => new THREE.CatmullRomCurve3(p.map(a => V(...a)));
export function palmeira(escala = 1) {
  const L = [], curva = CURVA([[0, -0.4, 0], [0.12, 0.8, 0], [0.42, 1.9, 0], [0.95, 2.9, 0]]), aneis = 8; L.push(pinta(tube(curva, (t) => 0.27 * (1 - 0.32 * t) * (0.84 + 0.16 * Math.pow(Math.abs(Math.sin(t * Math.PI * aneis)), 0.5)), 72, 16), 0xf2a65a));
  for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + 0.2, l = 1.55 + (i % 2) * 0.2, c = Math.cos(a), s = Math.sin(a), g = tube(CURVA([[0, 0, 0], [c * l * 0.4, 0.42, s * l * 0.4], [c * l * 0.8, 0.22, s * l * 0.8], [c * l, -0.35, s * l]]), (t) => 0.02 + 0.33 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.05)), 0.8), 22, 12), p = g.attributes.position; for (let j = 0; j < p.count; j++) p.setY(j, p.getY(j) * 0.62); g.computeVertexNormals(); L.push(pinta(g.translate(0.98, 3.0, 0), i % 2 ? 0x25d49a : 0x12bd86)); }
  for (const [x, y, z] of [[0.8, 2.85, 0.24], [1.18, 2.8, 0.18], [0.95, 2.75, -0.2]]) L.push(pinta(new THREE.SphereGeometry(0.19, 16, 12).translate(x, y, z), 0xc9713a));
  L.push(pinta(new THREE.TorusGeometry(0.85, 0.34, 16, 44).rotateX(Math.PI / 2).translate(0, -0.55, 0), CREME)); L.push(pinta(new THREE.SphereGeometry(0.86, 28, 12).scale(1, 0.34, 1).translate(0, -0.42, 0), 0xffdc98)); const m = junta(L, { sss: 0.34 }); m.scale.setScalar(escala); return m;
}
export function rosquinha() { const L = [pinta(new THREE.TorusGeometry(0.85, 0.4, 18, 48).rotateX(Math.PI / 2), 0xf7b56c)], g = new THREE.TorusGeometry(0.85, 0.43, 18, 48).rotateX(Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)); if (p.getY(i) < 0.03 + 0.07 * Math.sin(a * 7)) p.setY(i, Math.min(p.getY(i), 0.05) * 0.4 - 0.02); } g.computeVertexNormals(); L.push(pinta(g, PAL.pink)); const cor = [PAL.sun, CREME, PAL.sky, PAL.mint]; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + (i % 3) * 0.1, r = 0.85 + ((i * 7) % 5 - 2) * 0.11, y = Math.sqrt(Math.max(0, 0.44 ** 2 - (r - 0.85) ** 2)); L.push(pinta(new THREE.CapsuleGeometry(0.045, 0.12, 3, 8).rotateZ(Math.PI / 2).rotateY(i * 1.9).translate(Math.sin(a) * r, y, Math.cos(a) * r), cor[i % 4])); } return junta(L, { sss: 0.34 }); }
/** Beach umbrella on its own little float. */
export function guardaSol() { const L = [], n = 8; for (let i = 0; i < n; i++) { const a0 = i / n * 6.283, g = new THREE.SphereGeometry(1.5, 10, 12, a0, 6.283 / n, 0, 1.15); const p = g.attributes.position; for (let j = 0; j < p.count; j++) { const x = p.getX(j), y = p.getY(j), z = p.getZ(j), a = Math.atan2(z, -x), u = (((a - a0) % 6.283 + 6.283) % 6.283) / (6.283 / n), k = 1 + 0.05 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))); p.setXYZ(j, x * k, y * 0.75 * k, z * k); } g.computeVertexNormals(); L.push(pinta(g.translate(0, 1.35, 0), i % 2 ? CREME : PAL.coral)); } L.push(pinta(new THREE.CylinderGeometry(0.075, 0.075, 2.7, 14).translate(0, 1.1, 0), CREME), pinta(new THREE.SphereGeometry(0.15, 14, 10).translate(0, 2.52, 0), PAL.sun), pinta(new THREE.TorusGeometry(0.75, 0.32, 16, 40).rotateX(Math.PI / 2).translate(0, -0.3, 0), PAL.sun), pinta(new THREE.CylinderGeometry(0.75, 0.75, 0.2, 30).translate(0, -0.3, 0), CREME)); const m = junta(L.map(g => (g.index ? g.toNonIndexed() : g)), { sss: 0.4 }); m.material.side = THREE.DoubleSide; return m; }
export { puff, mesh };
