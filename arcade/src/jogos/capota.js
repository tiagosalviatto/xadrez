// capota.js: inflatable buggies on a U-shaped track; a head that is hit swells and bursts. Room, thumbs, score, end of the match.
// Files: capota-regra.js (track, physics, computer; pure), capota-cena.js (what moves), capota-pecas.js (shapes), ../compasso.js (shared live physics).
import { criarCompasso, MS } from '../compasso.js';
import * as R from './capota-regra.js'; import { criarCena } from './capota-cena.js'; import { WHO } from '../kit.js';
const SOBE = 24, RAPIDO = 150, JUNTOS = 45, MEIO = 14; // px of the flick that jumps, and the time it may take; ms between two thumbs that count as together; px past the middle before a sliding thumb changes side

export async function criar(ctx) {
  const { arena, eu, joga, jogadores, q, som, vibra, hud } = ctx, eus = joga ? jogadores.findIndex(c => c.i === eu) : -1, cego = !hud.isConnected; // cego: the computer's copy in training, nobody sees it
  // Who settles what is late: the host; when the host is only watching, the first player still here.
  const juiz = () => { const h = jogadores.find(c => c.i === ctx.idAnfitriao); return h ? h.i : (jogadores.find(c => ctx.online(c.i)) || jogadores[0]).i; };
  const C = criarCompasso({ ...R.compasso(q), eu: eus, hz: ctx.hz, enviar: (d) => ctx.enviar(d), anfitriao: () => joga && juiz() === eu, presente: (k) => ctx.online(jogadores[k].i) });
  let acabou = false, solo = null, festejam = null, pts = null, dir = 0, saltos = 0; const relogios = [], mem = {}, ve = (k) => C.ve(k);
  /** What my car does from this very moment: -1, 0, 1. */
  function guia(d) { if (d === dir) return; dir = d; C.comanda([dir, saltos], ctx.fase()); }
  /** Can the car jump within the time a wish is kept? Only then it crouches and the phone answers. */
  function pode(folga) { const s = C.estado, n = C.n, b = eus * R.P; return s[b + R.MODO] === R.ANDA && n - s[b + R.SOLO] < 5 && n - s[b + R.POUSO] >= R.DESCANSA - folga; }
  function pula() { saltos = (saltos + 1) % 64; C.comanda([dir, saltos], ctx.fase()); if (cena && pode(R.GUARDA - 2)) { cena.agacha(); vibra(8); } }

  const palco = cego ? null : arena.palcoDeJogo(); let cena = null, pads = [], tags = [];
  if (!cego) {
    cena = await criarCena({ palco, jogadores, eus, q, som, vibra });
    if (joga) pads = [-1, 1].map(l => botao(l, WHO[jogadores[eus].w].c)); if (joga) hud.append(...pads.map(p => p.e));
    tags = jogadores.map(c => { const e = document.createElement('span'); e.className = 't-nome'; e.style.cssText = 'position:absolute;left:0;top:0;opacity:0;transition:opacity .35s'; e.textContent = c.i === eu ? 'Você' : c.n; hud.append(e); return e; });
  }

  // ---- thumbs. Each half of the screen is a pedal; the last thumb down rules; a flick upwards of any thumb, or both thumbs at once, jumps
  const dedos = new Map(), metade = () => innerWidth / 2, manda = () => { let u = null; for (const d of dedos.values()) if (!u || d.t >= u.t) u = d; guia(u ? u.lado : 0); };
  ctx.toque({
    inicio(p) {
      if (acabou) return; const t = performance.now(), d = { t, lado: p.x < metade() ? -1 : 1, traco: [[t, p.y, p.x]], topo: p.y, pulou: -1e9, armado: true }; let par = null; for (const o of dedos.values()) if (o.lado !== d.lado && !o.par && t - o.t < JUNTOS) par = o;
      if (par) { par.par = d.par = true; pula(); d.t = par.t - 1; } dedos.set(p.id, d); manda(); // both together: jump, and keep going where the first thumb was going
    },
    move(p) {
      const d = dedos.get(p.id); if (!d || acabou) return; const t = performance.now(), x = p.x - metade(); if (x * d.lado < -MEIO) { d.lado = -d.lado; d.t = t; manda(); }
      // a flick: SOBE px upwards within RAPIDO ms, wherever the thumb was resting; it must come down a little (or stop) before the next one
      const H = d.traco; while (H.length > 1 && H[1][0] <= t - RAPIDO) H.shift(); H.push([t, p.y, p.x]); if (p.y > d.topo + 9 || t - d.pulou > 400) d.armado = true; d.topo = Math.min(d.topo, p.y); if (d.armado) d.topo = p.y;
      const o = H.reduce((a, h) => (h[1] > a[1] ? h : a)), sobe = o[1] - p.y; // a slide to the other side that rises a little is not a jump
      if (d.armado && sobe > SOBE && sobe > Math.abs(p.x - o[2]) * 1.2) { d.armado = false; d.pulou = t; d.topo = p.y; H.length = 0; H.push([t, p.y, p.x]); pula(); }
    },
    fim(p) { dedos.delete(p.id); manda(); },
  });
  const solta = () => { dedos.clear(); guia(0); };

  const pontos = (i) => { const k = jogadores.findIndex(c => c.i === i); return k < 0 ? 0 : C.firme[R.PTS + k]; };
  /** Points come only from the state the host has settled: a point is never given and taken back. */
  function placar() { const t = [...C.firme.subarray(R.PTS, R.PTS + q)]; if (!pts || t.some((v, k) => v !== pts[k])) { pts = t; ctx.placar(); } }
  /** After the end nothing counts any more: every phone lets its own copy roll to a stop, so nobody freezes in the air. */
  function sozinho(dt) {
    if (!solo) { solo = { s: Float64Array.from(C.estado), n: C.n, falta: 0 }; solo.s[R.PARTIDA] = R.FIM; } const { s } = solo;
    solo.falta += dt * 1000; while (solo.falta >= MS) { solo.falta -= MS; R.passo(s, q, jogadores.map((_, k) => [0, s[k * R.P + R.PULOS]]), solo.n++); }
    return { s, n: solo.n, livre: true, ve: (k) => { const b = k * R.P; return [s[b], s[b + 1], Math.atan2(s[b + R.S], s[b + R.C])]; } };
  }
  function painel(f, s, n) {
    const o = f > -2600 && f < 600 ? 1 : 0; tags.forEach((e, k) => { if (e.style.opacity !== String(o)) e.style.opacity = o; if (!o && f > 1100) return; const [x, y] = cena.naTela(k, 2.75); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; });
    if (!pads.length) return; const pronto = f > 0 && !acabou && pode(0); for (const p of pads) p.mostra(dir === p.lado, pronto, acabou || festejam);
  }
  if (!cego) await palco.preparar();

  return {
    C, cena, palco, eus, R,
    quadro(dt, f) {
      if (!acabou) C.anda(f, dt); const s = C.estado, n = C.n; if (f > 0 && !acabou) { placar(); if (C.firme[R.PARTIDA] === R.FIM && n > C.firme[R.FIMEM] + 95) ctx.acabar(); }
      if (cego) return; const v = acabou ? sozinho(dt) : { s, n, ve, firmeEm: C.firmeEm }; cena.quadro(dt, { ...v, f, dir, festa: !!festejam }); painel(f, v.s, v.n); if (festejam) cena.festa(festejam, dt);
    },
    receber(de, d) { if (!acabou) C.receber(jogadores.findIndex(c => c.i === de), d, de === juiz()); else if (de === juiz()) C.receber(-1, d, true); },
    pontos, texto: (i) => pontos(i) + '/' + R.ALVO[q],
    aoAcabar() { acabou = true; solta(); C.ultima(); for (const t of [90, 200]) relogios.push(setTimeout(() => C.ultima(), t)); },
    /** Everybody is on the track, whatever they were doing when the match ended. */
    festa(ids) { festejam = jogadores.map((c, k) => (ids.includes(c.i) ? k : -1)).filter(k => k >= 0); if (cego) return; sozinho(0); for (let k = 0; k < q; k++) if ((festejam.length > 1 && festejam.includes(k)) || solo.s[k * R.P + R.MODO] !== R.ANDA) R.traz(solo.s, q, k, solo.n); },
    resumo: () => C.resumo(), restaurar(x) { C.restaurar(x); saltos = C.estado[Math.max(0, eus) * R.P + R.PULOS] % 64; },
    robo(f, h = 1) { if (eus < 0 || acabou) return; const [d, j] = R.pensa(C.estado, q, eus, C.n, h, mem, Math.random); if (j !== mem.jv) { if (mem.jv !== undefined) pula(); mem.jv = j; } guia(d); },
    fim() { relogios.forEach(clearTimeout); if (cego) return; pads.forEach(p => p.e.remove()); tags.forEach(e => e.remove()); cena.fim(); palco.fechar(); },
  };
}

/** A pedal: fat vinyl key in my colour, arrow to its side, a little chevron on top that lights up when the car can jump. */
function botao(lado, cor) {
  const c = '#' + cor.toString(16).padStart(6, '0'), e = document.createElement('div'); e.style.cssText = `position:absolute;${lado < 0 ? 'left' : 'right'}:14px;bottom:calc(var(--base,0px) + 14px);width:calc(50% - 22px);height:clamp(104px,15vh,134px);border-radius:38px;background:${c}e0;box-shadow:inset 0 0 0 5px #fffffff2,inset 0 -12px 0 5px #2b125526,0 7px 0 #2b125533;display:grid;place-items:center;transition:transform .07s,background .07s;pointer-events:none`;
  e.innerHTML = `<svg viewBox="0 0 100 100" style="position:absolute;bottom:14px;width:clamp(58px,9vh,82px);height:clamp(58px,9vh,82px);transform:scaleX(${lado});overflow:visible"><path d="M36 34 L68 58 L36 82 Z" fill="#fff" stroke="#fff" stroke-width="13" stroke-linejoin="round"/></svg><svg class="s" viewBox="0 0 40 20" width="58" height="29" style="position:absolute;top:9px;transition:opacity .12s,transform .12s"><path d="M6 16 L20 5 L34 16" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const s = e.querySelector('.s'); let a = null, b = null, z = null;
  return { e, lado, mostra(on, pronto, some) { if (some !== z) { z = some; e.style.opacity = some ? 0 : 1; e.style.transition += ',opacity .3s'; } if (on !== a) { a = on; e.style.transform = on ? 'translateY(5px) scale(.96)' : ''; e.style.background = c + (on ? 'ff' : 'e0'); } if (pronto !== b) { b = pronto; s.style.opacity = pronto ? 1 : 0.22; s.style.transform = pronto ? 'translateY(-2px)' : 'translateY(5px)'; } } };
}
