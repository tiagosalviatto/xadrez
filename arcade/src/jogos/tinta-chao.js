// tinta-chao.js: the floor of Tinta. One grid (8 cells per unit) is both the score and the picture: each cell keeps its owner
// and the stamp of who passed last (integers only, so every phone gets the same cells in whatever order the messages land).
// The GPU reads the raw cells and turns them into thick wet paint: B-spline contour, rounded lip, wet reflections.
export const CPU = 8, SUB = 4; // cells per unit; stamps per path tick
export const ANG = 256, COS = [], SEN = []; for (let i = 0; i < ANG; i++) { COS.push(Math.round(Math.cos(i / ANG * 2 * Math.PI) * 1024)); SEN.push(Math.round(Math.sin(i / ANG * 2 * Math.PI) * 1024)); }
const FINO = 256 / CPU; // a cell in 1/256 of a unit

export function criarChao(THREE, W, H, cores, luzDir) {
  const nx = W * CPU, nz = H * CPU, tot = nx * nz, dono = new Uint8Array(tot), selo = new Int32Array(tot).fill(-1), conta = [0, 0, 0, 0];
  const A = new Uint8Array(tot * 4), B = new Uint16Array(tot * 4), lo = new Int32Array(nz).fill(1e9), hi = new Int32Array(nz).fill(-1); let sujo = false, tudo = true;
  const tA = new THREE.DataTexture(A, nx, nz, THREE.RGBAFormat), tB = new THREE.DataTexture(B, nx, nz, THREE.RGBAFormat, THREE.HalfFloatType);
  for (const t of [tA, tB]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; } tB.minFilter = tB.magFilter = THREE.LinearFilter; B.fill(THREE.DataUtils.toHalfFloat(-20)); for (let i = 3; i < B.length; i += 4) B[i] = 0;
  tA.onUpdate = () => { tudo = false; };
  function poe(i, j, k, s, meia) { // returns the owner that lost the cell (0 none)
    const c = j * nx + i, o = dono[c]; if (selo[c] > s || (selo[c] === s && o <= k + 1)) return 0;
    selo[c] = s; if (o !== k + 1) { if (o) { conta[o - 1]--; A[c * 4 + o - 1] = 0; } conta[k]++; dono[c] = k + 1; A[c * 4 + k] = 255; } B[c * 4] = meia;
    if (i < lo[j]) lo[j] = i; if (i > hi[j]) hi[j] = i; sujo = true; return o === k + 1 ? 0 : o;
  }
  const roubo = [0, 0, 0, 0];
  // The strip under a roller standing at (x, z) in 1/256 units, heading a (0..255): half length L, radius r.
  function rolo(k, x, z, a, L, r, s, meia) {
    const c = COS[a], n = SEN[a], R = (r * 1024) ** 2, al = L + r, i0 = Math.max(0, Math.floor((x - al) / FINO + nx / 2 - 0.5)), i1 = Math.min(nx - 1, Math.ceil((x + al) / FINO + nx / 2)), j0 = Math.max(0, Math.floor((z - al) / FINO + nz / 2 - 0.5)), j1 = Math.min(nz - 1, Math.ceil((z + al) / FINO + nz / 2));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = (i + 0.5 - nx / 2) * FINO - x, dz = (j + 0.5 - nz / 2) * FINO - z, u = Math.max(0, Math.abs(dx * c - dz * n) - L * 1024), v = dx * n + dz * c; if (u * u + v * v <= R) { const o = poe(i, j, k, s, meia); if (o) roubo[o - 1]++; } }
  }
  const mat = material(THREE, W, H, nx, nz, tA, tB, cores, luzDir), geo = new THREE.PlaneGeometry(W + 0.9, H + 0.9); geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
  return {
    malha: m, conta, roubo, total: tot, nx, nz, dono, rolo,
    disco(k, x, z, r, s, meia) { rolo(k, x, z, 0, 0, r, s, meia); },
    limpa() { dono.fill(0); selo.fill(-1); conta.fill(0); A.fill(0); tudo = sujo = true; },
    envia(seg) { // only what changed goes to the GPU, row by row
      mat.userData.uT.value = seg; if (!sujo) return; sujo = false;
      for (const t of [tA, tB]) { t.clearUpdateRanges(); if (!tudo) for (let j = 0; j < nz; j++) if (hi[j] >= 0) t.addUpdateRange((j * nx + lo[j]) * 4, (hi[j] - lo[j] + 1) * 4); t.needsUpdate = true; }
      lo.fill(1e9); hi.fill(-1);
    },
    solta() { tA.dispose(); tB.dispose(); },
  };
}

function material(THREE, W, H, nx, nz, tA, tB, cores, luzDir) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.04 }), u = { uT: { value: 0 }, uA: { value: tA }, uB: { value: tB }, uC: { value: cores.map(c => new THREE.Color(c)) }, uS: { value: new THREE.Vector2(W, H) }, uL: { value: luzDir } }; m.userData = u;
  while (u.uC.value.length < 4) u.uC.value.push(new THREE.Color(1, 1, 1));
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vP; uniform highp sampler2D uA, uB; uniform float uT; uniform vec3 uC[4]; uniform vec2 uS, uL; const ivec2 GR = ivec2(${nx},${nz});
      float tinta, molhado; vec3 nMundo;
      float pick(vec4 w, int i){ return i==0?w.x:i==1?w.y:i==2?w.z:w.w; }`)
      .replace('#include <map_fragment>', `
      {
        vec2 p = vP, o = vec2(sin(p.y*4.7+sin(p.x*3.1)*1.2), sin(p.x*4.3+sin(p.y*2.7)*1.3+1.))*.052 + vec2(sin(p.y*11.3+p.x*3.), sin(p.x*10.1-p.y*4.))*.014;
        vec2 g = ((p+o)/uS+.5)*vec2(GR)-.5, f = fract(g), h = 1.-f; ivec2 b = ivec2(floor(g))-1;
        vec4 X = vec4(h.x*h.x*h.x, (3.*f.x-6.)*f.x*f.x+4., ((-3.*f.x+3.)*f.x+3.)*f.x+1., f.x*f.x*f.x)/6., Y = vec4(h.y*h.y*h.y, (3.*f.y-6.)*f.y*f.y+4., ((-3.*f.y+3.)*f.y+3.)*f.y+1., f.y*f.y*f.y)/6.;
        vec4 DX = vec4(-h.x*h.x, (3.*f.x-4.)*f.x, (-3.*f.x+2.)*f.x+1., f.x*f.x)*.5, DY = vec4(-h.y*h.y, (3.*f.y-4.)*f.y, (-3.*f.y+2.)*f.y+1., f.y*f.y)*.5;
        vec4 w = vec4(0.), wx = vec4(0.), wz = vec4(0.);
        for(int j=0;j<4;j++){ vec4 l = vec4(0.), d = vec4(0.); for(int i=0;i<4;i++){ vec4 t = texelFetch(uA, clamp(b+ivec2(i,j), ivec2(0), GR-1), 0); l += t*X[i]; d += t*DX[i]; } w += l*Y[j]; wx += d*Y[j]; wz += l*DY[j]; }
        // winner and runner-up among the four paints and the bare floor (4)
        float nada = 1.-(w.x+w.y+w.z+w.w), m1 = nada, m2 = -1.; int i1 = 4, i2 = 4; vec2 gN = -vec2(dot(wx,vec4(1.)), dot(wz,vec4(1.))), g1 = gN, g2 = vec2(0.);
        for(int i=0;i<4;i++){ float v = pick(w,i); vec2 q = vec2(pick(wx,i), pick(wz,i)); if(v>m1){ m2=m1; i2=i1; g2=g1; m1=v; i1=i; g1=q; } else if(v>m2){ m2=v; i2=i; g2=q; } }
        float d = m1-m2; vec2 gd = (g1-g2)*${CPU}.; float px = max(length(dFdx(vP)), length(dFdy(vP))), mist = .5-.5*smoothstep(0., 1., d/max(length(gd)*px,1e-4));
        // bare floor: soft pillows
        vec2 t = fract(p)-.5, at = abs(t), borda = smoothstep(.36,.5,at), sob = borda*borda*sign(t); float claro = mod(floor(p.x)+floor(p.y),2.), costura = max(smoothstep(.462,.5,at.x), smoothstep(.462,.5,at.y));
        vec3 piso = mix(vec3(1.,.985,1.), vec3(.86,.83,.96), claro)*(1.-.17*costura); 
        float idade = max(0., uT-texture2D(uB, ((p+o)/uS+.5)).r), fresca = exp(-idade*2.2);
        // paint shadow on the floor beside it: the paint is thick
        float perto = 1.-smoothstep(.0,.92,nada), lado = .5+.5*dot(normalize(gN+1e-5), uL); piso *= mix(vec3(1.), vec3(.60,.50,.76), perto*(.35+.65*lado));
        vec3 c1 = i1==4?piso:uC[i1], c2 = i2==4?piso:uC[i2]; float p1 = i1==4?0.:1., p2 = i2==4?0.:1.;
        // the lip: a round shoulder that fills up in the first moments
        float x = clamp(d/.85,0.,1.), esp = .062*(1.+1.1*fresca*(1.-.4*cos(idade*13.))); vec2 incl = p1*esp*2.*(1.-x)/.85*gd;
        vec2 onda = vec2(cos(p.x*2.3+p.y*1.1)+.6*cos(p.x*5.1-p.y*3.7), cos(p.y*2.7-p.x*1.3)+.6*cos(p.y*4.6+p.x*2.9))*(.016+.05*fresca) + vec2(cos(p.x*17.+p.y*7.+uT*5.), cos(p.y*15.-p.x*9.-uT*4.))*.05*fresca;
        nMundo = normalize(vec3(-incl.x + sob.x*mix(.5,.13,p1) - onda.x*p1, 1., -incl.y + sob.y*mix(.5,.13,p1) - onda.y*p1));
        // colour gathers at the edge and thins out in the middle
        c1 *= mix(1., mix(.80,1.03,smoothstep(0.,.75,d)), p1); c2 *= mix(1.,.80,p2);
        diffuseColor.rgb = mix(c1, c2, mist); tinta = mix(p1, p2, mist); molhado = fresca*tinta;
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.55, .2-.1*molhado, tinta);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix*vec4(nMundo,0.)).xyz);')
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal = normal;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat = mix(.12, 1., tinta);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ vec3 b = diffuseColor.rgb; float pale = min(b.r,min(b.g,b.b)); totalEmissiveRadiance += b*(1.-.75*pale)*.2; }');
  };
  m.customProgramCacheKey = () => 'tinta' + nx + 'x' + nz; return m;
}
