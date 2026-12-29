// piao.js: spinning tops in an inflatable bowl; the last one inside wins the round. Room, finger, sounds of the rounds, end of the match.
// Files: piao-regra.js (physics, rounds, computer; pure), piao-cena.js (what moves), piao-pecas.js (shapes), ../compasso.js (shared live physics).
import { criarCompasso, MS } from '../compasso.js';
import * as R from './piao-regra.js'; import { criarCena } from './piao-cena.js';
const CURSO = 58, MORTO = 5; // px of a full pull; px that do nothing

export async function criar(ctx) {
  const { arena, eu, joga, jogadores, q, som, vibra, hud } = ctx, eus = joga ? jogadores.findIndex(c => c.i === eu) : -1, cego = !hud.isConnected; // cego: the computer's copy in training, nobody sees it
  // Who settles what is late: the host; when the host is only watching, the first player still here.
  const juiz = () => { const h = jogadores.find(c => c.i === ctx.idAnfitriao); return h ? h.i : (jogadores.find(c => ctx.online(c.i)) || jogadores[0]).i; };
  const C = criarCompasso({
    q, eu: eus, hz: ctx.hz, inicio: () => R.inicio(q), passo: (s, c, n) => R.passo(s, q, c, n), copia: (a, b) => b.set(a), fecha: (s) => R.fecha(s, q), abre: (x, b, n) => R.abre(x, q, b, n), marco: R.marco,
    limpa: R.limpa, muda: R.muda, parado: R.NADA, saiu: R.SAIU, corpos: q, dim: 3, onde(s, i, o) { o[0] = s[i * R.P]; o[1] = s[i * R.P + 1]; o[2] = s[R.RODADA]; }, salto: (a, b) => a[2] !== b[2],
    enviar: (d) => ctx.enviar(d), anfitriao: () => joga && juiz() === eu, presente: (k) => ctx.online(jogadores[k].i),
  });
  let acabou = false, solo = null, festejam = null, contada = -1, pts = null; const manche = { x: 0, z: 0 }, visto = new Array(6).fill(-1e6), relogios = [], mem = {}, ve = (k) => C.ve(k);
  /** The pull, -1..1 on each axis: from the finger or from the computer. */
  function puxa(x, z) { manche.x = x; manche.z = z; C.comanda([x * 100, z * 100], ctx.fase()); } // stamped with the moment of the touch, not of the frame
  const palco = cego ? null : arena.palcoDeJogo(); let cena = null, pau = null, bola = null, tags = [];
  if (!cego) {
    const R0 = R.TIGELA[q], sc = palco.luz.shadow.camera, antes = [sc.left, sc.right, sc.top, sc.bottom], S = R0 + 2.4; Object.assign(sc, { left: -S, right: S, top: S, bottom: -S }); sc.updateProjectionMatrix(); palco.desfaz = () => { [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); };
    const P = [], v = (x, y, z) => new ctx.THREE.Vector3(x, y, z); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832; P.push(v(Math.cos(a) * (R0 + 0.5), 1.5, Math.sin(a) * (R0 + 0.5))); }
    P.push(v(0, 2.6, -R0 - 1)); palco.camera({ pontos: P, el: 65, faixa: [0.15, 0.84], margem: 0.99 }); // the bowl fills the width; the thumb stays below it
    cena = await criarCena({ palco, jogadores, eus, q, som, vibra });
    pau = document.createElement('div'); pau.style.cssText = 'position:absolute;left:0;top:0;width:116px;height:116px;margin:-58px;border-radius:50%;background:#7a4cf03d;box-shadow:inset 0 0 0 4px #ffffffc0,0 0 0 2px #7a4cf040;opacity:0;transition:opacity .15s'; bola = document.createElement('div'); bola.style.cssText = 'position:absolute;left:32px;top:32px;width:52px;height:52px;border-radius:50%;background:#fff;box-shadow:0 5px 0 #4b249540,inset 0 -5px 0 #d9caff'; pau.append(bola); if (joga) hud.append(pau);
    tags = jogadores.map(c => { const e = document.createElement('span'); e.className = 't-nome'; e.style.cssText = 'position:absolute;left:0;top:0;opacity:0;transition:opacity .35s'; e.textContent = c.i === eu ? 'Você' : c.n; hud.append(e); return e; });
  }
  let dono = null; // one finger steers; a second one is ignored until the first leaves
  const solta = () => { dono = null; puxa(0, 0); if (pau) pau.style.opacity = 0; };
  ctx.toque({
    inicio(p) { if (dono !== null || acabou) return; dono = p.id; p.d.ox = p.x; p.d.oy = p.y; pau.style.opacity = 1; pau.style.transform = `translate(${p.x}px,${p.y}px)`; bola.style.transform = ''; },
    move(p) {
      if (p.id !== dono || acabou) return; let dx = p.x - p.d.ox, dy = p.y - p.d.oy, l = Math.hypot(dx, dy); if (l > CURSO) { p.d.ox += dx * (1 - CURSO / l); p.d.oy += dy * (1 - CURSO / l); dx *= CURSO / l; dy *= CURSO / l; l = CURSO; pau.style.transform = `translate(${p.d.ox}px,${p.d.oy}px)`; } // the base follows a long drag: turning back answers at once
      bola.style.transform = `translate(${dx * 0.62}px,${dy * 0.62}px)`; if (l < MORTO) return puxa(0, 0); const f = Math.min(1, 0.25 + 0.75 * (l - MORTO) / (CURSO * 0.8 - MORTO)); puxa(dx / l * f, dy / l * f);
    },
    fim(p) { if (p.id === dono) solta(); },
  });
  const pontos = (i) => { const k = jogadores.findIndex(c => c.i === i); return k < 0 ? 0 : C.firme[R.PTS + k]; };

  /** What the state says happened since the last frame. A step replayed after a late command does not sound twice. */
  function fatos(s, n) {
    for (let i = 0; i < 6; i++) { const f = R.FATOS + i * R.C; if (s[f] > visto[i] + 9 && n - s[f] < 22) { visto[i] = s[f]; cena.choque(s[f + 1], s[f + 2], s[f + 3], s[f + 4], s[f + 5], s[f + 6]); } }
  }
  /** Points come only from the state the host has settled: a star is never given and taken back. */
  function placar() {
    const F = C.firme, t = [...F.subarray(R.PTS, R.PTS + q)], antes = pts; if (!antes || t.some((v, k) => v !== antes[k])) { pts = t; ctx.placar(); }
    if (cego || !antes) return; t.forEach((v, k) => { if (v !== antes[k] + 1) return; cena.ponto(k); if (k === eus) vibra([20, 40, 20]); });
    if (F[R.MODO] === R.FESTA && F[R.VENCEU] < 0 && contada !== F[R.RODADA]) { contada = F[R.RODADA]; cena.ninguem(); }
  }
  /** After the end nothing counts any more: every phone lets its own copy roll to a stop, so nobody freezes in the air. */
  function sozinho(dt) {
    if (!solo) { const s = Float64Array.from(C.estado); solo = { s, n: C.n, falta: 0 }; if (s[R.MODO] !== R.FIM) { s[R.MODO] = R.FIM; s[R.DESDE] = C.n; } }
    solo.falta += dt * 1000; while (solo.falta >= MS) { solo.falta -= MS; if (solo.fixo) solo.n++; else R.passo(solo.s, q, jogadores.map(() => R.NADA), solo.n++); }
    return { s: solo.s, n: solo.n, ve: (k) => [solo.s[k * R.P], solo.s[k * R.P + 1]], certo: () => true };
  }
  /** Champions at the back of a full bowl, above the banner, whatever they were doing when the time ran out; whoever is still inside goes to the front. */
  function junta(ks) {
    if (!solo) sozinho(0); const { s, n } = solo, resto = []; s[R.INICIO] = s[R.DESDE] = n; s[R.QUEDA] = -1;
    for (let k = 0; k < q; k++) if (!ks.includes(k) && s[k * R.P + R.VIVO]) resto.push(k);
    const poe = (k, i, m, z) => {
      const b = k * R.P, p = cena.J[k], x = (i - (m - 1) / 2) * 1.9; p.ox += p.x - x; p.oz += p.z - z;
      s[b] = x; s[b + 1] = z; s[b + R.VX] = s[b + R.VZ] = s[b + R.TONTO] = 0; s[b + R.VIVO] = 1; s[b + R.CAIU] = -1;
    };
    ks.forEach((k, i) => poe(k, i, ks.length, -1.9)); resto.forEach((k, i) => poe(k, i, resto.length, 2.7)); solo.fixo = true;
  }
  function nomes(f) { const o = f > -2600 && f < 700 ? 1 : 0; tags.forEach((e, k) => { if (e.style.opacity !== String(o)) e.style.opacity = o; if (!o && f > 1200) return; const g = cena.J[k].lugar.position, [x, y] = palco.naTela(g.x, g.y + 2.7, g.z); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; }); }
  if (!cego) await palco.preparar();

  return {
    C, cena, palco, eus,
    quadro(dt, f) {
      if (!acabou) C.anda(f, dt); const s = C.estado, n = C.n;
      if (f > 0 && !acabou) { placar(); if (C.firme[R.MODO] === R.FIM && n > C.firme[R.DESDE] + 75) ctx.acabar(); }
      if (cego) return; const v = acabou ? sozinho(dt) : { s, n, ve, certo: C.certo }; cena.quadro(dt, { ...v, f, Rn: R.raioDe(v.s, q, v.n), manche }); if (f > 0 && !acabou) fatos(s, n); if (f < 3000) nomes(f); if (festejam) cena.festa(festejam, dt);
    },
    receber(de, d) { if (!acabou) C.receber(jogadores.findIndex(c => c.i === de), d, de === juiz()); else if (de === juiz()) C.receber(-1, d, true); },
    pontos, texto: (i) => pontos(i) + '/' + R.ALVO[q],
    aoAcabar() { acabou = true; solta(); C.ultima(); for (const t of [90, 200]) relogios.push(setTimeout(() => C.ultima(), t)); },
    festa(ids) { festejam = jogadores.map((c, k) => (ids.includes(c.i) ? k : -1)).filter(k => k >= 0); if (!cego) junta(festejam); },
    resumo: () => C.resumo(), restaurar(x) { C.restaurar(x); },
    robo(f, h = 1) { if (eus < 0 || acabou) return; const [x, z] = R.pensa(C.estado, q, eus, C.n, h, mem, Math.random); puxa(x / 100, z / 100); },
    fim() { relogios.forEach(clearTimeout); if (cego) return; pau.remove(); tags.forEach(e => e.remove()); palco.desfaz(); cena.T.m.customDepthMaterial.dispose(); palco.fechar(); },
  };
}
