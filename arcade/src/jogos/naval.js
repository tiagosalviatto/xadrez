// naval.js: turns, network and feel of the naval battle. Rules: naval-regra.js. Stage: naval-cena.js.
// Facts only: `ini` (when the battle opened and every fleet) and `T` (numbered log: shots and who left, with their room time). Whoever has them computes the
// same seas, the same turn and the same score, so a lost, repeated or late message heals with the next one. Two different stories: vence().
import { WHO } from '../kit.js';
import { N, FROTA, VOO, VEZ, DOBRO, SAIU, VOLTOU, AGUA, ACERTO, FUNDO, casasDe, frotaOk, sorteia, encaixa, apura, aberta, abertas, alcance, nota, vence, escolhe, esconderMs } from './naval-regra.js';
import { montar, planta, FOV } from './naval-cena.js';

const ABRE = 1100, prende = (v, a, b) => Math.min(b, Math.max(a, v)), mist = (a, b, k) => a + (b - a) * k, giro = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export async function criar(ctx) {
  const { THREE, arena, eu, joga, q, som, vibra, fase } = ctx, usados = new Set(), gente = ctx.jogadores.map(c => ({ ...c }));
  for (const c of gente) { if (usados.has(c.w) || !WHO[c.w]) c.w = Object.keys(WHO).find(w => !gente.some(o => o.w === w)) || c.w; usados.add(c.w); } // someone who left may come without a mascot
  const eus = gente.findIndex(c => c.i === eu), olho = Math.max(0, eus), rivais = gente.map((_, k) => k).filter(k => k !== olho), primeiro = Math.floor(ctx.semente('saida')() * q), ESC = esconderMs(ctx.duracao);
  const palco = arena.palcoDeJogo(), G = palco.grupo, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const placar = document.querySelector('.placar'), topo = (placar ? placar.getBoundingClientRect().top : 14) + 102, P = planta(innerWidth || 393, innerHeight || 852, topo, rivais.length), LIMITE = ctx.duracao - 1500; // topo: where the clock ends
  const C = montar({ THREE, palco, gente, olho, rivais, vejoMeu: eus >= 0, P });
  palco.camera({ pontos: [-1, 1].flatMap(x => [V(x * 3.4, 0, P.topo), V(x * 3.4, 0, P.base), V(x * 3.4, 0, P.radar.z + 3.38)]), el: P.el, fov: FOV, faixa: [topo / (innerHeight || 852), 0.968], margem: 0.99 });
  const sc = palco.luz && palco.luz.shadow.camera, antes = sc && [sc.left, sc.right, sc.top, sc.bottom]; if (sc) { Object.assign(sc, { left: -8, right: 8, top: 7.6, bottom: -7.6 }); sc.updateProjectionMatrix(); }

  // ---------------------------------------------------------------- facts
  let ini = null, T = [], E = null, vis = null, mostra = 0, fechado = false, foiFim = false, cheguei = 0; // E: all shots; vis: the shots already seen landing
  const F = gente.map((_, k) => sorteia(ctx.semente('frota' + k))), prontos = gente.map(() => false);
  const chato = (f) => f.flat(), inteiros = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isInteger), frotaDe = (a) => { if (!inteiros(a, 9)) return null; const f = [0, 3, 6].map(i => a.slice(i, i + 3)); return frotaOk(f) ? f : null; };
  const fatos = () => ({ i: [ini.c, ...ini.f.flatMap(chato)], t: T.flat() });
  function leFatos(d) {
    if (!d || !inteiros(d.i, 1 + 9 * q) || !Array.isArray(d.t) || d.t.length > 500 || d.t.length % 2 || !d.t.every(Number.isInteger)) return null;
    const c = d.i[0], f = gente.map((_, k) => frotaDe(d.i.slice(1 + 9 * k, 10 + 9 * k))); if (c < 0 || c > ESC + 60000 || f.some(x => !x)) return null;
    const t = []; for (let i = 0; i < d.t.length; i += 2) t.push([d.t[i], d.t[i + 1]]);
    const novo = { c, f }; return t.every(x => x[1] <= LIMITE) && apura(q, primeiro, novo, t).ok ? { ini: novo, T: t } : null;
  }
  const historia = (x) => JSON.stringify(x.f);
  function recebeFatos(d) {
    const n = leFatos(d); if (!n) return;
    if (!ini) return adota(n.ini, n.T);
    if (n.ini.c !== ini.c || historia(n.ini) !== historia(ini)) { if (n.ini.c < ini.c || (n.ini.c === ini.c && historia(n.ini) < historia(ini))) adota(n.ini, n.T); return; } // two hosts opened the battle: the earliest one stands
    if (n.T.length !== T.length || n.T.some((x, i) => x[0] !== T[i][0] || x[1] !== T[i][1])) if (vence(n.T, T)) adota(ini, n.T);
  }
  function adota(i, t) {
    const mesma = ini && i.c === ini.c && historia(i) === historia(ini), comum = mesma && t.slice(0, mostra).every((x, k) => x[0] === T[k][0] && x[1] === T[k][1]) && t.length >= mostra;
    ini = i; T = t; E = apura(q, primeiro, ini, T); arrasto = null; if (botao) { botao.remove(); botao = null; }
    if (!mesma && eus >= 0) ini.f[eus].forEach((b, k) => C.poe(C.meus[k], b));
    if (!comum) { mostra = 0; voando = null; limpo.fill(false); saindo.fill(0); C.limpa(); vis = apura(q, primeiro, ini, []); for (const b of povo) if (b.boiando) { b.boiando.removeFromParent(); b.boiando = null; } pinta(true); }
    ctx.placar();
  }
  const limpo = rivais.map(() => false), casasDele = (id) => { const k = gente.findIndex(c => c.i === id), S = fechado ? E : vis; return k < 0 ? 0 : S ? S.inteiras[k] : 7; };
  const pontos = (id) => { const k = gente.findIndex(c => c.i === id); return fechado && E && k >= 0 ? nota(E, ini.f, k) : casasDele(id); }; // cells afloat; at the end a tie is broken
  const presente = (k) => gente[k].i === eu || ctx.online(gente[k].i);
  /** The player who acts for the absent: the host, or the first one still here when the host only watches. */
  const rejo = () => { if (!joga) return false; const h = gente.findIndex(c => c.i === ctx.idAnfitriao); return (h >= 0 && presente(h) ? h : gente.findIndex((_, k) => presente(k))) === eus; };

  // ---------------------------------------------------------------- shots
  let meuTiro = -1, repete = 0, voando = null, mira = null;
  const podeAtirar = (f) => ini && E && !E.fim && !fechado && f >= E.abre && f < LIMITE, minhaVez = () => { const f = fase(); return joga && podeAtirar(f) && E.vez === eus && mostra === T.length; };
  function atira(casa) { if (!aberta(E, E.vez, casa)) return false; anota(casa); return true; }
  function anota(entrada) {
    T = [...T, [entrada, Math.round(fase())]]; E = apura(q, primeiro, ini, T); meuTiro = T.length; ctx.enviar(fatos()); repete = performance.now() + 260; mira = null; C.miraEm(null); mostraTiros();
  }
  const letreiro = (t, sol, ms) => ctx.faixa(`<span style="position:relative;display:inline-block;top:11.5vh;font-size:.68em">${t}</span>`, '', sol, ms); // over the gap between the pools, never over the cells
  const auto = () => { const L = abertas(E, E.vez); return L[Math.floor(Math.random() * L.length)]; };
  function mostraTiros() {
    while (!voando && mostra < T.length) {
      const [casa, c] = T[mostra], quem = vis.vez, falta = (c + VOO - fase()) / 1000, n = mostra; if (casa >= SAIU) { aplica(n, falta < -4); continue; } if (falta < -1.6) { aplica(n, true); continue; } // old news: straight to the result
      const dur = Math.max(0.35, falta), cai = () => { if (voando && voando.n === n) { voando = null; aplica(n); } }; voando = { n, casa, quem }; const casas = alcance(vis, casa);
      const noRadar = rivais.some(o => o !== quem && vis.inteiras[o]), emMim = quem !== olho && vis.inteiras[olho] > 0, b = povo[quem]; let primeira = cai;
      if (quem === olho) { C.dispara(olho, casas, dur, cai); b.empurra(0, 1, 5); b.aperta(5); alegra(b, 0.35); }
      else { b.estica(7); alegra(b, 0.5); const de = maoDe(b); for (const mar of [emMim && C.meu, noRadar && C.radar]) if (mar) for (const x of casas) { C.lanca(quem, de, C.lugar(mar, x), dur, primeira, mar === C.meu ? 0.75 : 0.92); primeira = null; } }
      if (!vis.inteiras[quem]) { b.pirueta = 1; pula(b, 6.5); } // revenge from inside the swim ring
      som('throw_toss', { b: { id: gente[quem].i } }); som('jump_boing', { b: { id: gente[quem].i } }); if (quem === eus) vibra(22);
    }
  }
  /** Entry n of the log takes effect: the answers show up, and only now the score changes. */
  function aplica(n, mudo) {
    vis = apura(q, primeiro, ini, T.slice(0, n + 1)); mostra = n + 1; const { quem, casas, res, maior, saiu } = vis.ultimo;
    if (!mudo && saiu) { som('stumble_wobble', {}); som('pocket_gulp', {}); }
    if (!mudo && casas.length) {
      const eM = C.meu.G.scale.x;
      for (const c of casas) {
        const daqui = res.filter(r => r.c === c), meuMar = daqui.find(r => r.o === olho), noRadar = daqui.filter(r => r.o !== olho), acerto = noRadar.some(r => r.r >= ACERTO);
        if (quem === olho || noRadar.length || rivais.some(o => o !== quem && vis.inteiras[o])) { C.treme(C.radar, c, acerto ? 1.4 : 0.8); C.respingo(C.lugar(C.radar, c), 1, acerto ? 0.75 : 1.1); }
        if (quem !== olho && (meuMar || vis.inteiras[olho])) { C.treme(C.meu, c, meuMar && meuMar.r >= ACERTO ? 2.6 : 1); C.respingo(C.lugar(C.meu, c), eM * 1.1, 1.05); }
        for (const r of noRadar) if (r.r >= ACERTO) { const [x, z] = C.faixas[rivais.indexOf(r.o)]; C.festim(C.lugar(C.radar, c, x, z), WHO[gente[r.o].w].c, 20); apanha(povo[r.o], r.fora); }
        if (meuMar && meuMar.r >= ACERTO) { C.festim(C.lugar(C.meu, c), WHO[gente[olho].w].c, 26); const b = C.meus[meuMar.i]; b.vy += 3.4; b.vrol += 5; apanha(povo[olho], meuMar.fora); vibra(meuMar.r === FUNDO ? [60, 50, 120] : [45, 30, 45]); }
      }
      som('paint_splat', { b: { id: maior >= ACERTO ? '' : gente[quem].i } });
      if (maior >= ACERTO) { som('hammer_squeak', {}); som('collect_chime', { de: gente[quem].i }); alegra(povo[quem], 0.8); pula(povo[quem], 5.4); if (quem === eus) vibra([20, 25, 30]); }
      const afundou = res.filter(r => r.r === FUNDO), meuFoi = afundou.some(r => r.o === eus);
      if (afundou.length) som('pocket_gulp', {});
      if (vis.tiros === DOBRO[q] && !vis.fim) { letreiro('Bomba dupla!', true, 900); som('turbo_boost', {}); }
      else if (afundou.length && (meuFoi || quem === eus)) letreiro(afundou.length > 1 ? 'Afundou ' + afundou.length + '!' : 'Afundou!', !meuFoi, 850);
      if (res.some(r => r.fora)) som('stumble_wobble', {});
    }
    pinta(mudo); ctx.placar();
  }
  /** The last look: every ship that was still hiding shows up. It comes before the banner, on every phone from the same facts. */
  let revelou = false;
  function revela() {
    if (revelou || !ini) return; revelou = true;
    rivais.forEach((o, j) => FROTA.forEach((_, i) => { const b = C.deles[j][i]; if (E.afundou[o][i]) return; const [x, z] = C.faixas[j]; C.poe(b, ini.f[o][i], true, x, z); b.tomba = b.vira = 0; b.ts = 1; b.vy = 3; C.bolhas(C.lugar(C.radar, casasDe(ini.f[o][i], FROTA[i])[0], x, z), 4); })); som('recover_pop', {});
  }
  /** Everything known so far -> what the two pools show. */
  const saindo = rivais.map(() => 0), some = (j) => { saindo[j] = 0; limpo[j] = true; C.cabecas[j].L.length = 0; C.deles[j].forEach(b => { b.ts = 0; }); }; // saindo: seconds until the marks of somebody who is out leave the radar
  function pinta(direto) {
    const S = vis, vive = rivais.map(o => S.inteiras[o] > 0 || S.fim), A = C.radar.alvo, B = C.meu.alvo, bol = (C.radar.temBoia = new Uint8Array(N * N));
    for (let c = 0; c < N * N; c++) {
      const L = rivais.map(o => S.mar[o][c]); let sabe = true; rivais.forEach((o, j) => { if (S.inteiras[o] && !L[j]) sabe = false; }); if (S.fim) sabe = L.some(v => v); A.r[c] = sabe ? 1 : 0;
      rivais.slice(0, 3).forEach((o, j) => { A.d[j][c] = vive[j] && L[j] === AGUA && !sabe ? 1 : 0; });
      rivais.forEach((o, j) => { if (L[j] >= ACERTO && vive[j]) { bol[c] = 1; C.cabeca(j, c, direto); } });
      B.r[c] = S.mar[olho][c] === AGUA ? 1 : 0; B.b[c] = S.mar[olho][c] >= ACERTO ? 1 : 0;
    }
    rivais.forEach((o, j) => {
      if (vive[j]) { limpo[j] = false; saindo[j] = 0; } else { if (limpo[j]) return; if (direto) return some(j); saindo[j] ||= 1.5; } // out of the match: the marks leave the radar and stay out
      FROTA.forEach((tam, i) => {
        if (!S.afundou[o][i]) return; const b = C.deles[j][i], [mx, mz] = C.centro(ini.f[o][i], i), [x, z] = C.faixas[j], casas = casasDe(ini.f[o][i], tam); C.junta(j, casas, mx, mz, direto);
        if (b.ts) return; C.poe(b, ini.f[o][i], true, x, z); b.ts = 1; b.tomba = 1; b.vira = direto ? 1 : 0; b.s = direto ? 1 : 0.3; if (!direto) { b.vy = 2.5; for (const c of casas) C.bolhas(C.lugar(C.radar, c, x, z), 6); }
      });
    });
    if (eus >= 0) FROTA.forEach((tam, i) => { const L = casasDe(ini.f[eus][i], tam); L.forEach((c, j) => { if (S.mar[eus][c] >= ACERTO) C.remenda(i, j, direto); }); const b = C.meus[i]; if (S.afundou[eus][i] && !b.tomba) { b.tomba = 1; if (direto) b.vira = 1; else for (const c of L) C.bolhas(C.lugar(C.meu, c), 5, C.meu.G.scale.x); } });
    if (direto) for (const b of povo) if (!S.inteiras[b.k]) boia(b);
    pilulas();
  }

  // ---------------------------------------------------------------- hiding: drag moves, tap turns
  let arrasto = null, botao = null; const travado = () => prontos[eus] || !!ini || fase() >= ESC, meio = (i) => { const [x, y, d] = F[eus][i], m = (FROTA[i] - 1) / 2; return [x + (d ? 0 : m), y + (d ? m : 0)]; };
  if (eus >= 0) F[eus].forEach((b, i) => { C.poe(C.meus[i], b, true); C.meus[i].ts = 1; C.meus[i].s = 0.6; });
  function acende(b, i) { const g = C.meu.alvo.g; g.fill(0); if (b) for (const c of casasDe(b, FROTA[i])) g[c] = 1; }
  function pronto() { if (!joga || prontos[eus] || ini) return; if (arrasto) larga(arrasto.p, true); prontos[eus] = true; ctx.enviar({ f: chato(F[eus]), p: 1 }); som('ui_pop', {}); vibra(20); pula(povo[eus], 6); C.meus.forEach((b, i) => { b.vy += 2 + i * 0.5; }); espera(); }
  /** Pressed: the button turns into a quiet sign that we are waiting for the others. */
  function espera() { if (!botao || botao.disabled) return; botao.disabled = true; botao.className = 't-botao claro'; botao.textContent = 'Esperando'; Object.assign(botao.style, { boxShadow: 'none', borderBottomWidth: '0', transform: 'translateY(5px) scale(.9)', fontSize: '19px', minHeight: '50px' }); botao.animate?.([{ filter: 'none' }, { filter: 'brightness(.9)' }, { filter: 'none' }], { duration: 1100, iterations: Infinity }); }
  if (joga && ctx.hud) { botao = document.createElement('button'); botao.className = 't-botao verde'; botao.textContent = 'Pronto'; botao.style.cssText = 'position:absolute;left:50%;bottom:calc(var(--base) + 10px);width:210px;margin-left:-105px;opacity:0;pointer-events:none;transition:opacity .25s,transform .12s'; botao.addEventListener('click', pronto); ctx.hud.append(botao); }
  function pega(p) {
    const m = C.casaEm(C.meu, p.x, p.y, 1); if (!m) return; let melhor = -1, d = 0.95;
    F[eus].forEach((b, i) => { for (const c of casasDe(b, FROTA[i])) { const e = Math.hypot(c % N - m.x, Math.floor(c / N) - m.z); if (e < d) { d = e; melhor = i; } } }); if (melhor < 0) return;
    const [x, z] = meio(melhor); arrasto = { p, id: p.id, i: melhor, ox: x - m.x, oz: z - m.z, b: F[eus][melhor], max: 0 }; const b = C.meus[melhor]; b.alto = 0.5; b.vs += 2.5; som('grab_squeak', {}); vibra(8); acende(arrasto.b, melhor);
  }
  function arrasta(p) {
    const a = arrasto; if (!a || a.id !== p.id) return; a.p = p; a.max = Math.max(a.max, p.dist); if (a.max < 10) return; const m = C.casaEm(C.meu, p.x, p.y, 9); if (!m) return;
    const d = F[eus][a.i][2], x = m.x + a.ox, z = m.z + a.oz, n = encaixa(F[eus], a.i, x, z, d), b = C.meus[a.i]; b.tx = prende(x, -0.6, 5.6) - 2.5; b.tz = prende(z, -0.6, 5.6) - 2.5; if (n.join() !== a.b.join()) { a.b = n; vibra(4); acende(n, a.i); }
  }
  function larga(p, forcado) {
    const a = arrasto; if (!a || a.id !== p.id) return; arrasto = null; const b = C.meus[a.i]; b.alto = 0; acende(null);
    if (a.max < 10 && !forcado && !p.cancelado) { const [x, z] = meio(a.i), n = encaixa(F[eus], a.i, x, z, 1 - F[eus][a.i][2]); if (n[2] === F[eus][a.i][2]) { b.vrol += 7; som('stumble_wobble', {}); return; } F[eus][a.i] = n; som('dive_whoosh', {}); vibra(10); } // no room to turn: it shakes its head
    else { F[eus][a.i] = a.b; som('land_squish', { v: 6 }); vibra(10); C.treme(C.meu, casasDe(a.b, FROTA[a.i])[0], 0.35); }
    b.vy -= 1.5; C.poe(b, F[eus][a.i]);
  }
  const dedo = {
    inicio(p) {
      if (!ini) { if (!travado() && !arrasto) pega(p); return; }
      if (mira) return; if (minhaVez()) { const m = C.casaEm(C.radar, p.x, p.y); if (m && m.casa >= 0) { mira = { id: p.id, casa: -1 }; aponta(m.casa); return; } } // only a touch that began in my turn may fire
      if (eus >= 0 && performance.now() - pulei > 450) { pulei = performance.now(); pula(povo[eus]); som('jump_boing', {}); ctx.enviar({ h: 1 }); } // waiting is no reason to stand still
    },
    move(p) { if (!ini) { if (!travado()) arrasta(p); return; } if (mira && mira.id === p.id) { const m = C.casaEm(C.radar, p.x, p.y, 0.3); aponta(m ? m.casa : -1); } },
    fim(p) {
      if (!ini) { if (arrasto) larga(p); return; } if (!mira || mira.id !== p.id) return;
      const { casa } = mira; mira = null; C.miraEm(null); if (p.cancelado || casa < 0 || !minhaVez()) return; if (!atira(casa)) { som('ui_pop', {}); C.treme(C.radar, casa, 0.3); } // letting go fires; outside the radar it gives up
    },
  };
  /** Aims at a cell: outline, lit row and column, bomb hovering above the thumb. */
  function aponta(casa) { if (mira.casa === casa) return; mira.casa = casa; C.miraEm(casa < 0 ? null : alcance(E, casa)); if (casa >= 0) { vibra(4); som('ui_pop', {}); } }
  let pulei = 0; ctx.toque(dedo);

  // ---------------------------------------------------------------- mascots: the others behind the radar, mine beside the cannon. They lean back to look at the camera.
  const TAM = P.rivais.s, EU = P.eu.s, povo = gente.map((c, k) => {
    const b = palco.mascote(c.w, k === olho ? EU : TAM), base = new THREE.Group(), j = rivais.indexOf(k); base.rotation.x = -0.52; G.add(base); b.pai(base);
    const casa = k === olho ? [P.eu.x, P.eu.z] : [P.rivais.x[j], P.rivais.z]; base.position.set(casa[0], C.chao + (k === olho ? 0 : 0.35), casa[1]);
    return Object.assign(b, { k, base, casa, folga: Math.random() * 3, festa: 0, boiando: null, pirueta: 0 });
  });
  const pula = (b, v = 5) => { if (b.y > 0.02) return; b.vy = v; b.y = 0.03; b.estica(5); }, alegra = (b, s) => { b.festa = Math.max(b.festa, s); }, maoDe = (b) => b.base.localToWorld(V(0, 2.2, 0.2));
  function apanha(b, fora) { b.stun = fora ? 1.4 : 0.7; b.aperta(6); b.empurra(Math.random() - 0.5, -1, 4); if (fora) setTimeout(() => boia(b), 700); }
  function boia(b) { if (b.boiando || foiFim) return; const r = C.bote(); r.position.y = 0.62; b.g.add(r); b.boiando = r; pula(b, 6); } // out of the match: keeps watching inside a swim ring
  function mascotes(dt, f, t) {
    povo[olho].base.position.z = mist(P.esconder.z + (P.baixa ? 4.35 : 4.75), P.eu.z, C.abre); povo[olho].base.position.x = mist(P.baixa ? 2.6 : 2.35, P.eu.x, C.abre); // while hiding, clear of the button
    for (const b of povo) {
      const on = presente(b.k), daVez = ini && E && !E.fim && E.vez === b.k && !foiFim, tam = (b.k === olho ? EU : TAM) * (daVez ? 1.12 : 1); b.tam += ((on ? tam : 0.0001) - b.tam) * Math.min(1, dt * 6); b.g.visible = b.tam > 0.02; const vez = daVez && f >= E.abre; b.pirueta = Math.max(0, b.pirueta - dt * 1.7); b.base.rotation.y = b.pirueta * b.pirueta * (3 - 2 * b.pirueta) * 6.2832;
      if (b.y > 0 || b.vy > 0) { b.vy -= 19 * dt; b.y += b.vy * dt; if (b.y <= 0) { b.aperta(Math.min(6, -b.vy)); b.y = 0; b.vy = 0; } }
      else if (vez || (!ini && prontos[b.k])) { if ((b.folga -= dt) < 0) { b.folga = vez ? 0.7 : 1.1; pula(b, 3.4); } } else if ((b.folga -= dt) < 0) { b.folga = 2 + Math.random() * 4; if (Math.random() < 0.5) b.aperta(2); else b.empurra(Math.random() - 0.5, 0, 2.2); }
      b.festa = Math.max(0, b.festa - dt); b.bracoE = b.bracoD = mist(b.bracoE || 0, b.festa > 0 || (!ini && prontos[b.k]) ? 0.6 : 0, Math.min(1, dt * 11)); b.ph += dt * 2.2; if (b.stun > 0) b.stun -= dt;
      const quer = foiFim ? 0 : b.k === olho ? (voando && voando.quem === olho ? -1.15 : vez ? -0.5 : -0.25) : prende(-b.casa[0] * 0.12, -0.4, 0.4); b.ry += giro(quer - b.ry) * Math.min(1, 8 * dt);
      if (b.boiando) b.boiando.rotation.y = Math.sin(t * 1.4) * 0.3;
    }
  }

  // ---------------------------------------------------------------- what is left of each fleet, under each opponent
  const placas = rivais.map((o) => { const e = document.createElement('div'); e.style.cssText = `position:absolute;left:0;top:0;display:flex;gap:5px;align-items:center;padding:5px 8px;border-radius:999px;background:#fff;box-shadow:0 3px 0 #2b125533;opacity:0;transition:opacity .3s,background .2s;will-change:transform`; e.innerHTML = (P.baixa ? `<img src="img/rosto-${gente[o].w}.jpg" alt="" style="width:20px;height:20px;border-radius:50%;margin:-4px 0 -4px -4px">` : '') + FROTA.map(tam => `<svg data-b width="${tam * 9 + 4}" height="13" viewBox="0 0 ${tam * 9 + 4} 13" style="transition:transform .5s"><path d="M1 3.5H${tam * 9 + 3}Q${tam * 9} 12 ${tam * 9 - 4} 12H5Q1.5 12 1 3.5Z" fill="#${new THREE.Color(WHO[gente[o].w].c).getHexString()}"/>${Array.from({ length: tam }, (_, i) => `<circle cx="${6.5 + i * 9 - (i ? 0.6 * i : 0)}" cy="7.2" r="2" fill="#fff"/>`).join('')}</svg>`).join(''); ctx.hud && ctx.hud.append(e); return e; });
  function pilulas() { rivais.forEach((o, j) => placas[j].querySelectorAll('[data-b]').forEach((s, i) => { const foi = vis && vis.afundou[o][i]; s.style.transform = foi ? 'rotate(180deg) scale(.86)' : ''; s.style.opacity = foi ? 0.28 : 1; s.style.filter = foi ? 'grayscale(1)' : ''; })); }
  function poePlacas(f) {
    const ver = C.abre > 0.8 && !foiFim, L = P.placas.x, z = P.placas.z, vao = L.length > 1 ? palco.naTela(L[1], 0.2, z)[0] - palco.naTela(L[0], 0.2, z)[0] : 999, cabe = Math.min(1, (vao - 4) / (P.baixa ? 132 : 112)); rivais.forEach((o, j) => { const [x, y] = palco.naTela(L[j], 0.2, z), e = placas[j], vez = ver && E && E.vez === o && !E.fim && f >= E.abre - 200, s = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${(cabe * (vez ? 1.06 : 1)).toFixed(3)})`; if (e._s !== s) { e._s = s; e.style.transform = s; } const op = ver && presente(o) ? (vis && !vis.inteiras[o] ? 0.55 : 1) : 0; if (e._o !== op) e.style.opacity = e._o = op; const fundo = vez ? '#2b1255' : '#fff'; if (e._f !== fundo) e.style.background = e._f = fundo; });
  }

  // ---------------------------------------------------------------- the clock of the turn
  let avisado = -1, vinguei = false, chamadas = 0, ultimaVez = -1, bip = -1;
  function turno(f) {
    if (!ini) { // hiding: the rim of my pool is the clock
      C.meu.uAro.uO.value = f > 0 ? 1 : 0; C.meu.uAro.uT.value = prende(1 - f / ESC, 0, 1); C.meu.uAro.uC.value.set(WHO[gente[olho].w].c); const falta = Math.ceil((ESC - f) / 1000); if (falta <= 3 && falta > 0 && falta !== bip && !prontos[eus]) { bip = falta; som('ui_pop', {}); }
      if (joga && f >= ESC && !prontos[eus]) pronto();
      if (rejo() && f > 0 && (gente.every((_, k) => prontos[k] || (!presente(k) && f > 1500)) || f > ESC + 1300)) { adota({ c: Math.round(f) + ABRE, f: F.map(x => x.map(b => [...b])) }, []); ctx.enviar(fatos()); }
      return;
    }
    ausentes(f); const dur = VEZ, viva = podeAtirar(f) && mostra === T.length, resta = viva ? prende(1 - (f - E.abre) / dur, 0, 1) : 1, meu = E.vez === eus;
    const R = C.radar.uAro, M = C.meu.uAro, noMeu = viva && !meu && vis.inteiras[olho] > 0; R.uO.value = mist(R.uO.value, viva && !noMeu ? 1 : 0, 0.2); M.uO.value = mist(M.uO.value, noMeu ? 1 : 0, 0.2); (noMeu ? M : R).uT.value = resta; if (viva) for (const x of [M, R]) x.uC.value.set(WHO[gente[E.vez].w].c); // always the colour of whoever shoots now
    if (!viva) return;
    if (avisado !== T.length) { avisado = T.length; bip = -1; if (meu && ultimaVez !== eus) { const semFrota = !E.inteiras[eus]; if (semFrota && !vinguei) { vinguei = true; letreiro('Vingança!', true, 900); } else if (chamadas++ < 3) letreiro('Sua vez!', true, 700); C.acorda(); alegra(povo[eus], 0.6); pula(povo[eus], 6); som('recover_pop', {}); vibra([15, 30, 15]); } ultimaVez = E.vez; }
    if (meu && joga) { const s = Math.ceil(resta * dur / 1000); if (s <= 3 && s !== bip) { bip = s; som('ui_pop', {}); vibra(8); } }
    const passou = f - E.abre; if ((meu && joga && passou >= dur) || (!meu && rejo() && (passou > dur + 2500 || (!presente(E.vez) && passou > 900)))) atira(meu && mira && aberta(E, eus, mira.casa) ? mira.casa : auto());
  }
  /** Who has been away too long is written in the log by the host: the fleet goes down for everybody. Coming back later still gives the turn back. */
  const GRACA = Math.min(12000, ctx.duracao * 0.1), sumiu = gente.map(() => null);
  function ausentes(f) {
    if (!rejo() || E.fim || fechado || f >= LIMITE || f < E.ultimo?.c || mostra !== T.length) return;
    for (let k = 0; k < q; k++) {
      if (presente(k)) { sumiu[k] = null; if (E.fora[k]) return anota(VOLTOU + k); continue; }
      sumiu[k] ??= f; if (!E.fora[k] && f - sumiu[k] > GRACA) return anota(SAIU + k);
    }
  }
  function rede(f) {
    if (!joga || f < 0) return; if (!ini) { ctx.enviarFluxo({ f: chato(F[eus]), p: prontos[eus] ? 1 : 0 }, 'f', 3); return; }
    if (repete && performance.now() > repete) { repete = 0; if (meuTiro === T.length) ctx.enviar(fatos()); }
    if (rejo() || meuTiro === T.length) ctx.enviarFluxo(fatos(), 'e', 2);
  }

  C.quadro(0.016, 0, false); pilulas(); await palco.preparar(); const festas = []; let rb = null;
  return {
    palco, C, povo, gente, dedo, get ini() { return ini; }, get tiros() { return T; }, get E() { return E; }, get vis() { return vis; }, get frota() { return F[eus]; }, prontos, adota, minhaVez, ESC,
    quadro(dt, f, t) {
      if (botao) { const v = f > 0 && !ini; if (botao._v !== v) { botao._v = v; botao.style.opacity = v ? 1 : 0; botao.style.pointerEvents = v ? 'auto' : 'none'; } }
      saindo.forEach((s, j) => { if (s > 0 && (saindo[j] = s - dt) <= 0) some(j); }); turno(f); if (ini) mostraTiros(); const alvo = ini ? prende((f - ini.c + ABRE) / ABRE, 0, 1) : 0; C.abre = Math.abs(alvo - C.abre) > 0.5 && f > ini?.c + 500 ? 1 : C.abre + prende(alvo - C.abre, -dt * 2, dt * 2);
      const minha = !!ini && minhaVez(), g = C.radar.alvo.g; for (let c = 0; c < N * N; c++) g[c] = minha && aberta(E, eus, c) ? 0.36 : 0;
      mascotes(dt, f, t); C.quadro(dt, t / 1000, minha || (!!voando && voando.quem === olho) || revelou ? 1 : vis && !vis.inteiras[olho] ? 0.6 : 0, !revelou); poePlacas(f); rede(f);
      if (vis && vis.fim && mostra === T.length) { const cai = vis.ultimo.c + (vis.ultimo.saiu ? 0 : VOO); if (f > cai + 900) revela(); if (!fechado && f > cai + 1700) ctx.acabar(); } else if (f > ctx.duracao - 500) revela(); // the shell shows its banner 1.1 s after the end
    },
    receber(de, d) {
      const k = gente.findIndex(c => c.i === de); if (k < 0 || !d || typeof d !== 'object') return;
      if (d.h && !(povo[k].y > 0)) { pula(povo[k]); som('jump_boing', { b: { id: de } }); }
      if (d.f && !ini) { const f = frotaDe(d.f); if (f && !(prontos[k] && !d.p)) { F[k] = f; if (d.p && !prontos[k]) { prontos[k] = true; pula(povo[k], 6); } } }
      if (d.i) recebeFatos(d);
    },
    pontos, texto: (id) => String(casasDele(id)),
    aoAcabar() { fechado = true; mira = null; C.miraEm(null); if (ini && T.length > mostra) { voando = null; while (mostra < T.length) aplica(mostra, true); } if (ini && joga && (rejo() || meuTiro === T.length)) ctx.enviar(fatos()); ctx.placar(); },
    festa(ids) {
      foiFim = true; const L = povo.filter(b => ids.includes(gente[b.k].i)); placas.forEach(e => { e.style.opacity = 0; });
      revela();
      let n = 0; const solta = () => { for (const b of L) { pula(b, 6); alegra(b, 0.7); C.festim(maoDe(b), WHO[b.w].c, 16, 1.1); } if (++n > 7) festas.forEach(clearInterval); }; solta(); festas.push(setInterval(solta, 520));
    },
    resumo: () => (ini ? fatos() : { F: F.map(chato), P: prontos.map(Number) }),
    restaurar(d) {
      if (!d || typeof d !== 'object') return; if (d.i) return recebeFatos(d); if (ini || !Array.isArray(d.F) || d.F.length !== q) return;
      d.F.forEach((a, k) => { const f = frotaDe(a); if (!f) return; if (k === eus && (arrasto || cheguei++)) return; F[k] = f; if (Array.isArray(d.P) && d.P[k]) prontos[k] = true; if (k === eus) { f.forEach((b, i) => C.poe(C.meus[i], b)); if (prontos[k]) espera(); } });
    },
    /** The computer: hides its fleet with a drag and a tap, then hunts. h = how well. */
    robo(f, h = 1) {
      if (!joga || f < 0) return; const cv = document.getElementById('arena').getBoundingClientRect(), toque = (x, y, o = {}) => ({ id: -9, x: x + cv.left, y: y + cv.top, dx: 0, dy: 0, dist: 0, ms: 80, d: {}, ...o });
      if (!ini) {
        if (travado()) return; rb ||= { fase: 0, quando: Math.min(ESC * 0.25, 500 + Math.random() * 900), fim: Math.min(ESC * 0.85, 2600 + Math.random() * 3600) };
        if (f < rb.quando) return;
        if (rb.fase < 6) { // picks a ship, carries it somewhere, drops it; then turns another one
          const naCasa = (x, z) => { const p = C.lugar(C.meu, 0, x, z); return palco.naTela(p.x, p.y, p.z); };
          if (rb.fase === 0) { rb.i = Math.floor(Math.random() * 3); rb.de = meio(rb.i); rb.ate = [Math.random() * 5, Math.random() * 5]; dedo.inicio(toque(...naCasa(...rb.de))); }
          else if (rb.fase < 5) { const k = rb.fase / 4; dedo.move(toque(...naCasa(mist(rb.de[0], rb.ate[0], k), mist(rb.de[1], rb.ate[1], k)), { dist: 90 * k, ms: 500 })); }
          else { dedo.fim(toque(...naCasa(...rb.ate), { dist: 90, ms: 700 })); const p = toque(...naCasa(...meio((rb.i + 1) % 3))); dedo.inicio(p); dedo.fim(p); }
          rb.fase++; return;
        }
        if (f > rb.fim) pronto(); return;
      }
      if (!minhaVez()) { if (rb && rb.p && mira) dedo.fim({ ...rb.p, cancelado: true }); rb = { n: -1 }; return; }
      if (rb && rb.p) { const p = rb.p; rb = { n: -1 }; dedo.fim(p); return; } // aimed on the last call, lets go on this one
      if (!rb || rb.n !== T.length) { const curto = Math.min(1, ctx.duracao / 60000); rb = { n: T.length, quando: E.abre + (700 + Math.random() * (900 + 900 * (1 - h))) * mist(0.45, 1, curto) }; }
      if (f < rb.quando) return; const c = escolhe(E, eus, h, Math.random); if (c < 0) return; const p = C.lugar(C.radar, c); rb.p = toque(...palco.naTela(p.x, p.y, p.z)); dedo.inicio(rb.p);
    },
    fim() { festas.forEach(clearInterval); placas.forEach(e => e.remove()); if (botao) botao.remove(); for (const b of povo) if (b.boiando) b.boiando.removeFromParent(); if (sc) { [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); } palco.fechar(); },
  };
}
