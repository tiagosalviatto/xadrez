// treino.js: training against the computer. The computer is a whole second player on this phone: its own room (sala.js), its own match (partida.js) and
// the game's own robo(), on a stage that is never drawn (arena.js `cego`). Messages go through memory, so no game needs to know about it.
import { criarSala, MASCOTES, TEMPO } from './sala.js'; import { criarPartida } from './partida.js';
const ATRASO = 35, NADA = () => {};
// A clock that stops while the phone is locked or the app is in the background: alone, nobody has to be waited for.
export function criarRelogio() { let fora = 0, some = document.hidden ? performance.now() : null; const vis = () => { if (document.hidden) some ??= performance.now(); else if (some != null) { fora += performance.now() - some; some = null; } }; document.addEventListener('visibilitychange', vis); return { agora: () => (some ?? performance.now()) - fora, fim: () => document.removeEventListener('visibilitychange', vis) }; }

export function criarTreino({ id, mascote, jogos, agora, cv, nivel, receber }) {
  let vivo = true, part = null, feita = '', arena = null, raf = 0, impar = 0, custo = 0; const tempos = new Set(), pagina = 'robo';
  const vai = (f) => { const t = setTimeout(() => { tempos.delete(t); if (vivo) f(); }, ATRASO); tempos.add(t); }, fio = (o) => JSON.parse(JSON.stringify(o));
  const redeDele = { enviar(e, m) { const c = fio(m); vai(() => receber(e, c, id, pagina)); return true; } };
  const minha = { estado: 'dentro', quedas: 0, enviadas: 0, motivo: async () => '', fechar: NADA, enviar(e, m) { minha.enviadas++; const c = fio(m); vai(() => ouve(e, c)); return true; } };
  const sala = criarSala({ eu: id, pagina, nome: 'Robô', mascote, jogos, agora, enviar: (e, m) => redeDele.enviar(e, m), mudou: () => vai(olha) });
  let deles = null; // [person, page] of the human, filled by the first message
  function ouve(e, m) {
    if (e === 'br') { if (m && m.i === id && Array.isArray(m.a) && m.a[0] === 'c') setTimeout(() => vivo && redeDele.enviar('br', { i: id, a: ['p'] }), 260); return; } // poked: hops
    if (e === 'jg' || e === 'placar' || e === 'pede' || e === 'resumo') part && part.receber(e, m, deles[0]); else sala.receber(e, m, ...deles);
  }
  const tela = { hud: document.createElement('div'), montar: NADA, ponto: NADA, relogio: NADA, instrucao: NADA };
  function olha() {
    const st = sala.estado; if (!vivo || !st || !sala.sentado) return; if (st.p && !st.p.s.includes(id)) sala.topar();
    if (part && (!st.m || st.m.k !== part.k)) { const p = part; if (st.m || p.cedo()) p.fim(true); }
    if (st.m && !part && st.m.k !== feita && arena && sala.relogio < st.m.t0 + st.m.d) { const k = feita = st.m.k; tela.hud.replaceChildren(); part = criarPartida({ m: st.m, eu: id, sala, rede: () => redeDele, arena, som: NADA, vibra: NADA, faixa: NADA, tela, rosto: () => '', esc: String, robo: true, habil: nivel(st.m.g), cego: true, aoFim(p) { if (part === p) part = null; } }); pronto(k, 0); }
  }
  function pronto(k, n) { setTimeout(() => { if (!vivo || !part || part.k !== k) return; if (part.jogo || n > 40) sala.pronto(); else pronto(k, n + 1); }, n ? 200 : 900); } // ready only when its game is built
  const relogio = setInterval(() => { if (!document.hidden) { sala.tick(); olha(); } }, 250);
  (function gira(t) { raf = requestAnimationFrame(gira); if (arena && !document.hidden && (impar ^= 1)) { const a = performance.now(); arena.passo(t); custo += (performance.now() - a - custo) * 0.02; } })(); // half the frames are enough for somebody nobody sees
  import('./arena.js').then(m => m.criarArena(cv, { cego: true })).then(a => { if (!vivo) return a.fechar(); arena = a; a.dono(id); olha(); }).catch(e => console.error(e));
  return { rede: minha, get custo() { return custo; }, get part() { return part; }, comeca(pessoa, pag) { deles = [pessoa, pag]; sala.rede(true); sala.entrar(); }, fim() { vivo = false; clearInterval(relogio); cancelAnimationFrame(raf); tempos.forEach(clearTimeout); if (part) part.fim(true); part = null; if (arena) arena.fechar(); arena = null; } };
}
export const outroMascote = (w) => { const l = MASCOTES.filter(x => x !== w); return l[Math.floor(Math.random() * l.length)]; };
