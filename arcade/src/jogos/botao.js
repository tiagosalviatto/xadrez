// botao.js: button football, live: everybody kicks whenever recharged, with the ball rolling or not. The room, the finger and the words.
// Files: botao-regra.js (physics, rules, computer; pure), botao-cena.js (what moves), botao-pecas.js (shapes), ../compasso.js (shared live physics).
import { WHO } from '../kit.js';
import { criarCompasso, ADIANTA, MS } from '../compasso.js';
import { criarCena } from './botao-cena.js'; import * as R from './botao-regra.js';
const MORTO = 14, CURSO = 100; // px of pull before it counts; px from there to full force

export async function criar(ctx) {
  const { arena, eu, joga, q, som, vibra } = ctx, sorte = ctx.semente('lados'), usados = new Set(), sala = ctx.jogadores.map(c => ({ ...c })), cego = !ctx.hud.isConnected; // cego: the computer's copy in training, nobody sees it
  for (const c of sala) { if (usados.has(c.w)) c.w = Object.keys(WHO).find(w => !sala.some(o => o.w === w)) || c.w; usados.add(c.w); } // someone who left may come without a mascot
  const gente = [...sala]; for (let i = q - 1; i > 0; i--) { const j = Math.floor(sorte() * (i + 1)); [gente[i], gente[j]] = [gente[j], gente[i]]; } // who sits where is drawn
  const lado = (id) => gente.findIndex(c => c.i === id), eus = joga ? lado(eu) : -1, M = R.campo(q), { G, K } = M, eles = gente.map(() => ({ i: 0, a: 0, f: 0, em: -1e9 })), mira = { i: 0, a: 0, f: 0, armado: false };
  const juiz = () => { const h = lado(ctx.idAnfitriao); return h >= 0 ? h : Math.max(0, gente.findIndex(c => ctx.online(c.i))); }; // who settles what is late: the host; when the host only watches, the first player still here
  const C = criarCompasso({ ...R.ligacao(M), eu: eus, hz: ctx.hz, enviar: (d) => ctx.enviar(d), anfitriao: () => joga && juiz() === eus, presente: (k) => gente[k].i === eu || ctx.online(gente[k].i) });
  let acabou = false, solo = null, serie = 0, alvo = 0, chute = [0, 0, 0], tocou = false, pts = null, mostrado = -1, dourou = false, foiFim = false, maquina = false; const visto = new Array(R.FATOS).fill(-1e6), relogios = [], mem = {};
  const meu = (o) => C.estado[K + eus * R.PK + o], fora = (k) => !!C.firme[K + k * R.PK + R.FORA], pontos = (id) => { const k = lado(id); return k < 0 ? 0 : fora(k) ? -1 : C.firme[G + R.PTS + k]; };

  // ---------------------------------------------------------------- what I do. One command says where my keeper goes and which was my last kick
  const manda = () => C.comanda([Math.round(alvo * 100), serie, ...chute], ctx.fase());
  const guia = (u) => { alvo = R.prende(u, -R.LIMITE, R.LIMITE); if (meu(R.ULT) > serie) { serie = meu(R.ULT); chute = [0, 0, 0]; } manda(); }; // a page that reloaded learns its own count
  function chuta(i, a, f) { const v = R.veloc(f); serie = Math.max(serie, meu(R.ULT)) + 1; chute = [i, Math.round(Math.cos(a) * v * 100), Math.round(Math.sin(a) * v * 100)]; manda(); mira.i = i; mira.a = a; mira.f = f; mira.armado = true; mira.serie = serie; }
  const desiste = () => { if (mira.armado && meu(R.ULT) < serie) { serie++; chute = [0, 0, 0]; manda(); } mira.armado = false; mira.f = 0; }; // a new pull takes back the kick that was waiting

  const palco = cego ? null : arena.palcoDeJogo(), cena = cego ? null : criarCena({ palco, gente, eu: eus, M, eles, som, vibra });
  // ---------------------------------------------------------------- finger. The place where it starts says what it is, always: on my goal or below, my keeper; on the field, a pull of my nearest button.
  const cv = document.getElementById('arena'), caixa = () => cv.getBoundingClientRect(), tela = (x, z) => { const [a, b] = cena.paraTela(x, z), p = palco.naTela(a, 0.2, b), c = caixa(); return [p[0] + c.left, p[1] + c.top]; };
  const noCampo = (x, y) => { const c = palco.chaoEm(x, y, 0.2); return c && cena.doPalco(c.x, c.z); }, dono = { mira: null, gol: null }, l = M.lados[Math.max(0, eus)];
  function botaoEm(x, y) { let m = 1e9, i = 0; for (let n = 1 + eus * M.nb; n <= (eus + 1) * M.nb; n++) { const [a, b] = tela(cena.corpos[n].x, cena.corpos[n].z), d = Math.hypot(x - a, y - b); if (d < m) { m = d; i = n; } } return i; }
  function direcao(i, dx, dy) { const c = cena.corpos[i], [a, b] = tela(c.x, c.z), d = Math.hypot(dx, dy) || 1, o = noCampo(a, b), p = noCampo(a - dx / d * 60, b - dy / d * 60); return p && o ? Math.atan2(p[1] - o[1], p[0] - o[0]) : null; }
  function goleiroPara(p) { const y = tela(l.gx * 0.92, l.gz * 0.92)[1], c = noCampo(p.x, y); if (c) guia((c[0] * l.tx + c[1] * l.tz) * 1.1); }
  const dedo = {
    inicio(p) {
      if (eus < 0 || acabou || fora(eus)) return; const c = noCampo(p.x, p.y), gol = !c || c[0] * l.nx + c[1] * l.nz > M.A - 0.95;
      if (gol) { if (dono.gol == null) { dono.gol = p.id; goleiroPara(p); } return; } if (dono.mira != null) return; const i = botaoEm(p.x, p.y); dono.mira = p.id; p.d.i = i; tocou = true; cena.dica(0); cena.corpos[i].vs -= 3; som('ui_pop', {}); vibra(8);
    },
    move(p) {
      if (dono.gol === p.id) return goleiroPara(p); if (dono.mira !== p.id || acabou) return; if (p.dist <= MORTO) { if (p.d.puxou) mira.f = 0; return; }
      if (!p.d.puxou) { p.d.puxou = true; desiste(); } const f = R.prende((p.dist - MORTO) / CURSO, 0, 1), a = direcao(p.d.i, p.dx, p.dy); if (a == null) return; mira.i = p.d.i; mira.a = a; mira.f = Math.max(0.01, f); const g = Math.floor(f * 8); if (g !== p.d.g) { p.d.g = g; if (f > 0) vibra(5); }
    },
    fim(p) { if (dono.gol === p.id) { dono.gol = null; return; } if (dono.mira !== p.id) return; dono.mira = null; if (!p.d.puxou || acabou) return; const { i, a, f } = mira; if (!p.cancelado && f > 0.03 && p.dist > MORTO) chuta(i, a, f); else mira.f = 0; },
  };
  ctx.toque(dedo);

  // ---------------------------------------------------------------- what the state says
  /** Hits since the last frame. A step played again after a late command does not sound twice. */
  function fatos(s, n) { for (let i = 0; i < R.FATOS; i++) { const e = M.E + i * R.CF; if (s[e] > visto[i] + (i < 4 ? 20 : 5) && n - s[e] < 20) { visto[i] = s[e]; cena.fato(i, s[e + 1], s[e + 2], s[e + 3], s[e + 4], s[e + 5], s[e + 6], s[e + 7]); } } }
  /** Goals and points come only from what the host has settled: never given and taken back. */
  function placar() {
    const s = C.firme, t = [...s.subarray(G + R.PTS, G + R.PTS + q)]; if (!pts || t.some((v, k) => v !== pts[k])) { pts = t; ctx.placar(); } if (cego) return;
    if (s[G + R.BOLA] === 1 && s[G + R.BDESDE] > mostrado + 20) { mostrado = s[G + R.BDESDE]; if (C.n - mostrado > 240) return; const quem = s[G + R.QUEM]; cena.gol(s[G + R.REDE], quem); ctx.faixa(quem < 0 ? 'Contra!' : 'Gol!', '', quem >= 0 && quem === eus, 900); }
    if (s[G + R.OURO] && !dourou) { dourou = true; if (s[G + R.MODO] !== R.FIM) { ctx.faixa('Vale 2!', '', true, 900); som('turbo_boost', {}); } }
  }
  /** After the end nothing counts any more: every phone lets its own copy roll to a stop. */
  function sozinho(dt) {
    if (!solo) { solo = { s: Float64Array.from(C.estado), n: C.n, falta: 0 }; solo.s[G + R.MODO] = R.FIM; }
    solo.falta += dt * 1000; while (solo.falta >= MS) { solo.falta -= MS; R.passo(M, solo.s, gente.map(() => R.NADA), solo.n++); } const { s, n } = solo; return { s, n, ve: (i) => [s[i * 4], s[i * 4 + 1]], certo: () => true, gol: (k) => s[K + k * R.PK] };
  }
  const vivo = { get s() { return C.estado; }, get n() { return C.n; }, ve: (i) => C.ve(i), certo: (n) => C.certo(n), gol: (k) => C.ve(M.nc + k)[0] }, alvos = () => C.lista.map(L => L.at(-1).v[0]);
  let desde = 0; function quadroCena(dt, f) {
    if (mira.armado && meu(R.ULT) >= mira.serie) { mira.armado = false; mira.f = 0; } for (const e of eles) if (f - e.em > 1400) e.f = 0;
    if (f > 0 && !foiFim) { if (!desde) desde = f; cena.dica(!tocou && f - desde > 1500 ? 1 : 0); } const v = acabou ? sozinho(dt) : vivo, s = v.s; if (f > 0 && !acabou) fatos(s, v.n);
    cena.quadro(dt, { s, n: v.n, f, ve: v.ve, certo: v.certo, gol: v.gol, fora, mira, espera: ADIANTA, alvos: alvos(), guiando: dono.gol != null, ouro: C.firme[G + R.OURO] });
  }
  if (!cego) { C.anda(-1, 0.016); quadroCena(0.016, -1); await palco.preparar(); }
  return {
    C, M, R, palco, cena, dedo, gente, eus, tela, mira, eles, chuta, guia, get acabou() { return acabou; },
    quadro(dt, f) {
      if (!acabou) C.anda(f, dt); if (f > 0 && !acabou) { placar(); if (dono.mira == null && !mira.armado && !maquina) mira.f = 0; if (joga) ctx.enviarFluxo({ a: mira.f > 0.05 ? [mira.i, Math.round(mira.a * 100), Math.round(mira.f * 20) * 5] : 0 }, 'a', 2.5); if (C.firme[G + R.MODO] === R.FIM && C.n > C.firme[G + R.DESDE] + 95) ctx.acabar(); }
      if (cego) return; quadroCena(dt, f); if (foiFim) cena.chuva(dt);
    },
    receber(de, d) {
      const k = lado(de); if (!d || typeof d !== 'object') return; if (d.a !== undefined) { const e = eles[k], a = d.a; if (e && k !== eus && Array.isArray(a) && a.length === 3 && a.every(Number.isInteger) && a[0] > 0 && a[0] < M.nc && R.donoDe(M, a[0]) === k) Object.assign(e, { i: a[0], a: a[1] / 100, f: R.prende(a[2] / 100, 0, 1), em: ctx.fase() }); else if (e && a === 0) e.f = 0; return; }
      if (!acabou) C.receber(k, d, k === juiz()); else if (k === juiz()) C.receber(-1, d, true);
    },
    pontos, texto: (id) => String(Math.max(0, pontos(id))),
    aoAcabar() { acabou = true; mira.f = 0; dono.mira = dono.gol = null; C.ultima(); for (const t of [90, 200]) relogios.push(setTimeout(() => C.ultima(), t)); ctx.placar(); },
    festa(ids) { foiFim = true; if (cena) cena.festa(ids.map(lado).filter(k => k >= 0)); },
    resumo: () => C.resumo(), restaurar(x) { tocou = true; C.restaurar(x); },
    robo(f, h = 1) {
      if (eus < 0 || acabou || f < 0) return; tocou = true; maquina = true; const a = R.pensa(M, C.estado, eus, C.n, R.perfil(h), mem, Math.random, alvos(), eles); if (Math.abs(a.g - alvo) > 0.04) guia(a.g);
      if (a.mira && !mira.armado) Object.assign(mira, a.mira); if (a.chute) { const [i, x, z] = a.chute; chuta(i, Math.atan2(z, x), R.prende(((Math.hypot(x, z) - R.VMIN) / (R.VMAX - R.VMIN)) ** 2, 0, 1)); }
    },
    fim() { relogios.forEach(clearTimeout); if (cego) return; cena.fim(); palco.fechar(); },
  };
}
