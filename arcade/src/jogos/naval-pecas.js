// naval-pecas.js: shapes and materials of the naval battle: boats, cannon, buoys, bomb, water. No rules, no animation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { soft, puff, tube, V, PAL, WHO } from '../kit.js';
import { malhas } from './naval-malhas.js';

const TAU = Math.PI * 2;
/** kit's vinyl plus our own GLSL: `decl` goes to the top, `corpo` may change diffuseColor (vO = position in the object). */
export function vinil(cor, { decl = '', corpo = '', normal = '', uni = {}, vert = '', vertDecl = '', ...o } = {}) {
  const m = soft(cor, o), antes = m.onBeforeCompile, chave = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    antes(s, r); Object.assign(s.uniforms, uni);
    s.vertexShader = vertDecl + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert);
    s.fragmentShader = s.fragmentShader.replace('float hh(vec3 p)', decl + '\nfloat hh(vec3 p)').replace('#include <color_fragment>', '#include <color_fragment>\n{' + corpo + '}').replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\n' + normal);
  };
  m.customProgramCacheKey = () => chave + decl + corpo + normal + vert; return m;
}
const hex = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; };
/** One colour per part, all parts in one mesh. */
const parte = (g, c, x = 0, y = 0, z = 0, m = null) => {
  if (m) g.applyMatrix4(m); g.translate(x, y, z); g.deleteAttribute('uv'); const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
};
const junta = (L) => { const g = mergeGeometries(L); L.forEach(x => x.dispose()); return g; };
const colorido = (o = {}) => { const m = soft(0xffffff, o); m.vertexColors = true; return m; };

// ---------------------------------------------------------------- boats: one continuous body each, painted by position. Length along x, bow at +x.
const CASCO = [{ L: 2.72, W: 0.4 }, { L: 1.74, W: 0.39 }]; // same numbers as naval-assar.js
const M = malhas(); // baked by naval-assar.js; every stage gets its own copy
const copia = (nome) => M[nome].clone();
const BRANCO = hex(0xfffaf2), TINTA = hex(PAL.ink), CORAL = hex(PAL.coral), SOL = hex(PAL.sun), CREME = hex(0xffe9c9);
const pinturaCasco = ({ L, W }) => `
  float t=min(1.,abs(vO.x)/${(L / 2).toFixed(3)}), w=${W}*(vO.x>0.?sqrt(max(0.,1.-pow(t,2.1))):sqrt(max(0.,1.-pow(t,7.)))), popa=vO.x>0.?t*t*.13:0.;
  float deck=aa(w*.985-.105-abs(vO.z))*aa(vO.y-.12)*aa(${(L / 2 - 0.12).toFixed(3)}-abs(vO.x)); vec3 k=diffuseColor.rgb;
  k=mix(k,${BRANCO},aa(.05-abs(vO.y-.075-popa*.8))*(1.-deck)); k=mix(k,${CREME}*(.94+.06*aa(sin(vO.z*48.))),deck);`;
const PINTURA = [
  pinturaCasco(CASCO[0]) + `
  float cab=aa(.215-abs(vO.z))*aa(.635-abs(vO.x+.3)); k=mix(k,${BRANCO},cab*aa(vO.y-.185));
  float ch=max(aa(.19-length(vec2(vO.x+.6,vO.z))),aa(.19-length(vec2(vO.x+.1,vO.z))))*aa(vO.y-.545); k=mix(k,mix(${CORAL},${BRANCO},aa(.055-abs(vO.y-.78))),ch);
  float topo=min(length(vec2(vO.x+.62,vO.z)),length(vec2(vO.x+.12,vO.z))); k=mix(k,${TINTA},aa(.075-topo)*aa(vO.y-.94));
  k=mix(k,${SOL},aa(.15-max(abs(vO.x-.66),abs(vO.z)))*aa(vO.y-.2)); diffuseColor.rgb=k;`,
  pinturaCasco(CASCO[1]) + `
  float cab=aa(.25-abs(vO.z))*aa(.27-abs(vO.x-.12)); k=mix(k,${BRANCO},cab*aa(vO.y-.185)); k=mix(k,${CORAL},cab*aa(vO.y-.6));
  k=mix(k,${TINTA},cab*aa(.075-abs(vO.y-.48))*max(aa(.12-abs(vO.z))*step(.12,vO.x-.12),aa(.12-abs(vO.x-.12))*step(.15,abs(vO.z))));
  float ch=aa(.21-length(vec2(vO.x+.38,vO.z)))*aa(vO.y-.21); k=mix(k,mix(${SOL},${BRANCO},aa(.05-abs(vO.y-.6))),ch); k=mix(k,${TINTA},aa(.085-length(vec2(vO.x+.4,vO.z)))*aa(vO.y-.78)); diffuseColor.rgb=k;`,
  `vec3 k=diffuseColor.rgb; k=mix(k,${BRANCO},aa(.045-abs(abs(vO.x+.02)-.47))); k=mix(k,${BRANCO},aa(vO.x-.7));
  k=mix(k,${SOL},aa(vO.y-.43)*aa(.3-abs(vO.x-.05))); k=mix(k,${TINTA},aa(vO.x-.185)*aa(vO.y-.78)); k=mix(k,${SOL},aa(-.66-vO.x)*max(aa(abs(vO.z)-.2),aa(vO.y-.3)));
  k=mix(k,${TINTA},aa(.065-length(vec2(abs(vO.x-.22)-.1,vO.y-.17)))*step(.2,abs(vO.z))); diffuseColor.rgb=k;`,
];
export const ALTURA = [[0.55, 0.6, 0.3], [0.5, 0.5], [0.42, 0.42]]; // top of each ship over each of its cells: where the bandage goes
/** apaga: 0..1, how much the boat fades into the water (sunk ships on the radar). */
export const barco = (i, w) => { const apaga = { value: 0 }, m = new THREE.Mesh(copia(['vapor', 'rebocador', 'submarino'][i]), vinil(WHO[w].c, { uni: { apaga }, decl: 'uniform float apaga;', corpo: PINTURA[i] + `diffuseColor.rgb=mix(diffuseColor.rgb,${hex(0x9cc4f5)},apaga);`, sss: 0.26 })); m.userData.apaga = apaga; m.castShadow = m.receiveShadow = true; return m; };

// ---------------------------------------------------------------- head of a mascot inside a life ring: a hit on the radar
export function boia(w) {
  const cor = WHO[w].c, S = () => new THREE.SphereGeometry(1, 14, 10), olha = new THREE.Matrix4().makeRotationX(-0.62), L = [parte(copia(WHO[w].ear), cor, 0, 0.16, 0, olha)];
  for (const s of [-1, 1]) { L.push(parte(S().scale(0.075, 0.115, 0.05).translate(s * 0.17, 0.02, 0.4), PAL.ink, 0, 0.16, 0, olha), parte(S().scale(0.026, 0.034, 0.02).translate(s * 0.17 + 0.03, 0.065, 0.446), 0xffffff, 0, 0.16, 0, olha)); }
  const anel = new THREE.TorusGeometry(0.56, 0.17, 12, 40).rotateX(Math.PI / 2), a = parte(anel, 0xffffff), c = a.attributes.color, p = a.attributes.position, k = new THREE.Color(cor);
  for (let i = 0; i < p.count; i++) if (Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 4 + 0.4) > 0.55) k.toArray(c.array, i * 3);
  L.push(a); return junta(L);
}
export const matBoia = () => colorido({ sss: 0.42, rim: 0.3 });

// ---------------------------------------------------------------- bandage, bomb, cannon, swim ring
export const curativo = () => { const L = []; for (const r of [0.6, 0.6 + Math.PI / 2]) { const m = new THREE.Matrix4().makeRotationY(r); L.push(parte(puff(0.74, 0.1, 0.25, 0.05, 4), r < 1 ? 0xf08a4b : 0xffa768, 0, r < 1 ? 0 : 0.035, 0, m)); } L.push(parte(puff(0.25, 0.1, 0.25, 0.045, 3), 0xffffff, 0, 0.06, 0, new THREE.Matrix4().makeRotationY(0.6))); return junta(L); };
export const matCurativo = () => colorido({ clearcoat: 0.2, sss: 0.4 });
export const bomba = (w) => {
  const G = new THREE.Group(), b = new THREE.Mesh(new THREE.SphereGeometry(0.36, 28, 20), vinil(WHO[w].c, { fin: 'goma', sss: 0.4, corpo: `float a=atan(vO.z,vO.x); diffuseColor.rgb=mix(diffuseColor.rgb,${BRANCO},max(aa(sin(a*4.)),aa(abs(vO.y)-.31)));` })), t = new THREE.Mesh(junta([parte(new THREE.CylinderGeometry(0.09, 0.12, 0.12, 16), PAL.sun, 0, 0.38, 0), parte(new THREE.SphereGeometry(0.075, 12, 8), PAL.coral, 0, 0.47, 0)]), colorido()); G.add(b, t); return G;
};
export function canhao(w) {
  const G = new THREE.Group(), tubo = new THREE.Group(), pt = (a) => a.map(([x, y]) => new THREE.Vector2(x, y));
  const curva = new THREE.SplineCurve(pt([[0.01, -0.52], [0.3, -0.45], [0.5, -0.2], [0.53, 0.05], [0.45, 0.4], [0.42, 0.75], [0.46, 1.02], [0.53, 1.16], [0.47, 1.25], [0.37, 1.2], [0.35, 0.95], [0.34, 0.6]])).getPoints(56);
  const corpo = new THREE.Mesh(new THREE.LatheGeometry(curva, 40), vinil(WHO[w].c, { corpo: `float r=length(vO.xz); vec3 k=diffuseColor.rgb; k=mix(k,${BRANCO},aa(.085-abs(vO.y-.36))+aa(.085-abs(vO.y-.72))); k=mix(k,${SOL},aa(vO.y-1.01)); k=mix(k,${TINTA},aa(.385-r)*step(.3,vO.y)); diffuseColor.rgb=k;` })); corpo.material.side = THREE.DoubleSide;
  const botao = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12).translate(0, -0.6, 0), soft(PAL.sun)); tubo.add(corpo, botao); tubo.position.y = 0.62; G.add(tubo);
  const L = []; for (const s of [-1, 1]) { const m = new THREE.Matrix4().makeRotationY(Math.PI / 2); L.push(parte(new THREE.TorusGeometry(0.34, 0.15, 14, 36), PAL.violet, s * 0.6, 0.48, 0, m), parte(new THREE.SphereGeometry(0.2, 18, 12).scale(0.7, 1, 1), PAL.sun, s * 0.62, 0.48, 0)); } L.push(parte(puff(1.1, 0.22, 0.24, 0.1, 5), PAL.violet, 0, 0.48, 0)); G.add(new THREE.Mesh(junta(L), colorido()));
  G.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return { G, tubo, boca: V(0, 1.25, 0) };
}
export const bote = () => { const g = new THREE.TorusGeometry(0.72, 0.24, 16, 48).rotateX(Math.PI / 2), m = new THREE.Mesh(g, vinil(0xffffff, { corpo: `diffuseColor.rgb=mix(diffuseColor.rgb,${CORAL},aa(sin(atan(vO.z,vO.x)*5.)));` })); m.castShadow = true; return m; };

// ---------------------------------------------------------------- pool: two rings of vinyl and the water with its 6 x 6 tiles
export function piscina({ aro, base, funda, clara, meia: H = 3.17 }) {
  const G = new THREE.Group(), r = 0.42, p = new THREE.CurvePath(), a = H - r, q = [[a, -H, H, -a], [H, a, a, H], [-a, H, -H, a], [-H, -a, -a, -H]], canto = [[H, -H], [H, H], [-H, H], [-H, -H]];
  p.add(new THREE.LineCurve3(V(0, 0, -H), V(a, 0, -H))); q.forEach(([x0, z0, x1, z1], i) => { p.add(new THREE.QuadraticBezierCurve3(V(x0, 0, z0), V(canto[i][0], 0, canto[i][1]), V(x1, 0, z1))); const n = q[(i + 1) % 4]; p.add(new THREE.LineCurve3(V(x1, 0, z1), i < 3 ? V(n[0], 0, n[1]) : V(0, 0, -H))); });
  const volta = (raio) => { const g = tube(p, () => raio, 220, 18), u = g.attributes.uv, L = p.getLength(), f = new Float32Array(u.count); for (let i = 0; i < u.count; i++) f[i] = u.getX(i) / L; g.setAttribute('aL', new THREE.BufferAttribute(f, 1)); return g; };
  const uAro = { uT: { value: 0 }, uC: { value: new THREE.Color(PAL.sun) }, uO: { value: 0 } };
  const mA = vinil(aro, { uni: uAro, vertDecl: 'attribute float aL; varying float vL;', vert: 'vL = aL;', decl: 'varying float vL; uniform float uT,uO; uniform vec3 uC;', corpo: `float l=vL*28.; vec3 k=diffuseColor.rgb; float tr=aa(.09-abs(fract(l)-.5)); k=mix(k,${BRANCO},tr); float on=aa(uT-vL); k=mix(k,mix(uC,vec3(1.),tr*.75),on*uO); k=mix(k,k*.42,(1.-on)*uO); diffuseColor.rgb=k;` });
  const alto = new THREE.Mesh(volta(0.21), mA), baixo = new THREE.Mesh(volta(0.27), soft(base)); alto.position.y = 0.14; baixo.position.y = -0.3; baixo.scale.set(1.035, 1, 1.035); for (const m of [alto, baixo]) m.castShadow = m.receiveShadow = true;
  // cells: r = already known everywhere (foam), g = highlight, b = red mark (I was hit), a = ripple age. dots: water answers by opponent.
  const mk = () => { const t = new THREE.DataTexture(new Uint8Array(144), 6, 6); t.needsUpdate = true; return t; }, uni = { uS: { value: mk() }, uD: { value: mk() }, tempo: { value: 0 }, viva: { value: 1 }, uP: { value: [new THREE.Vector3(9, 9, 0), new THREE.Vector3(9, 9, 0), new THREE.Vector3(9, 9, 0)] }, uK: { value: [0, 1, 2].map(() => new THREE.Color(0xffffff)) }, uMira: { value: new THREE.Vector4(0, 0, 1, 0) }, cl: { value: new THREE.Color(clara) } };
  const agua = new THREE.Mesh(new THREE.PlaneGeometry(H * 2, H * 2).rotateX(-Math.PI / 2), vinil(funda, {
    roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, sheen: 0, sss: 0.34, rim: 0.1, uni,
    decl: `uniform sampler2D uS,uD; uniform float tempo,viva; uniform vec3 uP[3],uK[3],cl; uniform vec4 uMira;
      float teia(vec2 q){ vec2 p=q-250., i=p; float c=1.; for(int n=0;n<4;n++){ float t=tempo*.55*(1.-3.5/float(n+1)); i=p+vec2(cos(t-i.x)+sin(t+i.y),sin(t-i.y)+cos(t+i.x)); c+=1./length(vec2(p.x/(sin(i.x+t)*200.),p.y/(cos(i.y+t)*200.))); } return clamp(pow(abs(1.17-pow(c/4.,1.4)),8.),0.,1.); }
      float onda(vec2 p){ return sin(p.x*3.1+tempo*1.3)*.5+sin(p.y*3.7-tempo*1.1)*.5+sin((p.x+p.y)*5.3+tempo*1.9)*.3; }
      float quadro(vec2 f,float m,float r){ vec2 q=abs(f)-m+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }`,
    corpo: `vec2 g=vO.xz+3., n=floor(g), f=fract(g)-.5; float den=step(0.,n.x)*step(0.,n.y)*step(n.x,5.)*step(n.y,5.); vec4 e=texture2D(uS,(n+.5)/6.)*den; vec4 d=texture2D(uD,(n+.5)/6.)*den;
      float xad=mod(n.x+n.y,2.), q=quadro(f,.455,.13), sobe=onda(vO.xz)*.5+.5;
      vec3 k=mix(diffuseColor.rgb,cl,.10+.16*xad+.14*sobe); k=mix(k,cl*1.12,e.g*(.62+.3*sin(tempo*4.)));
      vec3 esp=vec3(.82,.95,1.); float bolha=aa(.05-abs(length(f)-.2)); float furo=aa(.075-length(f));
      k=mix(k,esp,e.r*.8*aa(-q)); k=mix(k,mix(diffuseColor.rgb,cl,.5),e.r*max(bolha,furo)*(1.-e.b)*(1.-d.a)*.75);
      k=mix(k,vec3(1.,.42,.40),e.b*aa(-q)*.9);
      float linha=1.-aa(-q); k=mix(k,mix(cl,vec3(1.),.55),linha*.55*den);
      if(d.r+d.g+d.b>.01){ for(int i=0;i<3;i++){ float o=i==0?d.r:i==1?d.g:d.b; float l=length(f-uP[i].xy), v=o*(1.-e.r); k=mix(k,vec3(1.),v*aa(uP[i].z*o-l)); k=mix(k,uK[i],v*aa(uP[i].z*o*.68-l)); } }
      k+=teia(vO.xz*2.7+3.)*vec3(.62,.9,1.)*.26*(1.-e.r*.6);
      float raio=(1.-e.a)*.95; k=mix(k,vec3(1.),step(.004,e.a)*aa(.07*e.a+.015-abs(length(f)-raio*.5))*e.a);
      float borda=max(abs(vO.x),abs(vO.z)); k*=1.-.30*smoothstep(2.8,3.1,borda);
      vec2 mq=abs(g-uMira.xy)-vec2(uMira.z*.5,.5)+.17; float dm=length(max(mq,0.))+min(max(mq.x,mq.y),0.)-.17, cruz=max(step(abs(g.y-uMira.y),.5),step(abs(g.x-uMira.x),uMira.z*.5))*den;
      k=mix(k,vec3(.42,.93,1.),uMira.w*cruz*aa(-q)*.62); k=mix(k,vec3(1.),uMira.w*(.5*aa(-dm)+.5*aa(.055-abs(dm+.05)))); k=mix(k,k*vec3(.60,.66,.86),1.-viva); diffuseColor.rgb=k;`,
    normal: `{ vec2 p=vO.xz; float h0=onda(p), hx=onda(p+vec2(.02,0.))-h0, hz=onda(p+vec2(0.,.02))-h0; vec3 w=normalize(vec3(-hx*3.2,1.,-hz*3.2)); vec3 vw=normalize((viewMatrix*vec4(w,0.)).xyz); normal=normalize(mix(normal,vw,.55)); clearcoatNormal=vw; }`,
  })); agua.position.y = -0.02; agua.receiveShadow = true;
  G.add(baixo, agua, alto); return { G, agua, alto, uni, uAro };
}
export { TAU, junta, parte, colorido, hex };
