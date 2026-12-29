// martelada.js: whack-a-mole duel. Everybody has the same show on their own phone (martelada-roteiro.js), so delay never decides.
// The match is in the stands: rivals react live to their own hits, and a run of 5 throws a bomb into the others' boards.
import * as THREE from 'three';
import { V, PAL, WHO, soft, puff, tube, mesh } from '../kit.js';
import { pecas } from './martelada-pecas.js';
import { roteiro, frenesi, VALE, SOBE, DESCE, FOLGA } from './martelada-roteiro.js';
const LARG = 7.1, FUNDO = 11.1, COL = 2.36, LIN = 2.7, AVISO = 750, TINTA = 1500, VIRA = 620;
// Where the rivals stand, by how many there are: one is a boss, two are a pair, three a podium.
const PLATEIA = {
  1: [{ x: 0, y: 0.75, z: -7.9, tam: 2.0, lx: 4.6 }],
  2: [{ x: -1.95, y: 0.55, z: -7.5, tam: 1.55, lx: 3.5 }, { x: 1.95, y: 0.55, z: -7.5, tam: 1.55, lx: 3.5 }],
  3: [{ x: -2.55, y: 0.35, z: -7.25, tam: 1.28, lx: 2.6 }, { x: 0, y: 1.35, z: -7.9, tam: 1.28, lx: 2.6 }, { x: 2.55, y: 0.35, z: -7.25, tam: 1.28, lx: 2.6 }],
  4: [-2.9, -0.97, 0.97, 2.9].map((x, i) => ({ x, y: i % 3 ? 1.1 : 0.35, z: i % 3 ? -7.9 : -7.25, tam: 1.05, lx: 2 })),
};
const PASSO = { 2: 6, 3: 8, 4: 10 }; // hits in a row between surprises after the first: more rivals, rarer bombs, same pressure on each board
const lim = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), suave = (x) => { x = lim(x); return x * x * (3 - 2 * x); }, volta = (x) => { x = lim(x) - 1; return 1 + 2.6 * x * x * x + 1.6 * x * x; };

export async function criar(ctx) {
  const { arena, eu, joga, jogadores, q, som, vibra, fase, duracao } = ctx, hud = ctx.hud || document.querySelector('#hud'), palco = arena.palcoDeJogo(), P = pecas(), { G, M } = P, mundo = palco.grupo, eur = jogadores.find(c => c.i === eu), minhaCor = eur ? eur.w : 'bolota';
  const L = roteiro(ctx.semente('toupeiras'), duracao), E = L.map(() => ({ vida: 1, em: null })), fr = frenesi(duracao); L.forEach((m, i) => { m.i = i; if (m.k === 'capacete') E[i].vida = 2; });
  const meu = { n: 0, p: 0, a: 0, b: 0, c: 0, s: [] }, placar = new Map(jogadores.map(c => [c.i, c.i === eu ? meu : { n: -1, p: 0, a: 0, b: 0, c: 0 }])), relogios = []; let parou = false, avisouFr = false, morto = false;
  const depois = (f, ms) => relogios.push(setTimeout(() => morto || f(), ms));

  // ---- the island
  const FR = FUNDO / 2 + 1.05; // front edge
  mundo.add(mesh(puff(LARG + 1.1, 1.7, FUNDO + 1.75, 0.8, 10), soft(PAL.sun), 0, -0.93, 0.33), mesh(puff(LARG * 0.84, 1.7, FUNDO * 0.84, 0.85, 8), soft(PAL.violet), 0, -2.5, 0.3), mesh(puff(LARG + 0.12, 1.0, FUNDO + 0.1, 0.45, 12), soft(PAL.mint, { c2: 0x55e6b8, pat: 'aa(sin((vO.x+vO.z)*2.2))' }), 0, -0.42, 0));
  const furos = [...Array(12).keys()].map(h => {
    const l = Math.floor(h / 3), c = h % 3, x = (c - 1) * COL, z = (l - 1.5) * LIN, boia = mesh(G.boia, M.boia[(l + c) & 1], x, 0.16, z), chao = mesh(G.furo, M.furo, x, 0.1, z), mor = P.morador((l + c) & 1); chao.castShadow = false; mor.g.position.set(x, -2, z); mundo.add(boia, chao, mor.g);
    return { h, x, z, l, c, boia, mor, lista: L.filter(m => m.h === h), s: 1, vs: 0, u: 0, topo: 0.3, cheiro: 0 };
  });
  // Five studs on the front lip light up with the run; full = a surprise leaves for the rivals.
  const pinos = [...Array(5).keys()].map(i => { const m = mesh(G.bolha, M.ponto, (i - 2) * 0.72, 0.0, FUNDO / 2 + 0.52); m.castShadow = m.receiveShadow = false; mundo.add(m); return { m, on: false, s: 1, vs: 0 }; });
  const estrelas = P.soltos(G.estrelinha, 64, mundo), bolhas = P.soltos(G.bolha, 40, mundo);
  const claroes = [0, 1, 2].map(() => { const m = mesh(G.clarao, M.clarao); m.visible = false; m.castShadow = false; mundo.add(m); return { m, t: -1e9 }; }), tintas = [0, 1, 2].map(() => { const m = mesh(G.tinta, M.tinta); m.visible = false; mundo.add(m); return m; }); let tintaEm = -1e9, treme = 0;
  const martelos = [0, 1, 2].map(() => { const m = P.martelo(minhaCor); m.g.rotation.order = 'YXZ'; mundo.add(m.g); return { ...m, t: -1e9 }; }), guarda = P.martelo(minhaCor); let vezMartelo = 0, bateuEm = -1e9, guardaS = 0;
  guarda.g.rotation.order = 'YXZ'; guarda.g.position.set(4.35, 0.62, FR + 0.55); guarda.g.rotation.set(0.25, 0.12, -0.1); mundo.add(guarda.g); guarda.g.visible = joga;
  const voos = [...Array(7)].map(() => { const g = new THREE.Group(), pav = mesh(G.fagulha, M.fagulha, 0.14, 1.72, 0); g.add(mesh(G.voadora, M.bomba), mesh(G.caraBomba, M.cara), pav); g.visible = false; mundo.add(g); return { g, pav, t0: 0, t1: -1, a: V(0, 0, 0), b: V(0, 0, 0), alto: 3, fim: null }; });

  // ---- the stands
  const lugares = PLATEIA[lim(jogadores.filter(c => c.i !== eu).length, 1, 4)], etiqueta = (t) => { const e = document.createElement('span'); e.className = 't-nome'; e.style.cssText = 'position:absolute;left:0;top:0;font-size:15px;padding:5px 11px'; e.textContent = t; hud.append(e); return e; };
  const tontas = new THREE.InstancedMesh(G.estrelinha, soft(PAL.sun, { sss: 0.6 }), 12); tontas.frustumCulled = false; mundo.add(tontas); const obj = new THREE.Object3D();
  const rivais = jogadores.filter(c => c.i !== eu).map((c, k) => {
    const o = lugares[k], b = palco.mascote(c.w, o.tam), m = P.martelo(c.w); { const r = o.lx / 2, base = (a, h, y, m) => mundo.add(mesh(tube(new THREE.LineCurve3(V(0, 0, 0), V(0, h, 0.0001)), (t) => a * Math.pow(1 - Math.pow(Math.abs(t * 2 - 1), 5), 0.2), 30, 56), m, o.x, y, o.z)); base(r, 1.1, o.y - 1.1, soft(0xffffff, { c2: WHO[c.w].c, pat: 'aa(sin(atan(vO.x,vO.z)*12.))' })); base(r * 0.82, 0.1, o.y - 0.05, soft(WHO[c.w].c2)); base(r * 1.12, 1.6, o.y - 2.5, soft(WHO[c.w].c)); } m.g.rotation.order = 'YXZ'; m.g.visible = true; m.g.scale.setScalar(0.42 * o.tam); mundo.add(m.g);
    b.x = o.x; b.z = o.z + 0.1; b.y = o.y + 6 + k; b.chao = o.y; b.vy = 0; return { id: c.i, o, b, m, nome: etiqueta(c.n), golpe: 9, tonto: 0, festa: false, k, prox: 1 + k * 0.4 };
  });
  const comboEl = document.createElement('span'); comboEl.style.cssText = "position:absolute;left:0;top:0;font:400 34px/1 'Titan One',sans-serif;color:#fff;-webkit-text-stroke:6px #2b1255;paint-order:stroke fill;opacity:0;will-change:transform"; const comboTx = document.createElement('b'); comboTx.style.cssText = 'display:inline-block;font-weight:400'; comboEl.append(comboTx); hud.append(comboEl);
  const selos = [...Array(6)].map(() => { const e = document.createElement('span'); e.style.cssText = "position:absolute;left:0;top:0;font:400 36px/1 'Titan One',sans-serif;-webkit-text-stroke:6px #2b1255;paint-order:stroke fill;opacity:0;will-change:transform,opacity"; hud.append(e); return e; }); let vezSelo = 0;
  function selo(txt, x, y, z, cor, tam = 1) { const e = selos[vezSelo++ % 6], [a, b] = palco.naTela(x, y, z), p = (dy, s) => `translate(${a.toFixed(0)}px,${(b + dy).toFixed(0)}px) translate(-50%,-50%) scale(${s * tam})`; e.textContent = txt; e.style.color = cor; e.animate([{ transform: p(0, 0.3), opacity: 1 }, { transform: p(-26, 1.25), opacity: 1, offset: 0.22 }, { transform: p(-34, 1), opacity: 1, offset: 0.7 }, { transform: p(-50, 0.8), opacity: 0 }], { duration: 620, easing: 'ease-out' }); }

  // ---- camera and light
  { const pts = []; for (const x of [-LARG / 2 - 0.5, LARG / 2 + 0.5]) pts.push(V(x, 0.2, -FUNDO / 2 - 0.4), V(x, 0, FR), V(x * 0.9, -1.0, FR)); for (const o of lugares) pts.push(V(o.x, o.y + o.tam * 2.0, o.z)); palco.camera({ pontos: pts, el: 55, faixa: [0.15, 0.95], margem: 0.985 }); }
  const sc = palco.luz && palco.luz.shadow.camera, antes = sc && [sc.left, sc.right, sc.top, sc.bottom]; if (sc) { sc.left = -7.5; sc.right = 7.5; sc.top = 8.5; sc.bottom = -8.5; sc.updateProjectionMatrix(); }

  // ---- what is in a hole right now
  const fimDe = (m) => E[m.i].a ?? m.a, bomba = (m, f) => m.k === 'bomba' || (!!E[m.i].de && f < E[m.i].vira);
  const atual = (u, f) => { for (const m of u.lista) { const e = E[m.i]; if (e.em != null && e.vida <= 0) { if (f < e.em + 460 && f >= e.em) return m; continue; } if (f >= m.t && f < fimDe(m) + DESCE + FOLGA) return m; } return null; };
  function altura(m, f) {
    const a = fimDe(m); let u = 0; if (m.j === 2 && f < m.s - 160) { const k = (f - (m.s - 520)) / 340; u = k > 0 && k < 1 ? 0.5 * Math.sin(k * Math.PI) ** 0.7 : 0; }
    if (f > m.s - 200 && f < m.s) u = Math.max(u, 0.34 * suave((f - m.s + 200) / 90)); else if (f >= m.s && f < a) u = 0.34 + 0.66 * volta((f - m.s) / (SOBE * 1.5)); else if (f >= a) { const k = (f - a) / DESCE; u = (1 + 0.1 * Math.sin(lim(k * 2.4) * Math.PI)) * (1 - suave((k - 0.3) / 0.7)); }
    return u;
  }
  const armaNoAr = (m, f) => m.k !== 'bomba' || f >= m.s;

  // ---- hitting
  function alvo(x, y) { // nearest hole on the screen; whatever stands up counts with its whole body, and a mole wins a tie against a bomb
    const f = fase(); let best = null, bd = 1e9; const [ax] = palco.naTela(-COL, 0.2, 0), [bx] = palco.naTela(0, 0.2, 0), raio = Math.max(55, Math.abs(bx - ax) * 0.62);
    for (const u of furos) { const [px, py] = palco.naTela(u.x, 0.25, u.z), [, ty] = palco.naTela(u.x, 0.3 + u.u * 1.25, u.z), cy = Math.max(Math.min(y, py), Math.min(ty, py)), d = Math.hypot(x - px, y - cy); if (d > raio) continue; const m = atual(u, f), vivo = m && E[m.i].vida > 0 && u.u > 0.3, k = d - (vivo ? (bomba(m, f) ? 4 : 24) : 0); if (k < bd) { bd = k; best = u; } }
    return best;
  }
  function marreta(u) {
    const f = fase(), agora = performance.now(), m = atual(u, f), e = m && E[m.i], mt = martelos[vezMartelo++ % 3], vivo = m && e.vida > 0 && (u.u > 0.3 || f >= m.s) && armaNoAr(m, f); mt.t = bateuEm = agora; mt.u = u; mt.y = 0.45; u.vs -= 9; treme = Math.max(treme, 0.05);
    if (!vivo) { if (!m && meu.c) { meu.c = 0; meu.n++; } som('bean_bump', { v: 1.5 }); vibra(6); for (let i = 0; i < 4; i++) bolhas.solta(u.x, 0.4, u.z, Math.cos(i * 1.57 + 0.6) * 2.4, 2, Math.sin(i * 1.57 + 0.6) * 2.4, 0xffffff, 0.35, 0.13, 6); return; } // empty ring: the run ends, nothing else
    if (bomba(m, f)) {
      e.vida = 0; e.em = f; e.boom = true; meu.p = Math.max(0, meu.p + VALE.bomba); meu.b++; meu.c = 0; meu.n++; treme = 0.42; mt.y = 1.3; som('bumper_bounce', { v: 2 }); som('stumble_wobble'); vibra([50, 40, 90]); selo(String(VALE.bomba), u.x, 1.8, u.z, '#ff7ab0', 1.3);
      for (let i = 0; i < 16; i++) { const a = i * 0.79, v = 3 + (i % 3) * 1.6; (i & 1 ? estrelas : bolhas).solta(u.x, 1, u.z, Math.cos(a) * v, 4 + (i % 4), Math.sin(a) * v, i & 1 ? PAL.sun : 0x4a2f8a, 0.75, i & 1 ? 1.5 : 0.3, 11); }
      tintaEm = agora; const o = [[u.x, u.z, 1.35], [lim(u.x + (u.c === 1 ? 2.2 : u.c ? -2.6 : 2.6), -2.6, 2.6), u.z + (u.l > 1 ? -2.3 : 2.3), 1.1], [lim(-u.x * 0.8 + 0.4, -2.4, 2.4), u.z + (u.l > 1 ? -4.6 : 4.6), 1.2]]; tintas.forEach((g, i) => { g.position.set(o[i][0], 1.95 + i * 0.12, o[i][1]); g.rotation.y = i * 2.1 + u.h; g.userData.s = o[i][2]; }); placou(); return;
    }
    meu.c++; meu.n++; vibra(m.k === 'ouro' ? [14, 20, 26] : 14); const v = 2 + Math.min(4, meu.c * 0.4); som('hammer_squeak', { tom: 1 + 0.045 * Math.min(8, meu.c - 1) }); if (m.k === 'ouro' || meu.c % 5 === 0) som('collect_chime');
    e.vida--; e.em = f; const cl = claroes[vezMartelo % 3]; cl.t = agora; cl.m.position.set(u.x, 0.5, u.z); cl.m.rotation.y = Math.random() * 6; for (let i = 0; i < 7; i++) { const a = i * 0.9 + Math.random(); estrelas.solta(u.x + Math.cos(a) * 0.8, 0.9, u.z + Math.sin(a) * 0.8, Math.cos(a) * 3.8, 4.5 + Math.random() * 2, Math.sin(a) * 3.2, [PAL.sun, 0xffffff, WHO[minhaCor].c][i % 3], 0.65, 1.15, 15); }
    if (e.vida > 0) { mt.y = 1.05; const prox = u.lista.find(o => o.t > m.t); e.a = Math.max(m.a, Math.min(f + 800, prox ? prox.t - DESCE - 60 : 1e9)); e.racha = f; for (let i = 0; i < 5; i++) bolhas.solta(u.x, 1.5, u.z, Math.cos(i * 1.26) * 3, 5, Math.sin(i * 1.26) * 3, PAL.sky, 0.6, 0.18, 14); }
    else { meu.a++; const g = VALE[m.k] + (meu.c >= 5 ? 1 : 0); meu.p += g; selo('+' + g, u.x, 1.5, u.z, m.k === 'ouro' ? '#ffd04c' : '#fff', m.k === 'ouro' ? 1.35 : 1); }
    const s = meu.c === 5 || (meu.c > 5 && (meu.c - 5) % (PASSO[q] || 10) === 0); if (s) { const k = (meu.s.at(-1) || [0])[0] + 1; meu.s = [...meu.s, [k, Math.round(f + 1500)]].slice(-2); som('dive_whoosh'); rivais.forEach(r => voa(V(0, 0.3, FUNDO / 2 + 0.5), V(r.b.x, r.o.y + r.o.tam * 1.7, r.b.z), 650, 5, () => { r.b.aperta(5); r.b.empurra(0, -1, 4); for (let i = 0; i < 8; i++) (i & 1 ? estrelas : bolhas).solta(r.b.x + Math.cos(i * 0.785) * 0.5, r.o.y + r.o.tam * 1.9, r.b.z, Math.cos(i * 0.785) * 4, 1.5 + Math.sin(i * 0.785) * 4, 0.5, i & 1 ? PAL.sun : 0x4a2f8a, 0.45, i & 1 ? 1.2 : 0.18, 5); })); pinos.forEach(p => { p.vs = 14; }); }
    placou();
  }
  function placou() { ctx.placar(); }
  function voa(a, b, ms, alto, fim) { const v = voos.find(v => v.t1 < 0) || voos[0]; v.a.copy(a); v.b.copy(b); v.t0 = performance.now(); v.t1 = ms; v.alto = alto; v.fim = fim; v.g.visible = true; }

  // A surprise arrives: my next quiet hole gets it, always with AVISO ms of notice on my own clock. Delay only picks another mole.
  let ultimaS = -1e9;
  function arma(de, te) {
    const f = fase(), t0 = Math.max(Number.isFinite(te) ? Math.min(te, f + 1600) : 0, f + AVISO + 60); if (!joga || f < 0) return;
    for (const m of L) {
      if (m.s < t0 || m.k !== 'toupeira' || m.j === 2 || E[m.i].de || Math.abs(m.s - ultimaS) < 2200) continue; if (m.s > t0 + 5000 || m.s > duracao - 1500) return; const l = furos[m.h].lista, k = l.indexOf(m), ant = l[k - 1], prox = l[k + 1]; if (ant && fimDe(ant) + DESCE + 60 > m.s - AVISO) continue;
      const a = Math.min(m.a + 700, prox ? prox.t - DESCE - 120 : 1e9, duracao - 200), e = E[m.i]; e.de = de; e.a = Math.max(a, m.a); e.vira = e.a - (m.s + VIRA) > 480 ? m.s + VIRA : 1e12; e.voou = false; ultimaS = m.s; return;
    }
  }

  // ---- one frame
  function quadro(dt, f, t) {
    const festa = parou || f > duracao, fz = f > fr && !festa; if (fz && !avisouFr) { avisouFr = true; if (f < fr + 1500) { ctx.faixa('Frenesi!', '', true, 650); som('recover_pop'); vibra([20, 40, 20]); furos.forEach(u => { u.vs += 7; }); } }
    for (const u of furos) {
      const m = !festa && f > 0 ? atual(u, f) : null, e = m && E[m.i], g = u.mor.g; let y = 0, sy = 1, rz = 0, k = 'toupeira', x = 0, wob = 0, marca = null;
      if (!m) { if (f < 0) y = Math.max(0, Math.sin(-f / 430 + (u.l + u.c) * 0.75)) ** 2 * 0.95 * suave((-f - 250) / 400); else if (festa) { y = 0.62 + 0.38 * Math.sin(t / 170 + u.c * 1.3 + u.l * 0.8); rz = 0.12 * Math.sin(t / 170 + u.h); } }
      else {
        k = bomba(m, f) ? 'bomba' : e.de ? 'toupeira' : m.k; if (m.k === 'capacete' && e.vida < 2) k = 'toupeira'; y = altura(m, f);
        if (f < m.s) wob = suave((f - m.t) / 120); if (m.j === 1 && f > m.s) rz = 0.2 * Math.sin((f - m.s) / 105); if (k === 'bomba') { rz = 0.05 * Math.sin(f / 28); sy = 1 + 0.05 * Math.sin(f / 60); } else if (f > m.s) sy = 1 + 0.035 * Math.sin((f - m.s) / 90);
        if (e.racha) { const d = f - e.racha; x = d < 220 ? 1 : 0; sy *= 1 - 0.42 * Math.exp(-d / 90) * Math.cos(d / 42); }
        if (e.de && e.vira < 1e11 && f > e.vira) { const d = f - e.vira; if (!e.virou) { e.virou = true; for (let i = 0; i < 9; i++) bolhas.solta(u.x, 1.1, u.z, Math.cos(i * 0.7) * 2.6, 2.6, Math.sin(i * 0.7) * 2.6, 0xffffff, 0.45, 0.3, 4); som('recover_pop'); } sy *= 1 + 0.4 * Math.exp(-d / 90) * Math.cos(d / 45); }
        if (e.vida <= 0) { const d = f - e.em; rz = 0;
          if (e.boom) { k = 'bomba'; y = 1; sy = 1; g.scale.setScalar(1); if (d > 90) y = 0; else sy = 1 + d / 200; }
          else { x = 1; k = m.k === 'ouro' ? 'ouro' : 'toupeira'; y = 0.72 * (1 - suave((d - 300) / 150)); sy = d < 45 ? 1 - 0.62 * (0.45 + 0.55 * d / 45) : d < 170 ? 0.38 : 0.38 + 0.72 * volta((d - 170) / 150); } }
      }
      // The ring tells first: it shivers before anyone shows up, and changes skin when a rival's bomb is coming.
      const s = m || !joga ? null : u.lista.find(o => E[o.i].de && f > o.s - AVISO && f < o.s), se = m && e.de && k === 'bomba' ? m : s; if (se) { marca = E[se.i].de; const ee = E[se.i], r = rivais.find(r => r.id === marca); if (!ee.voou && f < se.s) { ee.voou = true; r && voa(V(r.b.x, r.o.y + r.o.tam * 1.6, r.b.z + 0.5), V(u.x, -0.4, u.z), Math.max(120, se.s - 330 - f), 4.5, () => { u.vs -= 10; }); som('dive_whoosh', { b: { id: marca } }); vibra([10, 30, 10]); } }
      const w = marca && (jogadores.find(c => c.i === marca) || {}).w; u.boia.material = w ? M.boiaDe[w] : M.boia[(u.l + u.c) & 1];
      u.vs += (320 * (1 - u.s) - 15 * u.vs) * dt; u.s = lim(u.s + u.vs * dt, 0.5, 1.6); const pulso = marca ? 0.09 * Math.abs(Math.sin(f / 70)) : fz ? 0.03 * Math.sin(f / 110 + u.h) : 0, in_ = 1 / Math.sqrt(u.s) + pulso; u.boia.scale.set(in_ + wob * 0.05 * Math.sin(f / 24), u.s * (1 + wob * 0.16 * Math.sin(f / 24 + 1)), in_ - wob * 0.05 * Math.sin(f / 24)); u.boia.rotation.set(wob * 0.07 * Math.sin(f / 26), 0, wob * 0.09 * Math.sin(f / 21));
      u.u = y; g.visible = y > 0.02; if (!g.visible) continue; u.mor.vestir(k, x); const lg = 1 / Math.sqrt(sy), sobra = m && f > m.s && f < m.s + 200 && e.vida > 0 ? 1 + 0.16 * Math.sin((f - m.s) / 200 * Math.PI) : 1; sy *= sobra; g.scale.set(lg * 1.06, sy * 1.06, lg * 1.06); if (e && e.boom) g.scale.setScalar(sy); g.position.y = -1.72 + y * (k === 'bomba' ? 1.8 : 2.05); g.rotation.set(-0.1 * y, 0.12 * Math.sin(t / 400 + u.h * 2), rz); u.mor.pavio.scale.setScalar(0.8 + 0.5 * Math.random()); u.mor.pavio.rotation.set(-0.7, 0, t / 60);
      if (k === 'ouro' && !x && y > 0.5 && (u.cheiro -= dt) < 0) { u.cheiro = 0.1; const a = Math.random() * 6.28; estrelas.solta(u.x + Math.cos(a) * 0.7, 0.6 + Math.random(), u.z + Math.sin(a) * 0.5 + 0.2, 0, 1.6, 0.3, 0xffe45c, 0.45, 0.6, 0); }
    }
    const agora = performance.now();
    for (const m of martelos) {
      const d = Math.max(0, agora - m.t); m.g.visible = d < 380; if (!m.g.visible) continue; const yaw = m.u.c === 2 ? -1.15 : -0.8; let ang, sy = 1, y = m.y;
      if (d < 40) ang = 0.42 * (1 - (d / 40) ** 2); else if (d < 105) { ang = 0; sy = 1 - 0.34 * Math.sin((d - 40) / 65 * Math.PI * 0.8); } else { const k = (d - 105) / 275; ang = 1.0 * volta(k * 1.2); sy = 1 + 0.2 * Math.sin(k * 9) * (1 - k); }
      const s = 0.92 * (1 - suave((d - 270) / 110)); m.g.scale.setScalar(Math.max(0.001, s)); const hy = y + 1.1 * s * sy; m.g.position.set(m.u.x + Math.cos(yaw) * 2.9 * s, hy, m.u.z - Math.sin(yaw) * 2.9 * s); m.g.rotation.set(0, yaw, -ang); m.cabeca.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
    }
    if (joga) { const quer = agora - bateuEm > 650 ? 1 : 0; guardaS += (quer - guardaS) * Math.min(1, dt * (quer ? 11 : 40)); guarda.g.visible = guardaS > 0.02; guarda.g.scale.setScalar(Math.max(0.001, guardaS * 0.66 * (1 + 0.025 * Math.sin(t / 300)))); }
    for (const c of claroes) { const d = agora - c.t; c.m.visible = d < 260; if (c.m.visible) { const s = volta(lim((d + 22) / 75)) * (1 - suave((d - 150) / 110)); c.m.scale.set(s, 1, s); } }
    { const d = agora - tintaEm; tintas.forEach((g, i) => { g.visible = d < TINTA && d > i * 40; if (!g.visible) return; const k = volta((d - i * 40) / 200), z = 1 - suave((d - 1050 - i * 60) / 330), s = g.userData.s * k * z; g.scale.set(Math.max(0.001, s), Math.max(0.001, k * z), Math.max(0.001, s * (1 + 0.15 * suave(d / 1400)))); }); }
    for (const v of voos) { if (v.t1 < 0) continue; const k = (agora - v.t0) / v.t1; if (k >= 1) { v.t1 = -1; v.g.visible = false; v.fim && v.fim(); continue; } v.g.position.lerpVectors(v.a, v.b, k); v.g.position.y += Math.sin(k * Math.PI) * v.alto; v.g.scale.setScalar(0.62 + 0.25 * Math.sin(k * Math.PI)); v.g.rotation.set(-0.3, 0, Math.sin(k * 12) * 0.35); v.pav.scale.setScalar(0.8 + Math.random()); if (Math.random() < 0.5) estrelas.solta(v.g.position.x, v.g.position.y + 0.8, v.g.position.z, 0, 0.4, 0, PAL.sun, 0.35, 0.7, 0); }
    const cheio = meu.c < 5 ? meu.c : Math.floor((meu.c - 5) % (PASSO[q] || 10) / (PASSO[q] || 10) * 5); pinos.forEach((p, i) => { const on = i < cheio; if (on !== p.on) { p.on = on; p.m.material = on ? M.pontoOn[minhaCor] : M.ponto; p.vs += on ? 12 : -5; } p.vs += (300 * (1 - p.s) - 11 * p.vs) * dt; p.s = lim(p.s + p.vs * dt, 0.4, 2); const s = p.s * (on ? 0.3 : 0.22); p.m.scale.set(s, s * (on ? 0.9 : 0.5), s); p.m.visible = joga; });
    { const [a, b] = palco.naTela(-2.75, 0.1, FUNDO / 2 + 0.6), v = meu.c >= 2 && !festa; if (comboEl.v !== meu.c) { comboEl.v = meu.c; if (v) { comboTx.textContent = '×' + meu.c; comboTx.style.color = meu.c >= 5 ? '#ffd04c' : '#fff'; comboTx.animate([{ scale: 1.6 }, { scale: 0.92 }, { scale: 1 }], { duration: 200 }); } } comboEl.style.opacity = v ? 1 : 0; comboEl.style.transform = `translate(${a.toFixed(0)}px,${b.toFixed(0)}px) translate(-50%,-50%)`; }
    treme *= Math.exp(-6 * dt); mundo.position.set(Math.sin(t / 17) * treme, Math.sin(t / 600) * 0.05 - treme * 0.3, Math.cos(t / 21) * treme * 0.6); estrelas.passo(dt); bolhas.passo(dt);
    plateia(dt, f, t, fz); if (joga && f > 0) ctx.enviarFluxo(meu, 'a', 5);
  }
  function plateia(dt, f, t, fz) {
    let n = 0; for (const r of rivais) {
      const { b, o } = r, chao = b.y <= o.y + 0.001; b.vy -= 21 * dt; b.y += b.vy * dt; if (b.y < o.y) { if (b.vy < -2) b.vs += b.vy * 0.9; b.y = o.y; b.vy = 0; } b.stun = r.tonto; r.tonto = Math.max(0, r.tonto - dt); r.golpe += dt; b.ph += dt * (fz ? 4 : 2.2);
      const longe = !ctx.online(r.id); if (chao && r.tonto <= 0 && !longe) { r.prox -= dt; if (r.festa) { b.vy = 6.5; b.vs += 5; } else if (r.prox < 0) { r.prox = (fz ? 0.42 : 1.3) + 0.35 * r.k; b.vy = fz ? 3 : 1.8; b.vs += 3; } }
      const tz = r.tonto > 0 ? Math.sin(t / 75) * 0.5 : 0; b.ry += ((o.x * -0.1 + 0.16 * Math.sin(t / 700 + r.k * 2) + tz) - b.ry) * Math.min(1, dt * 6); if (longe) b.lz += (0.35 - b.lz) * dt * 3; b.bracoD = r.golpe < 0.32 ? 0.55 * Math.cos(r.golpe / 0.32 * Math.PI) : r.festa ? 0.5 : 0.12; b.bracoE = r.festa ? 0.5 : r.tonto > 0 ? 0.3 : 0;
      // toy hammer in the right hand: up by the shoulder, slams when that player slams
      const g = r.golpe, sw = g < 0.07 ? 1 - g / 0.07 : g < 0.14 ? 0 : volta((g - 0.14) / 0.24), s = 0.42 * o.tam, c = Math.cos(b.ry), sn = Math.sin(b.ry), lx = -1.0 * o.tam, lz = 0.35 * o.tam; r.m.g.visible = r.tonto <= 0 && !longe; r.m.g.position.set(b.x + lx * c + lz * sn, b.y + (0.62 + 0.16 * sw) * o.tam * b.s, b.z - lx * sn + lz * c); r.m.g.rotation.set(0, b.ry + 1.15 + 0.35 * sw, -1.25 * sw); r.m.g.scale.setScalar(s);
      for (let i = 0; i < 3; i++) { const a = t / 190 + i * 2.094, on = r.tonto > 0 ? Math.min(1, r.tonto * 4) * 1.3 * o.tam : 0; obj.position.set(b.x + Math.cos(a) * 0.62 * o.tam, b.y + 1.95 * o.tam * b.s, b.z + Math.sin(a) * 0.5 * o.tam); obj.rotation.set(-0.7, 0, a); obj.scale.setScalar(on); obj.updateMatrix(); tontas.setMatrixAt(n++, obj.matrix); }
      const [x, y] = palco.naTela(b.x, o.y - 0.3, o.z + o.lx / 2); r.nome.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; r.nome.style.opacity = longe ? 0.5 : 1;
    }
    obj.scale.setScalar(0); obj.updateMatrix(); while (n < 12) tontas.setMatrixAt(n++, obj.matrix); tontas.instanceMatrix.needsUpdate = true;
    if (euFesta) { const b = euFesta; b.vy -= 21 * dt; b.y += b.vy * dt; if (b.y < b.chao) { b.vs += b.vy * 0.9; b.y = b.chao; b.vy = 5; for (let i = 0; i < 6; i++) estrelas.solta(b.x + (Math.random() - 0.5) * 6, 5 + Math.random() * 2, b.z + (Math.random() - 0.5) * 5, 0, 1, 0, [PAL.sun, PAL.pink, PAL.sky, 0xffffff][i % 4], 1.1, 1.6, 7); } b.ph += dt * 8; b.bracoD = b.bracoE = 0.45; b.ry = Math.sin(t / 300) * 0.3; }
  }
  let euFesta = null;
  function reage(id, a, d) { const r = rivais.find(r => r.id === id); if (!r) return; if (d.b > a.b && a.n >= 0) { r.tonto = 1.5; r.b.vs -= 7; r.b.empurra(1, -0.6, 6); r.b.vy = 0; for (let i = 0; i < 8; i++) bolhas.solta(r.b.x, r.o.y + r.o.tam, r.b.z + 0.4, Math.cos(i * 0.8) * 3, 3, Math.sin(i * 0.8) * 2, i & 1 ? 0x4a2f8a : PAL.sun, 0.6, 0.2 * r.o.tam, 6); som('stumble_wobble', { b: { id } }); } else if (d.n > a.n && d.c > 0) { r.golpe = 0; if (r.tonto <= 0 && r.b.y < r.o.y + 0.5) { r.b.vy = 3 + Math.min(3.2, d.c * 0.4); r.b.vs += 5; } if (d.c >= 5 && a.c < 5) som('jump_boing', { b: { id } }); } }

  // Compile everything that can appear, so nothing hitches in the middle of the match.
  const forno = new THREE.Group(); forno.position.y = -60; for (const m of P.todos()) { const x = new THREE.Mesh(m.vertexColors ? G.cara : G.bolha, m); x.receiveShadow = true; x.scale.setScalar(0.001); forno.add(x); } mundo.add(forno); await palco.preparar(); mundo.remove(forno);

  const golpe = (x, y) => { if (!joga || parou || morto) return; const f = fase(); if (f < 0 || f > duracao) return; const u = alvo(x, y); if (u) marreta(u); };
  ctx.toque({ inicio(p) { golpe(p.x, p.y); } });
  const bom = (d) => d && [d.n, d.p, d.a, d.b, d.c].every(Number.isFinite) && d.p >= 0 && d.p < 2000, plano = {}; // plano: the test player's mind
  return {
    quadro,
    receber(de, d) { const a = placar.get(de); if (de === eu || !a || !bom(d) || d.n <= a.n) return; reage(de, a, d); const v = a.v || 0; placar.set(de, { n: d.n, p: d.p, a: d.a, b: d.b, c: d.c, v }); if (Array.isArray(d.s)) for (const s of d.s.slice(-2)) if (Array.isArray(s) && Number.isFinite(s[0]) && s[0] > placar.get(de).v) { placar.get(de).v = s[0]; if (a.n >= 0 || s[0] <= 1) arma(de, s[1]); } if (d.p !== a.p) ctx.placar(); },
    pontos: (id) => (placar.get(id) || { p: 0 }).p,
    aoAcabar() { parou = true; if (joga) { ctx.enviar(meu); depois(() => ctx.enviar(meu), 90); depois(() => ctx.enviar(meu), 200); } },
    festa(ids) { rivais.forEach(r => { r.festa = ids.includes(r.id); }); if (ids.includes(eu)) { euFesta = palco.mascote(minhaCor, 2.1); Object.assign(euFesta, { x: 0, z: 4.3, y: 9, vy: 0, chao: 0.35 }); } },
    resumo: () => [...placar].map(([i, d]) => [i, [d.n, d.p, d.a, d.b, d.c, i === eu ? (meu.s.at(-1) || [0])[0] : d.v || 0]]),
    restaurar(l) { if (!Array.isArray(l)) return; for (const [i, x] of l) { const a = placar.get(i); if (!a || !Array.isArray(x)) continue; const [n, p, ac, b, c, v] = x, d = { n, p, a: ac, b, c }; if (!bom(d) || n <= a.n) continue; if (i === eu) Object.assign(meu, d, { s: v ? [[v, 0]] : [] }); else placar.set(i, { ...d, v: v || 0 }); } },
    robo(f, h = 1) { // aims with a finger on the screen: late, sometimes beside the target, sometimes fooled by a bomb
      if ((plano.livre || 0) > f) return; const c = furos.map(u => ({ u, m: atual(u, f) })).filter(o => o.m && E[o.m.i].vida > 0 && f > o.m.s + 230 + 300 * (1 - h) && f < fimDe(o.m) + 50 && (!bomba(o.m, f) || ((plano[o.m.i] ??= Math.random()) < 0.13 + 0.2 * (1 - h)))).sort((a, b) => fimDe(a.m) - fimDe(b.m))[0]; if (!c) return;
      plano.livre = f + 190 + Math.random() * 170 + 320 * (1 - h); const u = Math.random() < 0.04 + 0.14 * (1 - h) ? furos[(c.u.h + 1) % 12] : c.u, [x, y] = palco.naTela(u.x, 0.7, u.z); golpe(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 24);
    },
    fim() { morto = true; relogios.forEach(clearTimeout); hud.replaceChildren(); if (sc) { [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); } palco.fechar(); P.limpa(); estrelas.m.dispose(); bolhas.m.dispose(); },
  };
}
