// piao-pecas.js: shapes and materials of the spinning tops: bowl, stand, top, stars, puffs, trail, marks. No rules, no animation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soft, V, PAL, WHO } from '../kit.js';

export const CURVA = 2.5, FUNDO = 1.5; // how much higher the edge is than the middle of a full bowl, and how the wall rises
/** kit's vinyl plus our own GLSL: `corpo` may change diffuseColor (vO = position in the object), `vert` may change transformed. */
export function vinil(cor, { decl = '', corpo = '', vert = '', vertDecl = '', uni = {}, ...o } = {}) {
  const m = soft(cor, o), antes = m.onBeforeCompile, chave = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    antes(s, r); Object.assign(s.uniforms, uni);
    s.vertexShader = vertDecl + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert);
    s.fragmentShader = s.fragmentShader.replace('float hh(vec3 p)', decl + '\nfloat hh(vec3 p)').replace('#include <color_fragment>', '#include <color_fragment>\n{' + corpo + '}');
  };
  m.customProgramCacheKey = () => chave + decl + corpo + vert; return m;
}
const hex = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; };
const BRANCO = hex(0xfffaf2), curva = (pts, n) => new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(n);
const pinta = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };

// ---------------------------------------------------------------- bowl: one skin from the middle of the dish, over the lip, down to the foot
/** uni.k = radius now / full radius; uni.mole 0..1 = how limp it is; uni.t = seconds; uni.quente = danger band glow. */
export function tigela(R) {
  const D = FUNDO, dentro = [], fora = curva([[R, D], [R + 0.1, D + 0.14], [R + 0.27, D + 0.17], [R + 0.44, D + 0.04], [R + 0.47, D - 0.2], [R + 0.3, D - 0.46], [R + 0.05, D - 0.6], [R * 0.96, D - 1.0], [R * 0.86, -0.4], [R * 0.7, -1.2], [R * 0.6, -1.65], [R * 0.55, -1.95]], 60);
  for (let i = 0; i <= 32; i++) { const r = R * i / 32; dentro.push(new THREE.Vector2(Math.max(r, 0.001), D * (r / R) ** CURVA)); }
  const pts = [...dentro, ...fora.slice(1)], g = new THREE.LatheGeometry(pts, 120), n = g.attributes.position.count, aT = new Float32Array(n); for (let i = 0; i < n; i++) aT[i] = i % pts.length > 32 ? 1 : 0; g.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
  g.index.array.reverse(); g.computeVertexNormals(); { const N = g.attributes.normal, L = pts.length; for (let i = 0; i < L; i++) { const a = i, b = n - L + i, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; for (const j of [a, b]) N.setXYZ(j, x / l, y / l, z / l); } }
  const uni = { k: { value: 1 }, mole: { value: 0 }, t: { value: 0 }, quente: { value: 0 },
    uS: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 0)) }, uM: { value: new THREE.Vector4(0, 0, 1, 0) }, uD: { value: new THREE.Vector2(0, 0) }, uC: { value: new THREE.Color(0xffffff) } }; // shadows: x, z, size, strength; my mark: x, z, size, strength; my pull; my colour
  const vertDecl = 'attribute float aT; varying float vT; varying vec2 vP; uniform float k,mole,t;', vert = `vT=aT; { float r=length(position.xz), a=atan(position.z,position.x); vec2 u=r>1e-4?position.xz/r:vec2(1.,0.); float R=${R.toFixed(3)};
    float borda=smoothstep(R*.72,R+.1,r)*step(${(D - 0.9).toFixed(2)},position.y); float nr=r<=R?r*k:R*k+(r-R);
    nr+=borda*mole*(.05*sin(a*17.+t*9.)+.05*sin(a*7.-t*5.)); transformed.xz=u*nr;
    transformed.y=mix(position.y*k,position.y+${D.toFixed(2)}*(k-1.),aT)+borda*mole*(.07*sin(a*11.-t*8.)+.05*sin(a*5.+t*6.)); vP=transformed.xz; }`;
  const mat = vinil(0xe4d6ff, { uni, vertDecl, vert, decl: 'varying float vT; varying vec2 vP; uniform float t,quente; uniform vec4 uS[4],uM; uniform vec2 uD; uniform vec3 uC;', sss: 0.2, rim: 0.16, corpo: `
    float r=length(vO.xz), a=atan(vO.z,vO.x), R=${R.toFixed(3)}, q=r/R; vec3 c=diffuseColor.rgb;
    c=mix(c,${hex(0xc3a9ff)},aa(sin(a*3.+q*9.))*.55*smoothstep(.02,.12,q));
    c=mix(c,${BRANCO},aa(.035-abs(q-.42))*.9);
    c=mix(c,${hex(0xfff2fb)},aa(.12-q)); c=mix(c,${hex(PAL.pink)},aa(.055-q));
    float faixa=aa(q-.83); vec3 perigo=mix(${hex(0xff5b5b)},${BRANCO},aa(sin(a*22.+q*14.))); c=mix(c,mix(perigo,vec3(1.,.93,.35),quente*.45),faixa);
    c=mix(c,${BRANCO},aa(.012-abs(q-.83)));
    vec3 beico=mix(${hex(PAL.violet)},${BRANCO},aa(sin(a*14.)-.35)); vec3 bojo=mix(${hex(PAL.violet)},${hex(0x6f45e8)},aa(sin(a*14.)));
    if(vT>.5) c=mix(bojo,beico,aa(vO.y-${(D - 0.42).toFixed(2)})); if(vT<.5) c*=mix(${hex(0xb9a0f2)},vec3(1.),.25+.75*smoothstep(.05,.8,q))*mix(1.,.72,smoothstep(.955,1.,q));
    { vec2 p=(vP-uM.xy)/uM.z; float l=length(uD), rr=length(p); vec2 d=l>.02?uD/l:vec2(1.,0.); vec2 e=vec2(dot(p,d),abs(dot(p,vec2(-d.y,d.x))));
      float x0=1.3, x1=1.5+l*.85, dentroA=aa(e.x-x0)*aa((x1-e.x)*.52-e.y), foraA=aa(e.x-x0+.09)*aa((x1+.19-e.x)*.52-e.y); float on=step(.05,l), m=uM.w*step(vT,.5);
      float anel=aa(.065-abs(rr-1.)), bordaA=aa(.13-abs(rr-1.)); c=mix(c,mix(uC*.62,uC,.25),max(bordaA,foraA*on)*m); c=mix(c,vec3(1.),max(anel,dentroA*on)*m); }
    for(int i=0;i<4;i++){ float d=length(vP-uS[i].xy)/uS[i].z; c=mix(c,c*${hex(0x6a45c8)},uS[i].w*smoothstep(1.,.35,d)); } diffuseColor.rgb=c;` });
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
  m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.customDepthMaterial.onBeforeCompile = (s) => { Object.assign(s.uniforms, uni); s.vertexShader = vertDecl + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert); }; m.customDepthMaterial.customProgramCacheKey = () => 'tigela' + R;
  return { m, uni };
}
/** Foot of the bowl: a tower of fat vinyl rings, wider and wider, that goes down into the clouds. */
export function pe(R) {
  const L = [], cor = [0xffffff, PAL.pink, 0xffffff, PAL.violet, 0xffffff, PAL.pink, 0xffffff]; let y = -2.15, r = R * 0.5; cor.forEach((c, i) => { const e = 0.46 + i * 0.07; L.push(pinta(new THREE.TorusGeometry(r, e, 18, 80).rotateX(Math.PI / 2).translate(0, y, 0), c)); y -= e * 1.42; r += 0.3 + i * 0.05; });
  const m = soft(0xffffff, { sss: 0.3 }); m.vertexColors = true; const o = new THREE.Mesh(mergeGeometries(L), m); o.castShadow = o.receiveShadow = true; return o;
}

// ---------------------------------------------------------------- top. Foot at y = 0, belly at 0.5, the rider sits inside the collar
export const ASSENTO = 0.6, TAM = 0.64;
const PADRAO = { // each player has its own drawing, besides the ears
  bolota: 'float d=length(vec2(fract(a*6./6.2832+.5*step(.5,fract(y*1.9)))-.5,(fract(y*3.8)-.5)*.62)); m=aa(.27-d);',
  faisca: 'm=aa(sin(a*8.+abs(fract(y*2.6)-.5)*7.));',
  onda: 'm=aa(sin(y*17.+sin(a*6.)*1.5));',
  broto: 'm=aa(sin(a*5.+y*6.5));',
};
export function piao(w) {
  const c = WHO[w].c, perfil = curva([[0.012, 0], [0.075, 0.02], [0.1, 0.1], [0.13, 0.17], [0.3, 0.25], [0.55, 0.36], [0.69, 0.52], [0.68, 0.7], [0.56, 0.84], [0.42, 0.88], [0.36, 0.8], [0.3, 0.68]], 54);
  const corpo = new THREE.Mesh(new THREE.LatheGeometry(perfil, 56), vinil(c, { sss: 0.34, rim: 0.3, corpo: `
    float a=atan(vO.z,vO.x), y=vO.y, m=0.; ${PADRAO[w]} vec3 k=diffuseColor.rgb; vec3 cl=mix(${BRANCO},${hex(WHO[w].c2)},.25);
    k=mix(k,cl,m*aa(y-.2)*.95); k=mix(k,${hex(PAL.violet)},aa(.17-y)); diffuseColor.rgb=k;` })); corpo.material.side = THREE.DoubleSide;
  const aro = new THREE.Mesh(mergeGeometries([pinta(new THREE.TorusGeometry(0.655, 0.105, 16, 52).rotateX(Math.PI / 2).translate(0, 0.56, 0), 0xffffff), pinta(new THREE.TorusGeometry(0.4, 0.125, 14, 44).rotateX(Math.PI / 2).translate(0, 0.88, 0), new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.12))]), soft(0xffffff, { sss: 0.36 })); aro.material.vertexColors = true;
  const risco = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.028, 0.16, 4, 8).rotateX(Math.PI / 2), soft(c), 8), M = new THREE.Matrix4(); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; M.makeRotationY(-a + Math.PI / 2 + Math.PI / 2).setPosition(Math.cos(a) * 0.752, 0.56, Math.sin(a) * 0.752); risco.setMatrixAt(i, M); } // coloured studs on the bumper: the spin shows from above
  const gira = new THREE.Group(); gira.add(corpo, aro, risco); for (const m of [corpo, aro]) m.castShadow = m.receiveShadow = true; return gira;
}

// ---------------------------------------------------------------- pools of small things
export function estrela(r = 1, e = 0.34) {
  const s = new THREE.Shape(), P = []; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, d = i & 1 ? r * 0.54 : r; P.push([Math.cos(a) * d, Math.sin(a) * d]); }
  P.forEach(([x, y], i) => { const [u, v] = P[(i + 9) % 10], [z, w] = P[(i + 1) % 10], f = 0.3, a = [x + (u - x) * f, y + (v - y) * f], b = [x + (z - x) * f, y + (w - y) * f]; i ? s.lineTo(...a) : s.moveTo(...a); s.quadraticCurveTo(x, y, ...b); }); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: e * 0.4, bevelThickness: e * 0.5, bevelSize: e * 0.42, bevelSegments: 4, curveSegments: 5 }); g.translate(0, 0, -e * 0.2); g.deleteAttribute('uv'); return g;
}
/** n loose bits that fly, fall and shrink. solta(x, y, z, vx, vy, vz, size, life, colour) */
export function bocados(geo, mat, n, { peso = 12, gira = 8, freia = 0.5, cresce = false } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, n), L = Array.from({ length: n }, () => ({ v: 0 })), O = new THREE.Object3D(), K = new THREE.Color(); let i = 0; m.frustumCulled = false; m.castShadow = false; O.scale.setScalar(0); O.updateMatrix(); for (let j = 0; j < n; j++) { m.setMatrixAt(j, O.matrix); m.setColorAt(j, K.set(0xffffff)); }
  return { m,
    solta(x, y, z, vx, vy, vz, s, vida, cor = 0xffffff) { const p = L[i]; Object.assign(p, { x, y, z, vx, vy, vz, s, v: vida, t: vida, a: Math.random() * 6, b: (Math.random() - 0.5) * gira * 2, c: Math.random() * 6 }); m.setColorAt(i, K.set(cor)); m.instanceColor.needsUpdate = true; i = (i + 1) % n; },
    passo(dt) { let ativo = false; const f = Math.exp(-freia * dt); L.forEach((p, j) => { if (p.v <= 0) return; ativo = true; p.v -= dt; p.vy -= peso * dt; p.vx *= f; p.vz *= f; p.vy *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.b * dt; const u = Math.max(0, p.v / p.t); O.position.set(p.x, p.y, p.z); O.rotation.set(-0.6 + Math.sin(p.c) * 0.5, Math.sin(p.a) * 0.6, p.a); O.scale.setScalar(p.v > 0 ? p.s * (cresce ? Math.min(1, (1 - u) * 5 + 0.3) * Math.min(1, u * 2.2) : Math.min(1, u * 2.5)) : 0); O.updateMatrix(); m.setMatrixAt(j, O.matrix); }); if (ativo) m.instanceMatrix.needsUpdate = true; } };
}
const plano = (frag, uni, o = {}) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 u; float aa(float d){ float w=fwidth(d)*.8; return smoothstep(-w,w,d); } ${frag}`, ...o })); m.frustumCulled = false; return m; };
/** Comic flash of a hit: a burst with points, white inside. uni.e 0..1. */
export const clarao = () => { const uni = { e: { value: 1 }, c: { value: new THREE.Color(PAL.sun) }, s: { value: 0 } }; const m = plano('uniform float e,s; uniform vec3 c; void main(){ float r=length(u), a=atan(u.y,u.x)+s; float p=abs(fract(a*9./6.2832)-.5)*2.; float raio=mix(.5,.97,p*p)*(1.-pow(1.-min(1.,e*2.6),3.)); float furo=smoothstep(.25,1.,e)*1.05; float d=aa(raio-r)*aa(r-raio*furo); if(d<.01) discard; vec3 k=mix(c,vec3(1.),aa(raio*.68-r)); gl_FragColor=vec4(k,d);\n#include <colorspace_fragment>\n}', uni); m.renderOrder = 5; m.visible = false; return { m, uni }; };
/** Short wind trail: a ribbon that follows the last points. */
export function rastro(cor, n = 18) {
  const g = new THREE.BufferGeometry(), P = new Float32Array(n * 6), A = new Float32Array(n * 2), I = []; for (let i = 0; i < n - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aA', new THREE.BufferAttribute(A, 1)); const U = new Float32Array(n * 2); for (let i = 0; i < n; i++) { U[i * 2] = -1; U[i * 2 + 1] = 1; } g.setAttribute('aU', new THREE.BufferAttribute(U, 1)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(cor).lerp(new THREE.Color(0xffffff), 0.45) } }, vertexShader: 'attribute float aA,aU; varying float a,w; void main(){ a=aA; w=aU; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float a,w; uniform vec3 c; void main(){ float l=abs(w); float k=smoothstep(1.,.7,l); vec3 q=mix(c,vec3(1.),smoothstep(.55,.0,abs(l-.45))); gl_FragColor=vec4(q,a*k*.75);\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.renderOrder = 1;
  const L = []; return { m, limpa() { L.length = 0; },
    passo(x, y, z, forca) { L.unshift([x, y, z, forca]); if (L.length > n) L.pop(); for (let i = 0; i < n; i++) { const p = L[Math.min(i, L.length - 1)], q = L[Math.min(i + 1, L.length - 1)], o = L[Math.max(0, Math.min(i, L.length - 1) - 1)]; let dx = o[0] - q[0], dz = o[2] - q[2]; const l = Math.hypot(dx, dz) || 1, t = i / (n - 1), w = 0.66 * (1 - t * 0.75); dx *= w / l; dz *= w / l; P.set([p[0] - dz, p[1], p[2] + dx, p[0] + dz, p[1], p[2] - dx], i * 6); A[i * 2] = A[i * 2 + 1] = i ? p[3] * (1 - t) : 0; } g.attributes.position.needsUpdate = g.attributes.aA.needsUpdate = true; } };
}
export { V, PAL, WHO };
