// sinuca-mesa.js: everything that is drawn in the pool game: inflatable table, balls, cue, aim, particles. Knows nothing about turns or network.
import { soft, gloss, puff, tube, mesh, PAL, WHO, V } from '../kit.js';
import { RB, CAN } from './sinuca-fisica.js';
const TAU = Math.PI * 2, RF = 0.57, VFLAT = 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', VINST = 'varying vec2 u; varying vec3 cor; void main(){ u=uv*2.-1.; cor=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }';

// The ear symbol of each player: a head seen from the front, big enough to read on a 30 px ball.
function simbolo(ear, T = 256) {
  const c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d'), e = (x, y, a, b = a, r = 0) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, TAU); g.fill(); }; g.fillStyle = '#fff'; g.fillRect(0, 0, T, T); g.scale(T / 100, T / 100); g.fillStyle = '#2b1255';
  if (ear === 'urso') { e(50, 57, 29, 26); e(25, 32, 13.5); e(75, 32, 13.5); }
  if (ear === 'coelho') { e(50, 68, 25, 21); e(38, 32, 8.5, 24, -0.14); e(63, 32, 8.5, 24, 0.2); }
  if (ear === 'chifre') { e(50, 63, 28, 23); for (const [x, w, t, dx] of [[30, 11, 15, -8], [70, 11, 15, 8], [50, 9, 22, 0]]) { g.beginPath(); g.moveTo(x - w, 52); g.quadraticCurveTo(x - w * 0.4 + dx * 0.5, 34, x + dx, t); g.quadraticCurveTo(x + w * 0.6 + dx * 0.6, 34, x + w, 52); g.fill(); } }
  if (ear === 'broto') { e(50, 73, 23, 18); g.fillRect(46.5, 38, 7, 24); e(31, 32, 20, 11.5, 0.42); e(69, 32, 20, 11.5, -0.42); }
  return g.getImageData(0, 0, T, T).data;
}
// Sphere map without distortion: the symbol is projected on two opposite sides; the white ball gets dots so its roll is visible.
function pele(THREE, cor, ear) {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#' + new THREE.Color(cor).getHexString(); g.fillRect(0, 0, W, H); const im = g.getImageData(0, 0, W, H), d = im.data, s = ear && simbolo(ear), A = 0.86, eixos = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (let j = 0; j < H; j++) { const th = (j + 0.5) / H * Math.PI, st = Math.sin(th), y = Math.cos(th); if (ear && Math.abs(y) > 0.8) continue;
    for (let i = 0; i < W; i++) { const ph = (i + 0.5) / W * TAU, x = -Math.cos(ph) * st, z = Math.sin(ph) * st, o = (j * W + i) * 4;
      if (ear) { const a = Math.acos(Math.min(1, Math.abs(z))) / A; if (a > 1.03) continue; const l = Math.hypot(x, y) || 1, px = (z > 0 ? x : -x) / l * a, py = -y / l * a, k = a < 0.97 ? 1 : (1.03 - a) / 0.06, q = ((Math.min(255, Math.max(0, (py * 0.6 + 0.5) * 256)) | 0) * 256 + (Math.min(255, Math.max(0, (px * 0.6 + 0.5) * 256)) | 0)) * 4; for (let t = 0; t < 3; t++) d[o + t] += (s[q + t] - d[o + t]) * k; }
      else { let m = -1; for (const e of eixos) m = Math.max(m, e[0] * x + e[1] * y + e[2] * z); const k = Math.min(1, Math.max(0, (m - 0.968) / 0.008)); d[o] += (255 - d[o]) * k; d[o + 1] += (122 - d[o + 1]) * k; d[o + 2] += (176 - d[o + 2]) * k; } } }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function montar({ THREE, palco, M, dono, jogadores, EL }) {
  const G = palco.grupo, { X, Z } = M, deitar = (g) => g.rotateX(-Math.PI / 2), D = new THREE.Object3D(), cor = new THREE.Color(), add = (o) => { G.add(o); return o; }, plano = (m, w, h, y) => { const o = add(mesh(deitar(new THREE.PlaneGeometry(w, h)), m, 0, y, 0)); o.castShadow = o.receiveShadow = false; return o; };
  const ret = (a, b, r) => { const s = new THREE.Shape(); s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5); return s; };
  // Outline of the table: straight sides that swell around each pocket. e = distance beyond the cushion line, r = radius around the pockets.
  const contorno = (e, r, furo) => { const s = new THREE.Shape(), xm = M.furos.find(f => !f.z && f.x > 0).x, xc = X + 0.12, zc = Z + 0.12, am = Math.acos((X + e - xm) / r), ac = Math.acos((e - 0.12) / r), H = Math.PI / 2; s.absarc(xm, 0, r, -am, am); s.absarc(xc, zc, r, -ac, H + ac); s.absarc(-xc, zc, r, H - ac, 2 * H + ac); s.absarc(-xm, 0, r, 2 * H - am, 2 * H + am); s.absarc(-xc, -zc, r, 2 * H - ac, 3 * H + ac); s.absarc(xc, -zc, r, 3 * H - ac, 4 * H + ac); s.closePath(); for (const f of M.furos) { const p = new THREE.Path(); p.absarc(f.x, -f.z, furo, 0, TAU, true); s.holes.push(p); } return s; };
  // ---- floor mat, body, cloth
  const chaoY = -0.8, tap = new THREE.ExtrudeGeometry(ret(X + 2.35, Z + 2.35, 2.1), { depth: 0.4, bevelSize: 0.32, bevelThickness: 0.3, bevelSegments: 8, curveSegments: 20 }); deitar(tap); tap.translate(0, chaoY - 0.7, 0); add(mesh(tap, soft(0xd9c6ff, { c2: 0xf3eaff, pat: 'aa(sin((vO.x+vO.z)*2.6))*.7', sss: 0.2, clearcoat: 0, sheen: 0 }))).renderOrder = 3; // big surfaces are drawn last, front to back: no hidden pixel is shaded
  const corpo = new THREE.ExtrudeGeometry(contorno(0.6, 0.86, RF + 0.2), { depth: 0.5, bevelSize: 0.2, bevelThickness: 0.2, bevelSegments: 7, curveSegments: 28 }); deitar(corpo); corpo.translate(0, -0.76, 0); add(mesh(corpo, soft(PAL.violet))).renderOrder = 2;
  const pano = deitar(new THREE.ShapeGeometry(contorno(0.6, 0.74, RF), 36)); const mp = add(mesh(pano, soft(PAL.mint, { fin: 'pelucia', sss: 0.24, rim: 0.1, c2: 0x34e0b0, pat: 'aa(sin((vO.x-vO.z)*3.4))*.6' }))); mp.castShadow = false; mp.renderOrder = 1;
  // painted contact shade under the rails and rings, so nothing floats
  const sombraMesa = plano(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { m: { value: new THREE.Vector2(X, Z) }, f: { value: M.furos.map(f => new THREE.Vector2(f.x, f.z)) } }, vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 p; uniform vec2 m,f[6]; void main(){ vec2 q=m-abs(p); float d=min(q.x,q.y), a=.42*exp(-max(d,0.)*5.5); for(int i=0;i<6;i++){ float r=length(p-f[i]); if(r<.58) discard; a=max(a,.5*exp(-max(r-.86,0.)*6.)); } gl_FragColor=vec4(.0,.27,.33,a); }' }), X * 2 + 0.7, Z * 2 + 0.7, 0.006); sombraMesa.renderOrder = 1;
  // ---- pockets
  const gT = new THREE.TorusGeometry(0.72, 0.185, 14, 48); gT.rotateX(Math.PI / 2); const mT = soft(PAL.sun, { c2: 0xfff0a8, pat: 'aa(sin(atan(vO.z,vO.x)*6.)-.72)*.8' }), gC = new THREE.CylinderGeometry(RF, 0.46, 0.78, 40, 6, true), pC = gC.attributes.position, cc = []; for (let i = 0; i < pC.count; i++) { cor.set(0x7b3fc4).lerp(new THREE.Color(0x1d0636), Math.min(1, (0.39 - pC.getY(i)) * 1.7)); cc.push(cor.r, cor.g, cor.b); } gC.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
  const mC = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }), mF = new THREE.MeshBasicMaterial({ color: 0x1d0636 }), gF = deitar(new THREE.CircleGeometry(0.5, 32)), furos = M.furos.map(f => { const a = add(mesh(gT, mT, f.x, 0.01, f.z)), c = add(mesh(gC, mC, f.x, -0.39, f.z)), d = add(mesh(gF, mF, f.x, -0.77, f.z)); c.castShadow = c.receiveShadow = d.castShadow = d.receiveShadow = false; return { ...f, a, s: 1, v: 0 }; });
  // ---- rails: a hit dents the vinyl where the ball touched, then it wobbles
  const botoes = [], trilhos = M.tabelas.map((t) => {
    const ho = t.az === t.bz, L = (ho ? t.bx - t.ax : t.bz - t.az) + CAN * 2, g = puff(L, 0.8, CAN * 2, 0.35, 10, 0.035), u = { uB: { value: new THREE.Vector2() } }, m = soft(PAL.pink, { c2: 0xffd3e6, pat: `aa(.055-abs(abs(vO.x)-${(L / 2 - 0.52).toFixed(3)}))` }), o = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => { o(s, r); Object.assign(s.uniforms, u); s.vertexShader = 'uniform vec2 uB;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float e=exp(-(position.x-uB.x)*(position.x-uB.x)*1.5)*uB.y; transformed.z-=e*smoothstep(-.42,.3,position.z); transformed.y+=e*.45*smoothstep(-.1,.4,position.y); }'); }; m.customProgramCacheKey = () => key + 'dente';
    const o3 = add(mesh(g, m, (t.ax + t.bx) / 2, 0.2, (t.az + t.bz) / 2)); o3.rotation.y = ho ? (t.az < 0 ? 0 : Math.PI) : t.ax < 0 ? Math.PI / 2 : -Math.PI / 2; const n = Math.round(L / 1.45); for (let i = 1; i < n; i++) { const p = (i / n - 0.5) * L; botoes.push([ho ? p : t.ax, ho ? t.az : (t.az + t.bz) / 2 + p]); } return { o3, u, ho, t, a: 0, v: 0 };
  });
  const mb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.095, 12, 8), gloss(0xffffff), botoes.length); botoes.forEach(([x, z], i) => { D.position.set(x, 0.62, z); D.updateMatrix(); mb.setMatrixAt(i, D.matrix); }); mb.castShadow = false; add(mb);
  // ---- balls
  const gB = new THREE.SphereGeometry(RB, 32, 22), /* the sprout's mint would vanish on the mint cloth: its balls are a deeper green */ pel = jogadores.map(c => pele(THREE, c.w === 'broto' ? 0x12b083 : WHO[c.w].c, WHO[c.w].ear)), mats = pel.map(t => soft(0xffffff, { fin: 'goma', map: t, sss: 0.3, rim: 0.22 })), mW = soft(0xffffff, { fin: 'goma', map: pele(THREE, 0xffffff), sss: 0.35, rim: 0.2 }), qA = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -EL * Math.PI / 180), qB = qA.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI));
  const bolas = dono.map((k, i) => { const o = add(mesh(gB, k < 0 ? mW : mats[k])); o.matrixAutoUpdate = false; return { i, k, o, x: 0, y: 0, z: 0, lx: 0, lz: 0, q: (i % 2 ? qA : qB).clone(), amassa: 0, va: 0, nx: 1, nz: 0, parada: 1, cai: null, on: true, pulo: 0, escala: 1 }; });
  const N = bolas.length, gP = deitar(new THREE.PlaneGeometry(1, 1)), inst = (n, frag, y, ordem) => { const o = new THREE.InstancedMesh(gP.clone(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: VINST, fragmentShader: frag }), n); o.setColorAt(0, cor.set(0)); o.frustumCulled = false; o.renderOrder = ordem; add(o); o.position.y = y; return o; };
  const contato = inst(N, 'varying vec2 u; varying vec3 cor; void main(){ gl_FragColor=vec4(.0,.22,.30,cor.r*pow(max(0.,1.-length(u)),1.4)); }', 0.012, 2), halo = inst(N, 'varying vec2 u; varying vec3 cor; void main(){ float r=length(u), a=smoothstep(.62,.7,r)*smoothstep(.98,.86,r); gl_FragColor=vec4(1.,1.,1.,a*cor.r); }', 0.014, 2);
  // ---- aim: dots, ghost ball, direction of the ball that will be hit
  const pontos = inst(64, 'varying vec2 u; varying vec3 cor; void main(){ float r=length(u); gl_FragColor=vec4(1.,1.,1.,cor.r*smoothstep(1.,.86,r)); }', 0.02, 4), fant = add(new THREE.Mesh(new THREE.SphereGeometry(RB, 32, 20), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying float f; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); f=1.-abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz))); gl_Position=projectionMatrix*p; }', fragmentShader: 'varying float f; void main(){ gl_FragColor=vec4(1.,1.,1.,.3+.7*smoothstep(.5,.85,f)); }' }))); fant.visible = false; fant.renderOrder = 5;
  const anel = plano(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 1 }, c: { value: new THREE.Color() }, o: { value: 0 } }, vertexShader: VFLAT, fragmentShader: 'varying vec2 u; uniform float k,o; uniform vec3 c; void main(){ float r=length(u), w=fwidth(r)*1.2, a=smoothstep(.70-w,.70,r)*smoothstep(.99,.99-w,r); float g=atan(u.x,u.y)/6.28318+.5, on=smoothstep(k+.004,k-.004,g); vec3 q=mix(vec3(1.),c,smoothstep(.76-w,.76,r)*smoothstep(.93,.93-w,r)); gl_FragColor=vec4(q,a*o*mix(.22,1.,on));\n#include <colorspace_fragment>\n}' }), 1.72, 1.72, 0.018); anel.renderOrder = 3;
  const zona = plano(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { o: { value: 0 }, t: { value: 0 }, m: { value: new THREE.Vector2(X - 0.16, (Z - M.cozinha) / 2 + 0.1) } }, vertexShader: VFLAT, fragmentShader: 'varying vec2 u; uniform float o,t; uniform vec2 m; void main(){ vec2 p=u*m, q=abs(p)-m+1.; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-1., w=fwidth(d); float b=smoothstep(-.1-w,-.1,d)*smoothstep(-.02+w,-.02,d), l=abs(q.x)>abs(q.y)?p.y:p.x; b*=smoothstep(-.1,.1,sin((p.x+p.y)*9.-t*3.)); gl_FragColor=vec4(1.,1.,1.,o*(b*.9+step(d,-.1)*.13)); }' }), (X - 0.16) * 2, Z - M.cozinha + 0.2, 0.01); zona.position.z = (M.cozinha + Z) / 2 - 0.05; zona.renderOrder = 1;
  // ---- cue: candy cane whose stripes light up with the power
  const LT = 4.5, taco = add(new THREE.Group()), uT = { uF: { value: 0 } }, mTa = soft(0xffffff, { c2: PAL.coral, sss: 0.4, pat: `aa(sin(vO.z*5.2+atan(vO.y,vO.x)*2.))*mix(.42,1.,aa(uF*${LT}-vO.z))*step(.34,vO.z)*step(vO.z,${LT - 0.3})` }), oT = mTa.onBeforeCompile, kT = mTa.customProgramCacheKey(); let cT = null;
  mTa.onBeforeCompile = (s, r) => { oT(s, r); Object.assign(s.uniforms, uT); cT = s.uniforms.c2; s.fragmentShader = 'uniform float uF;\n' + s.fragmentShader; }; mTa.customProgramCacheKey = () => kT + 'taco';
  const gTa = tube(new THREE.LineCurve3(V(0, 0, 0), V(0, 0, LT)), (t) => (0.1 + t * 0.13) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 44)), 0.5) * (t < 0.05 ? 0.94 : 1), 64, 18), hTa = mesh(gTa, mTa); taco.add(hTa); taco.visible = false;
  // ---- confetti
  const NP = 90, gPa = puff(0.2, 0.09, 0.15, 0.045, 3), conf = new THREE.InstancedMesh(gPa, soft(0xffffff, { sss: 0.5 }), NP), pa = Array.from({ length: NP }, () => ({ v: 0 })); conf.frustumCulled = false; conf.castShadow = conf.receiveShadow = false; for (let i = 0; i < NP; i++) { D.scale.setScalar(0); D.updateMatrix(); conf.setMatrixAt(i, D.matrix); conf.setColorAt(i, cor.set(0xffffff)); } add(conf); let ip = 0;

  const eixo = V(0, 0, 0), dq = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), v1 = V(0, 0, 0), um = V(1, 1, 1);
  const R = {
    bolas, furos, chaoY, taco, LT, halo, zona, anel, fant,
    bater(i, nx, nz, v) { const b = bolas[i]; b.nx = nx; b.nz = nz; b.va -= Math.min(7, v * 0.6); },
    dente(s, x, z, v) { const t = trilhos[s]; v1.set(x, 0, z); t.o3.updateMatrixWorld(); m1.copy(t.o3.matrix).invert(); v1.applyMatrix4(m1); t.u.uB.value.x = v1.x; t.v += Math.min(6.5, v * 0.42 + 0.6); },
    engole(f, v = 1) { furos[f].v += 7 + Math.min(4, v * 0.4); },
    festim(x, y, z, c, n, forca = 1) { for (let k = 0; k < n; k++) { const p = pa[ip = (ip + 1) % NP], a = Math.random() * TAU, s = (0.8 + Math.random() * 2.2) * forca; Object.assign(p, { v: 1, x, y, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: (4 + Math.random() * 3.5) * forca, a: Math.random() * 6, b: Math.random() * 6, wa: (Math.random() - 0.5) * 14, wb: (Math.random() - 0.5) * 14 }); conf.setColorAt(ip, cor.set(k % 4 ? c : 0xffffff)); } conf.instanceColor.needsUpdate = true; },
    // Aim of the player: from (x, z) along (dx, dz), g = mirar(), op 0..1
    linha(x, z, g, dx, dz, t, op, f = 0) {
      let n = 0; const pt = (px, pz, r, o) => { if (n >= 64) return; D.position.set(px, 0, pz); D.rotation.set(0, 0, 0); D.scale.set(r * 2, 1, r * 2); D.updateMatrix(); pontos.setMatrixAt(n, D.matrix); pontos.setColorAt(n++, cor.setRGB(o, 0, 0)); };
      if (op > 0.01 && g) {
        const passo = 0.42, d0 = 0.5 + (t * 1.1 % 1) * passo; for (let d = d0; d < g.d - (g.bola ? RB : 0.05); d += passo) pt(x + dx * d, z + dz * d, 0.085 + f * 0.05, op * Math.min(1, (d - 0.4) * 4) * Math.min(1, Math.max(0.15, (g.d - d) * 2.5)));
        if (g.bola) { const l = 0.5 + g.cheio * 1.25; for (let d = RB * 2 + 0.52; d < RB * 2 + 0.52 + l; d += 0.21) pt(g.x + g.nx * d, g.z + g.nz * d, 0.085, op * (1 - (d - RB * 2 - 0.5) / (l + 0.35))); const tx = dx - g.nx * g.cheio, tz = dz - g.nz * g.cheio, tl = Math.hypot(tx, tz); if (tl > 0.15) for (let d = RB + 0.2; d < RB + 0.2 + tl * 0.7; d += 0.2) pt(g.x + tx / tl * d, g.z + tz / tl * d, 0.06, op * 0.7); }
        fant.visible = true; fant.position.set(g.x, RB, g.z); fant.scale.setScalar(op);
      } else fant.visible = false;
      pontos.count = n; pontos.visible = n > 0; if (n) { pontos.instanceMatrix.needsUpdate = true; pontos.instanceColor.needsUpdate = true; }
    },
    corTaco(c) { if (cT) cT.value.set(c); }, forca(f) { uT.uF.value = f; },
    // Rolling, squash, contact shadow, rails, rings, confetti. Positions x, z of the balls are already set by the game.
    quadro(dt, t) {
      for (const f of furos) { f.v += (-240 * (f.s - 1) - 11 * f.v) * dt; f.s = Math.min(1.5, Math.max(0.75, f.s + f.v * dt)); const e = 1 + (f.s - 1) * 0.24; f.a.scale.set(e, 1 + (f.s - 1) * 2.4, e); }
      for (const r of trilhos) { r.v += (-520 * r.a - 13 * r.v) * dt; r.a = Math.min(0.3, Math.max(-0.2, r.a + r.v * dt)); r.u.uB.value.y = r.a; }
      bolas.forEach((b, i) => {
        const dx = b.x - b.lx, dz = b.z - b.lz, d = Math.hypot(dx, dz); b.lx = b.x; b.lz = b.z; b.o.visible = b.on;
        if (d > 1e-5 && d < 1.5) { eixo.set(dz / d, 0, -dx / d); dq.setFromAxisAngle(eixo, d / RB); b.q.premultiply(dq); } b.parada = d > dt * 0.12 ? 0 : b.parada + dt;
        if (b.parada > 0.12 && b.k >= 0 && !b.cai) { const a = Math.abs(b.q.dot(qA)) > Math.abs(b.q.dot(qB)) ? qA : qB; b.q.slerp(a, 1 - Math.exp(-7 * dt)); }
        b.va += (-900 * b.amassa - 20 * b.va) * dt; b.amassa = Math.min(0.2, Math.max(-0.3, b.amassa + b.va * dt));
        let alt = 0; if (!b.cai) for (const f of furos) { const r = Math.hypot(b.x - f.x, b.z - f.z) - 0.72; if (Math.abs(r) < 0.54) alt = Math.max(alt, 0.01 + Math.sqrt(0.297 - r * r) - RB); }
        const y = RB + alt + b.y, s = b.amassa, e = b.escala; m2.makeRotationFromQuaternion(b.q); const ax = 1 + s, ay = 1 - s * 0.6, nx = b.nx, nz = b.nz; // squash along the direction of the hit, whatever the roll
        m1.set(ay + (ax - ay) * nx * nx, 0, (ax - ay) * nx * nz, 0, 0, ay, 0, 0, (ax - ay) * nx * nz, 0, ay + (ax - ay) * nz * nz, 0, 0, 0, 0, 1); b.o.matrix.multiplyMatrices(m1, m2).scale(v1.setScalar(e)).setPosition(b.x, y, b.z);
        const k = b.on && !b.cai ? Math.max(0, 0.85 - (y - RB) * 0.7) : 0; D.rotation.set(0, 0, 0); D.position.set(b.x + 0.05, 0, b.z - 0.02); D.scale.set(1.25 * e, 1, 1.25 * e); D.updateMatrix(); contato.setMatrixAt(i, D.matrix); contato.setColorAt(i, cor.setRGB(k, 0, 0));
        D.position.set(b.x, 0, b.z); D.scale.setScalar(1.12 + 0.06 * Math.sin(t * 4)); D.updateMatrix(); halo.setMatrixAt(i, D.matrix); halo.setColorAt(i, cor.setRGB(b.on && !b.cai ? b.halo || 0 : 0, 0, 0));
      });
      for (const o of [contato, halo]) { o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; }
      let vivo = false; pa.forEach((p, i) => { if (!p.v) return; vivo = true; p.vy -= 13 * dt; const q = Math.exp(-1.6 * dt); p.vx *= q; p.vz *= q; p.vy = Math.max(-3.2, p.vy); p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.wa * dt; p.b += p.wb * dt; if (p.y < -0.6) p.v = 0; D.position.set(p.x, p.y, p.z); D.rotation.set(p.a, p.b, 0); D.scale.setScalar(p.v ? Math.min(1, (p.y + 0.6) * 1.5) : 0); D.updateMatrix(); conf.setMatrixAt(i, D.matrix); }); conf.visible = vivo; if (vivo) conf.instanceMatrix.needsUpdate = true; zona.material.uniforms.t.value = t;
    },
  };
  return R;
}
