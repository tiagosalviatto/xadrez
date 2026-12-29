// partida.js: everything a match has in common, whatever the game: instructions, 3-2-1, clock, live score, result, recording.
// The game itself is src/jogos/<g>.js (contract: src/jogos/CONTRATO.md).
import { jogoDe } from './catalogo.js';
const FINAL = 4200; // ms of banner before the result card
export async function carregar(g) { for (let i = 0; ; i++) try { return await import(`./jogos/${g}.js${i ? '?t=' + i : ''}`); } catch (e) { if (i > 3) throw e; await new Promise(k => setTimeout(k, 300 * 2 ** i)); } } // a browser may remember a failed import: change the address

export function criarPartida({ m, eu, sala, rede, arena, som, vibra, faixa, tela, rosto, esc, robo, habil = 1, cego = false, aoFim }) { // habil: 0..1, how well robo() plays; cego: the computer player, no fingers
  const info = jogoDe(m.g), gente = m.j.map((i, k) => { const c = sala.estado.s.find(x => x.i === i) || { i, n: 'Saiu', w: 'bolota' }; return { i, n: c.n, w: c.w, k }; }), joga = m.j.includes(eu), hz = Math.min(20, Math.max(2, Number(new URLSearchParams(location.search).get('hz')) || 8));
  let mod = null, jogo = null, t0 = m.t0, acabou = false, morta = false, conta = null, oficial = null, falta = false, pedidos = 0, falhas = 0, ultimoEnvio = {}, fila = [], pediu = -1e9; const atrasos = [], limpar = [];
  const fase = () => { const q = sala.estado && sala.estado.m; if (q && q.k === m.k) t0 = q.t0; return sala.relogio - t0; };
  const semente = (sal = '') => { let h = 2166136261; for (const c of m.k + sal) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return () => { h = (h + 0x6D2B79F5) >>> 0; let t = Math.imul(h ^ (h >>> 15), h | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const cv = document.getElementById('arena');
  // Touches on the stage. f: { inicio(p), move(p), fim(p) }, p = { x, y, dx, dy, dist, ms, id }, dx/dy from the start of the touch.
  function toque(f) {
    if (cego) return;
    const D = new Map(), pt = (e) => { const d = D.get(e.pointerId), dx = e.clientX - d.x, dy = e.clientY - d.y; return { id: e.pointerId, x: e.clientX, y: e.clientY, dx, dy, dist: Math.hypot(dx, dy), ms: performance.now() - d.t, d }; };
    const ev = { pointerdown(e) { if (!joga || acabou || fase() < 0) return; try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic */ } D.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() }); f.inicio && f.inicio(pt(e)); }, pointermove(e) { if (D.has(e.pointerId) && f.move) f.move(pt(e)); }, pointerup(e) { if (D.has(e.pointerId)) { const p = pt(e); D.delete(e.pointerId); f.fim && f.fim(p); } }, pointercancel(e) { if (D.has(e.pointerId)) { const p = pt(e); p.cancelado = true; D.delete(e.pointerId); f.fim && f.fim(p); } } };
    for (const [k, g] of Object.entries(ev)) { cv.addEventListener(k, g); limpar.push(() => cv.removeEventListener(k, g)); }
  }
  const ctx = {
    THREE: arena.THREE, arena, eu, joga, jogadores: gente, q: gente.length, duracao: m.d, chave: m.k, hz, semente, fase, toque, som, vibra, faixa, esc,
    get hud() { return tela.hud; }, anfitriao: () => sala.anfitriao, get idAnfitriao() { return sala.estado && sala.estado.h; }, online: (i) => !!sala.estado.s.find(c => c.i === i && c.on), relogio: () => sala.relogio,
    enviar(d) { return joga && rede().enviar('jg', { k: m.k, c: Math.round(sala.relogio), d }); },
    // At most `hz` per second and only when it changed (or once a second). `canal` separates streams.
    enviarFluxo(d, canal = 'a', taxa = hz) { const n = performance.now(), u = ultimoEnvio[canal] || { em: -1e9, s: '' }; if (n - u.em < 1000 / taxa) return false; const s = JSON.stringify(d); if (s === u.s && n - u.em < 1000) return false; ultimoEnvio[canal] = { em: n, s }; return ctx.enviar(d); },
    placar() { gente.forEach(c => tela.ponto(c, jogo ? (jogo.texto ? jogo.texto(c.i) : jogo.pontos(c.i)) : 0)); },
    acabar() { if (!acabou) terminar(); },
  };
  function terminar() {
    acabou = true; if (jogo && jogo.aoAcabar) jogo.aoAcabar(); setTimeout(() => { if (sala.anfitriao && jogo) { oficial = Object.fromEntries(gente.map(c => [c.i, Math.round(jogo.pontos(c.i))])); rede().enviar('placar', { k: m.k, p: oficial }); } }, 650); setTimeout(final, 1100); // time for the last messages to land
  }
  function final() {
    if (morta) return; const p = (i) => (oficial && Number.isFinite(oficial[i]) ? oficial[i] : Math.round(jogo ? jogo.pontos(i) : 0)), r = gente.map(c => ({ ...c, p: p(c.i), t: jogo && jogo.texto ? jogo.texto(c.i) : String(p(c.i)) })).sort((a, b) => b.p - a.p), topo = r[0].p, emp = r.filter(x => x.p === topo).length > 1, venci = joga && p(eu) === topo;
    faixa(!joga ? 'Fim!' : emp && venci ? 'Empate!' : venci ? 'Vitória!' : 'Fim!', '', venci); som(venci ? 'qualified_fanfare' : 'eliminated_honk', {}); vibra(venci ? [40, 60, 40, 60, 120] : 60); if (jogo && jogo.festa) jogo.festa(r.filter(x => x.p === topo).map(x => x.i));
    resultado = { k: m.k, g: m.g, r, joga }; setTimeout(() => P.fim(false), FINAL);
  }
  let resultado = null, cedoEm = 0;
  function quadro(t, dt) {
    if (morta) return; const f = fase();
    if (jogo) { try { jogo.quadro(Math.min(0.05, dt), f, t); } catch (e) { if (falhas++ < 3) console.error(e); } // a bug in one game must not freeze the clock and the result
      if (robo && f > 0 && !acabou && jogo.robo && t - (quadro.r || 0) > 120) { quadro.r = t; jogo.robo(f, habil); } }
    if (f < 0) { tela.instrucao(f < -3050, sala.estado.m); const n = Math.ceil(-f / 1000); if (n !== conta && n <= 3) { conta = n; faixa(String(n)); som('count_tick', {}); vibra(10); } }
    else if (conta !== 0) { conta = 0; tela.instrucao(false); if (f < 2500) { faixa('Já!', '', true, 700); som('count_go', {}); vibra(40); } ctx.placar(); if (f > 2500) pedir(); }
    if (falta && performance.now() - pediu > 1600 && !acabou && pedidos < 6) pedir();
    tela.relogio(Math.max(0, m.d - Math.max(0, f))); if (f > m.d && !acabou) { if (f > m.d + 3500 && !oficial) return P.fim(true); terminar(); } // back from the background after the end: no made-up result
  }
  const pedir = () => { falta = true; if (performance.now() - pediu > 1500 && sala.estado.s.filter(c => c.on).length > 1) { pediu = performance.now(); pedidos++; rede().enviar('pede', { k: m.k }); } }; // came in late (page reloaded): ask for the state
  const P = {
    k: m.k, g: m.g, cedo: () => !acabou && fase() < m.d - 800, get jogo() { return jogo; }, get resultado() { return resultado; }, get atrasos() { return atrasos; }, fase, robo: () => jogo && jogo.robo && jogo.robo(fase()),
    receber(ev, x, de) {
      if (morta || x.k !== m.k) return; if (ev === 'placar') { if (sala.estado && de === sala.estado.h && x.p && typeof x.p === 'object') { oficial = x.p; if (!acabou) terminar(); } return; }
      if (ev === 'pede') { const outro = sala.estado && de === sala.estado.h && (sala.estado.s.find(c => c.on && c.i !== de && m.j.includes(c.i)) || {}).i === eu; if ((sala.anfitriao || outro) && jogo && jogo.resumo) rede().enviar('resumo', { k: m.k, c: Math.round(sala.relogio), to: de, d: jogo.resumo() }); return; }
      if (ev === 'resumo') { if (x.to === eu && falta && x.d && Number.isFinite(x.c) && jogo && jogo.restaurar) { falta = false; try { jogo.restaurar(x.d, sala.relogio - x.c); } catch (e) { console.error(e); } ctx.placar(); } return; }
      if (de === eu || !m.j.includes(de) || !Number.isFinite(x.c)) return; const a = Math.max(0, sala.relogio - x.c); atrasos.push(a); if (atrasos.length > 900) atrasos.shift(); if (!jogo) { if (fila.length < 200) fila.push([de, x]); return; } try { jogo.receber(de, x.d, a); } catch (e) { console.error(e); } // a broken message never stops the match
    },
    fim(seco) { if (morta) return; morta = true; limpar.forEach(f => f()); arena.cadaQuadro(null); try { jogo && jogo.fim(); } catch (e) { console.error(e); } faixa(''); tela.instrucao(false); if (!seco) sala.encerrar(m.k); aoFim(P, seco); },
  };
  tela.montar(info, gente, joga); tela.instrucao(fase() < -3050, m); arena.cadaQuadro(quadro);
  (async () => { try { mod = await carregar(m.g); if (morta) return; const j = await mod.criar(ctx); if (morta) return j.fim(); jogo = j; for (const [de, x] of fila) try { jogo.receber(de, x.d, sala.relogio - x.c); } catch (e) { console.error(e); } fila = []; ctx.placar(); if (fase() > 1500) pedir(); } catch (e) { console.error(e); if (!morta) { P.erro = true; P.fim(true); } } })();
  return P;
}
