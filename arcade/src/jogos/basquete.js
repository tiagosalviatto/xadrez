// basquete.js: basketball. Everybody flicks endless balls at one hoop; the first with 50 points wins. Room, finger, labels, messages.
// Files: basquete-regra.js (hoop, flight, points, computer; pure), basquete-cena.js (what moves), basquete-pecas.js (shapes).
// Each phone sends only its own throws [ms, aim, strength]; every phone works out the same flights, bounces and points from them.
// The time of a throw is its name: lists merge in any order, so nothing is lost when a page reloads and goes on throwing.
import { WHO } from '../kit.js';
import * as R from './basquete-regra.js'; import { criarCena } from './basquete-cena.js';
const LOTE = 14; // throws in one repeat message

export async function criar(ctx) {
  const { arena, eu, joga, som, vibra, hud, fase } = ctx, D = ctx.duracao, cego = !hud.isConnected, usados = new Set(), gente = ctx.jogadores.map(c => ({ ...c })); // cego: the computer's copy in training, nobody sees it
  for (const c of gente) { if (usados.has(c.w)) c.w = Object.keys(WHO).find(w => !gente.some(o => o.w === w)) || c.w; usados.add(c.w); } gente.sort((a, b) => (b.i === eu) - (a.i === eu) || a.k - b.k);
  const jog = new Map(ctx.jogadores.map(c => [c.i, R.criarJogador(D)])), meu = jog.get(eu), relogios = [], GUARDA = 'arcade-basquete-ritmo';
  let guardado = 0; try { if (!cego) guardado = Number(localStorage.getItem(GUARDA)); } catch { /* private mode */ } const pulso = R.criarPulso(guardado || R.RITMO), habito = R.criarHabito();
  let mudou = true, chega = Infinity; const conta = () => { if (mudou) { mudou = false; chega = R.chegada([...jog.values()]); } }; // chega: when somebody had 50
  let acabou = false, fimEm = 0, festeja = false, vistos = '', volta = 0, reta = false, tique = 6;

  // ---------------------------------------------------------------- stage
  const palco = cego ? null : arena.palcoDeJogo(); let cena = null, tags = [], pops = [];
  if (!cego) {
    const V = (x, y, z) => new ctx.THREE.Vector3(x, y, z), topo = R.ARO_Y + R.TAB.alto; palco.camera({ pontos: [V(-2.45, topo + 0.55, R.TAB.z), V(2.45, topo + 0.55, R.TAB.z), V(0, 0.05, 0.75)], el: 9, faixa: [0.15, 0.965], margem: 0.99, fov: 40 });
    cena = await criarCena({ palco, gente, som, vibra, eu });
    const caixa = document.createElement('div'); caixa.innerHTML = `<style>.bq-p{position:absolute;left:0;top:0;opacity:0;display:flex;align-items:center;gap:5px;font:400 28px/1 'Lilita One',Fredoka,sans-serif;-webkit-text-stroke:5px #2b1255;paint-order:stroke fill;will-change:transform}.bq-p.eu{font-size:44px;-webkit-text-stroke-width:7px}.bq-p img{width:25px;height:25px;border-radius:50%;box-shadow:0 0 0 3px #2b1255}.bq-p.eu img{width:36px;height:36px;box-shadow:0 0 0 4px #2b1255}.bq-t{position:absolute;left:0;top:0;transition:opacity .35s}</style>${'<div class="bq-p"></div>'.repeat(gente.length)}`; hud.append(caixa); cena.caixa = caixa;
    pops = [...caixa.querySelectorAll('.bq-p')].map(e => ({ e, t: 9 })); tags = gente.map(c => { const e = document.createElement('span'); e.className = 't-nome bq-t'; e.textContent = c.i === eu ? 'Você' : c.n; caixa.append(e); return e; });
  }
  /** Points jump out beside the board, never over the hoop, with the face and the colour of who scored. Each player has a height of their own, so two numbers never touch. */
  function pop(k, pts) {
    const o = pops[k], w = gente[k].w, W = document.getElementById('arena').clientWidth, h = cena.alvo.position, [esq] = palco.naTela(h.x - R.TAB.larg, h.y + 1.6, R.TAB.z), [dir] = palco.naTela(h.x + R.TAB.larg, h.y + 1.6, R.TAB.z), largo = esq > W - dir ? -1 : 1, aperta = Math.min(esq, W - dir) < 66;
    const lado = aperta || !k ? largo : k % 2 ? -largo : largo; // room on both sides: me on one, the others share; hoop to one side: everybody on the free side
    o.e.className = 'bq-p' + (k ? '' : ' eu'); o.e.style.color = '#' + WHO[w].c.toString(16).padStart(6, '0'); o.e.innerHTML = `<img src="img/rosto-${w}.jpg" alt="">+${pts}`; o.t = 0; const meia = k ? 38 : 52; o.x = lado < 0 ? Math.max(meia, esq - meia + 4) : Math.min(W - meia, dir + meia - 4); o.y = palco.naTela(0, R.ARO_Y + 1.6, R.TAB.z)[1] + 8 + (k ? 6 + k * 40 : 0);
  }
  function anima(dt) { for (const o of pops) { if (o.t > 0.9) continue; o.t += dt; const u = Math.min(1, o.t / 0.16), e = u < 1 ? u * (1 + 1.1 * (1 - u)) : 1 + 0.12 * Math.exp(-14 * (o.t - 0.16)) * Math.cos(30 * (o.t - 0.16)), some = Math.max(0, (o.t - 0.62) / 0.26); o.e.style.opacity = Math.max(0, 1 - some); o.e.style.transform = `translate(${o.x.toFixed(1)}px,${(o.y - o.t * 46).toFixed(1)}px) translate(-50%,-50%) scale(${(e * (1 - some * 0.3)).toFixed(3)})`; } }

  // ---------------------------------------------------------------- my throws
  let ultimo = -1e9, fila = null; const dedos = new Map(), cedo = new Set(), segue = { x: 0, y: 0 }, cv = document.getElementById('arena');
  /** x = where the line of the flick passes at the depth of the hoop; s = strength in thousandths. */
  function arremessa(x, s) {
    if (!joga || acabou) return false; const t = Math.round(fase()); if (t < 0 || t > Math.min(D, chega)) return false; if (t - ultimo < R.RECARGA) { fila = { x, s, em: performance.now() }; return false; } // too soon: it leaves as soon as the ball is in the hand
    const a = [t, R.mira(x), s]; if (!meu.poe(a)) return false; ultimo = t; fila = null; mudou = true; ctx.enviar({ l: [a] }); if (cena) { conta(); cena.lanca(0, meu.feitos.find(e => e.t === t), t); } return true;
  }
  /** Flick that started at (sx, sy) -> x at the depth of the hoop. */
  function alvoDe(dir, sx, sy) { const c = R.cesta(fase(), D), [hx, hy] = palco.naTela(c[0], c[1], R.ARO_Z), [bx, by] = palco.naTela(0, cena.T[0].mao.y, 0); return habito({ dir, sx, sy }, { bx, by, hx, hy, cx: bx, ppu: palco.naTela(1, c[1], R.ARO_Z)[0] - bx }); }
  /** When the finger was there, not when this code ran: a late frame must not change the speed of the flick. */
  const quando = () => { const t = window.event?.timeStamp, a = performance.now(); return t > 0 && t <= a + 1 && a - t < 500 ? t : a; };
  const guia = () => { let g = null; for (const d of dedos.values()) if (!g || d.em > g.em) g = d; segue.x = g ? Math.max(-0.22, Math.min(0.22, g.dx * 0.004)) : 0; segue.y = g ? -0.16 + Math.max(-0.1, Math.min(0.34, -g.dy * 0.004)) : 0; };
  const dedo = {
    inicio(p) { if (acabou || !cena) return; dedos.set(p.id, { em: performance.now(), pts: [[quando(), p.x, p.y]], x0: p.x, y0: p.y, x: p.x, y: p.y, dx: 0, dy: 0 }); cena.T[0].b.aperta(1.5); guia(); },
    move(p) { const d = dedos.get(p.id); if (!d) return; d.pts.push([quando(), p.x, p.y]); if (d.pts.length > 40) d.pts.splice(1, 1); d.dx = p.x - d.x0; d.dy = p.y - d.y0; if (p.y > d.y) { d.y = p.y; d.x = p.x; d.pts.splice(0, d.pts.length - 1); } guia(); }, // pulled down first: the flick starts at the lowest point
    fim(p) { const d = dedos.get(p.id); dedos.delete(p.id); guia(); if (!d || p.cancelado || acabou || fase() < 0) return; d.pts.push([quando(), p.x, p.y]); const g = R.gesto(d.pts, cv.clientHeight || 852); if (!g) return; const s = R.forca(g.v, pulso.v); pulso.ouve(g.v); arremessa(alvoDe(g.dir, d.x, d.y), s); },
  };
  ctx.toque(dedo);
  // The shell only hands over touches that start after "Já!". A finger that was already waiting on the glass is followed here.
  const espera = { pointerdown(e) { const f = fase(); if (joga && f < 0 && f > -3000) { cedo.add(e.pointerId); dedo.inicio({ id: e.pointerId, x: e.clientX, y: e.clientY }); } } }; for (const [ev, h] of [['pointermove', 'move'], ['pointerup', 'fim'], ['pointercancel', 'fim']]) espera[ev] = (e) => { if (!cedo.has(e.pointerId)) return; if (h === 'fim') cedo.delete(e.pointerId); dedo[h]({ id: e.pointerId, x: e.clientX, y: e.clientY, cancelado: ev === 'pointercancel' }); };
  if (!cego) for (const k in espera) cv.addEventListener(k, espera[k]);

  // ---------------------------------------------------------------- facts
  function junta(id, l, mostra) { // throws of one person, from anywhere: whatever is new goes in
    const J = jog.get(id); if (!J || !Array.isArray(l)) return; const novos = l.slice(0, 200).filter(a => J.poe(a)); if (!novos.length) return; mudou = true; if (!mostra || !cena) return;
    conta(); const f = fase(); for (const a of novos) { const e = J.feitos.find(e => e.t === a[0]); if (e && f < e.em + 200) cena.lanca(gente.findIndex(c => c.i === id), e, f); }
  }
  const pontos = (id) => { conta(); return jog.get(id)?.pontos(acabou ? chega : Math.min(chega, fase())) ?? 0; }, tudo = () => ({ l: meu.lista });
  function repete() { // the last throws, and in turns an older stretch: whatever was lost comes back within seconds
    const L = meu.lista; if (!L.length) return; const ini = repete.par ? volta : Math.max(0, L.length - LOTE); if (ctx.enviarFluxo({ l: L.slice(ini, ini + LOTE) }, 'r', 1.4)) { repete.par = !repete.par; if (repete.par) volta = volta + LOTE < L.length ? volta + LOTE : 0; }
  }
  const mem = {};
  if (!cego) await palco.preparar();
  return {
    jog, cena, palco, arremessa, alvoDe,
    quadro(dt, f) {
      if (joga && !acabou && f > 0) { repete(); if (fila && performance.now() - fila.em < 400 && f - ultimo >= R.RECARGA) arremessa(fila.x, fila.s); }
      conta(); const P = gente.map(c => jog.get(c.i).pontos(Math.min(chega, f))), topo = Math.max(...P), t = P.join(); if (t !== vistos) { vistos = t; ctx.placar(); }
      if (f > chega + 260 && !acabou) ctx.acabar();
      if (cego) return; const resta = D - f;
      if (topo >= R.ALVO * 0.8 && !reta && !acabou) { reta = true; som('turbo_boost', {}); vibra([20, 30, 40]); } if (f > 0 && resta > 0 && Math.ceil(resta / 1000) < tique) { tique = Math.ceil(resta / 1000); if (tique <= 5) som('count_tick', {}); }
      cena.quadro(dt, f, { D, acabou, reta, dedo: segue, pessoas: gente.map((c, k) => { const J = jog.get(c.i); return { seq: J.sequencia(f), ult: J.ultimo }; }) }); for (const [k, e] of cena.avisos.splice(0)) { const q = jog.get(gente[k].i).feitos.find(x => x.t === e.t) || e; if (q.pts && q.em <= chega) pop(k, q.pts); } anima(dt); if (festeja) cena.festa(dt);
      if (f < 3200) { const o = f > -2600 && f < 900 ? '1' : '0'; tags.forEach((e, k) => { if (e.style.opacity !== o) e.style.opacity = o; const p = cena.T[k], [x, y] = (k === 3 ? palco.naTela(p.x, p.mao.y + 0.8, p.z) : palco.naTela(p.x, k ? p.h * 0.5 : 0.32, p.z + (k ? 0.95 : 0.6))); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; }); }
    },
    receber(de, d) { if (d && typeof d === 'object' && de !== eu) junta(de, d.l, true); },
    pontos,
    texto(id) { conta(); const f = fase(); return String(jog.get(id)?.pontos(Math.min(chega, fimEm && performance.now() - fimEm > 1050 ? Infinity : f)) ?? 0); }, // the label waits for the ball to fall, also after the whistle
    aoAcabar() { acabou = true; fimEm = performance.now(); dedos.clear(); guia(); if (joga) { ctx.enviar(tudo()); relogios.push(setTimeout(() => ctx.enviar(tudo()), 140), setTimeout(() => ctx.enviar(tudo()), 300)); } if (!cego) try { localStorage.setItem(GUARDA, pulso.v.toFixed(3)); } catch { /* private mode */ } ctx.placar(); },
    festa(ids) { festeja = true; if (cena) cena.comemora(gente.map((c, k) => (ids.includes(c.i) ? k : -1)).filter(k => k >= 0)); },
    resumo: () => gente.map(c => [c.i, jog.get(c.i).lista]),
    restaurar(x) { if (!Array.isArray(x)) return; for (const e of x.slice(0, 4)) if (Array.isArray(e)) junta(e[0], e[1], false); if (meu) ultimo = Math.max(ultimo, meu.ultimo); }, // my old throws join the ones made since the page came back
    robo(f, h = 1) { if (!joga || acabou) return; const a = R.pensa(f, D, h, mem); if (a) arremessa(a.x, R.forca(a.v, R.RITMO)); },
    fim() { relogios.forEach(clearTimeout); if (cego) return; for (const k in espera) cv.removeEventListener(k, espera[k]); cena.caixa.remove(); cena.fim(); palco.fechar(); },
  };
}
