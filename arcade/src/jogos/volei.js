// volei.js: beach volleyball. Run under a big slow ball in your own slice of a round island and choose whose sand it falls on. Room, thumb, labels.
// Files: volei-regra.js (island, flights, aim, ledger; pure), volei-mesa.js (one phone: my body, the ball, my hits, the wire, the computer), volei-cena.js (what moves), volei-pecas.js (shapes).
// Network: every hit is a numbered fact written only by the owner of the sand where the ball falls. See the top of volei-mesa.js.
import { WHO } from '../kit.js';
import * as R from './volei-regra.js'; import { criarMesa, criarRobo } from './volei-mesa.js'; import { criarCena, CAMERA } from './volei-cena.js';

export async function criar(ctx) {
  const { arena, joga, som, vibra, hud, fase, q } = ctx, cego = !hud.isConnected, usados = new Set(), gente = ctx.jogadores.map(c => ({ ...c })), eu = joga ? gente.findIndex(c => c.i === ctx.eu) : -1, relogios = []; // cego: the computer's copy in training, nobody sees it
  for (const c of gente) { if (usados.has(c.w)) c.w = Object.keys(WHO).find(w => !gente.some(o => o.w === w)) || c.w; usados.add(c.w); }
  let cena = null, acabou = false, vistos = '', festeja = false, decidido = 0, corrige = null; const pops = [], num = (id) => gente.findIndex(c => c.i === id);
  const mesa = criarMesa({ q, eu, semente: ctx.semente, agora: fase, manda: (d) => ctx.enviar(d), fluxo: (d) => ctx.enviarFluxo(d, 'a'), vivo: (k) => k === eu || ctx.online(gente[k].i), juiz: () => ctx.anfitriao(), diz(ev, d) { if (cena) cena.diz(ev, d); if (ev === 'queda') pontua(d.e); } });
  const robo = eu >= 0 ? criarRobo(mesa, eu, q) : null;

  // ---------------------------------------------------------------- stage and labels
  const palco = cego ? null : arena.palcoDeJogo(), caixa = document.createElement('div'), tags = []; let pau = null, bola = null;
  if (!cego) {
    cena = criarCena({ palco, gente, eu, mesa, som, vibra });
    caixa.innerHTML = `<style>.vl-p{position:absolute;left:0;top:0;opacity:0;display:flex;align-items:center;gap:6px;font:400 58px/1 'Lilita One',Fredoka,sans-serif;-webkit-text-stroke:7px #2b1255;paint-order:stroke fill;will-change:transform}.vl-t{position:absolute;left:0;top:0;transition:opacity .35s}.vl-pau{position:absolute;left:0;top:0;width:104px;height:104px;margin:-52px;border-radius:50%;background:#ffffff2e;box-shadow:inset 0 0 0 4px #ffffff80;opacity:0;transition:opacity .15s}.vl-pau i{position:absolute;left:28px;top:28px;width:48px;height:48px;border-radius:50%;background:#fff;box-shadow:0 5px 0 #2b125530,inset 0 -5px 0 #e6dcff}</style><div class="vl-pau"><i></i></div>${'<div class="vl-p">+1</div>'.repeat(q)}`; hud.append(caixa);
    pau = caixa.querySelector('.vl-pau'); bola = pau.firstChild; caixa.querySelectorAll('.vl-p').forEach((e, k) => { e.style.color = '#' + WHO[gente[k].w].c.toString(16).padStart(6, '0'); pops.push({ e, t: 9 }); }); gente.forEach((c, k) => { const e = document.createElement('span'); e.className = 't-nome vl-t'; e.textContent = k === eu ? 'Você' : c.n; caixa.append(e); tags.push(e); });
  }
  function pontua([, , perde, ganha]) { ctx.placar(); if (!cego) pops.forEach((o, k) => { if (k === ganha || (ganha < 0 && k !== perde)) o.t = 0; }); }
  function letras(dt, f) {
    pops.forEach((o, k) => { if (o.t > 1) return; o.t += dt; const u = Math.min(1, o.t / 0.16), e = u < 1 ? u * (1 + 1.1 * (1 - u)) : 1 + 0.12 * Math.exp(-14 * (o.t - 0.16)) * Math.cos(30 * (o.t - 0.16)), some = Math.max(0, (o.t - 0.72) / 0.25), [x, y] = cena.naTela(k, 3), W = caixa.parentNode.clientWidth || 393; o.e.style.opacity = Math.max(0, 1 - some); o.e.style.transform = `translate(${Math.max(44, Math.min(W - 44, x)).toFixed(1)}px,${(y - 14 - o.t * 40).toFixed(1)}px) translate(-50%,-50%) scale(${(e * (k === eu ? 1 : 0.78)).toFixed(3)})`; });
    if (f < 3400) { const o = f > -2700 && f < 2600 ? '1' : '0'; tags.forEach((e, k) => { if (e.style.opacity !== o) e.style.opacity = o; const [x, y] = cena.naTela(k, -0.35); e.style.transform = `translate(${x.toFixed(1)}px,${(y + 12).toFixed(1)}px) translate(-50%,-50%)`; }); }
  }

  // ---------------------------------------------------------------- thumb. Drag = run. A fast stroke that ends with the finger leaving the glass = where my next hit goes; the legs then run alone. Without the release it is only steering.
  const el = CAMERA[q].el * Math.PI / 180, quando = () => { const t = window.event?.timeStamp, a = performance.now(); return t > 0 && t <= a + 1 && a - t < 500 ? t : a; }, dedos = new Map();
  const corre = (dx, dy) => { const [x, z] = R.mundo(dx, dy, eu, q); mesa.guia(x, z); };
  /** Speed of the stroke that ends in the release: the best stretch of the last 130 ms (a phone that reports at 30 Hz gives only three or four points). */
  let ultimo = null; // the last release, for the tests
  function peteleco(d) {
    const n = d.pts.length - 1, [fim, x1, y1] = d.pts[n]; let k = n; while (k > 0 && Math.hypot(d.pts[k - 1][1] - x1, d.pts[k - 1][2] - y1) < 1.5) k--; const t1 = d.pts[k][0]; ultimo = { v: 0, dx: 0, dy: 0, parou: fim - t1 }; if (fim - t1 > 85) return false; // the finger had stopped before leaving
    let v = 0, dx = 0, dy = 0; for (let i = k - 1; i >= 0 && t1 - d.pts[i][0] <= 130; i--) { const dt = Math.max(28, t1 - d.pts[i][0]), a = x1 - d.pts[i][1], b = y1 - d.pts[i][2], l = Math.hypot(a, b); if (l >= 16 && l / dt > v) { v = l / dt; dx = a; dy = b; } }
    ultimo = { v, dx, dy, parou: fim - t1 }; if (v < 0.36 || dy > Math.abs(dx) * 0.8) return false; const [x, z] = R.mundo(dx, dy / Math.sin(el), eu, q); return mesa.corta(x, z); // straight back towards me there is nobody
  }
  /** While a ball is mine, a very fast stroke may be a flick: the legs keep what they were doing for a moment, until the finger leaves (flick) or stays (steering). */
  const TALVEZ = 100, veloz = (d) => { const n = d.pts.length - 1, [t1, x1, y1] = d.pts[n]; if (!mesa.noAr().minha) return false; let i = n; while (i > 0 && t1 - d.pts[i - 1][0] <= 60) i--; const [t0, x0, y0] = d.pts[i]; return Math.hypot(x1 - x0, y1 - y0) / Math.max(16, t1 - t0) > 0.55; };
  const manda = (d) => { clearTimeout(d.espera); d.espera = 0; if (d.foi || !d.quer || acabou) return; d.anda = true; corre(...d.quer); };
  const poePau = (d) => { pau.style.transform = `translate(${d.ox}px,${d.oy}px)`; };
  ctx.toque({
    inicio(p) { if (acabou) return; const d = { ox: p.x, oy: p.y, pts: [[quando(), p.x, p.y]] }; dedos.set(p.id, d); pau.style.opacity = 1; poePau(d); bola.style.transform = ''; },
    move(p) {
      const d = dedos.get(p.id); if (!d || acabou) return; d.pts.push([quando(), p.x, p.y]); if (d.pts.length > 24) d.pts.shift();
      let dx = p.x - d.ox, dy = p.y - d.oy, l = Math.hypot(dx, dy); const k = l < 7 ? 0 : Math.min(1, l / 34) / l; if (k || d.anda) { d.quer = [dx * k, dy * k]; if (!veloz(d)) manda(d); else d.espera ||= setTimeout(() => manda(d), TALVEZ); } if (l > 52) { d.ox += dx * (1 - 52 / l); d.oy += dy * (1 - 52 / l); dx *= 52 / l; dy *= 52 / l; poePau(d); } bola.style.transform = `translate(${(dx * 0.6).toFixed(1)}px,${(dy * 0.6).toFixed(1)}px)`;
    },
    fim(p) { const d = dedos.get(p.id); dedos.delete(p.id); if (!d) return; d.foi = true; clearTimeout(d.espera); d.pts.push([quando(), p.x, p.y]); if (!dedos.size) { if (d.anda) corre(0, 0); pau.style.opacity = 0; } if (!p.cancelado && !acabou) peteleco(d); },
  });

  if (!cego) await palco.preparar();
  const pontos = (id) => mesa.L.pontos()[num(id)] ?? 0;
  return {
    mesa, cena, palco, R, get soltou() { return ultimo; },
    quadro(dt, f) {
      if (!acabou) mesa.passo(dt); const p = mesa.L.pontos().join(); if (p !== vistos) { vistos = p; ctx.placar(); }
      decidido = mesa.L.fim(); if (decidido && f > decidido + 1500 && !acabou) ctx.acabar(); if (cego) return; if (decidido) cena.acaba(); cena.quadro(dt, f); letras(dt, f); if (festeja) cena.festa(dt);
    },
    receber(de, d, atraso) { mesa.recebe(num(de), d, atraso); }, pontos,
    aoAcabar() { acabou = true; mesa.para(); dedos.clear(); if (cena) { cena.acaba(); pau.style.opacity = 0; } if (joga) { const v = () => ctx.enviar(mesa.tudo()); v(); relogios.push(setTimeout(v, 140), setTimeout(v, 300)); } ctx.placar(); },
    festa(ids) { festeja = true; if (cena) cena.comemora(ids.map(num)); },
    resumo: () => mesa.tudo(), restaurar(x) { mesa.restaura(x); },
    robo(f, h = 1) { if (robo && !acabou && f > 0) robo(h); },
    fim() { relogios.forEach(clearTimeout); if (cego) return; caixa.remove(); cena.fim(); palco.fechar(); },
  };
}
