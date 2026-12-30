// botao-gente.mjs: for the tests. partida() = simulated people on the live physics, without a network, seeing the field 12 steps late like eyes do.
import * as R from '../src/jogos/botao-regra.js';
export const sorte = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// steps of 1/60 s. pensa = time between two kicks; reage counts from what the eye sees and does not include the 5 steps of the network
export const COMUM = { mira: 0.05, olha: 6, pensa: [150, 330], reage: 15, le: 0.4, erro: 0.4, segue: 0.6, atento: 0.8 }, BOM = { mira: 0.028, olha: 10, pensa: [140, 290], reage: 13, le: 0.8, erro: 0.25, segue: 0.85, atento: 0.95 }, CRIANCA = { mira: 0.13, olha: 3, pensa: [150, 360], reage: 24, le: 0.1, erro: 0.75, segue: 0.2, atento: 0.55 };
/** One whole match. gente = a profile per side. Returns numbers of it. */
export function partida(q, gente, r, { limite = 180 } = {}) {
  const M = R.campo(q), s = R.inicio(M), { G, K, E } = M, mem = gente.map(() => ({})), cmd = gente.map(() => [0, 0, 0, 0, 0]), fila = [], prox = gente.map(() => r() * 8), serie = gente.map(() => 0), o = { q, gols: [], chutes: 0, noGol: 0, defesas: 0, vezes: gente.map(() => []), noMeio: 0, def: gente.map(() => 0), sofreu: gente.map(() => 0) }; const vistas = gente.map(() => null); let n = 0, vistoD = -1, modo = 0, vindo = null;
  for (; n < limite * 60 && s[G + R.MODO] !== R.FIM; n++) {
    for (let k = 0; k < q; k++) if (n >= prox[k]) { prox[k] = n + 5 + r() * 4; const a = R.pensa(M, s, k, n, gente[k], mem[k], r, cmd.map(c => c[0]), vistas); vistas[k] = a.mira || null; const g = Math.round(R.prende(a.g, -1.5, 1.5) * 100); if (a.chute) { serie[k]++; o.chutes++; o.vezes[k].push(n); } const ult = a.chute ? [g, serie[k], a.chute[0], Math.round(a.chute[1] * 100), Math.round(a.chute[2] * 100)] : [g, ...(fila.findLast(f => f[1] === k)?.[2] || cmd[k]).slice(1)]; fila.push([n + 5, k, ult]); }
    while (fila.length && fila[0][0] <= n) { const [, k, c] = fila.shift(); cmd[k] = c; }
    const b0 = s[0], b1 = s[1], b2 = s[2], b3 = s[3]; R.passo(M, s, cmd, n); const d = s[E + R.F_DEFESA * R.CF]; if (d === n && d - vistoD > 20) { vistoD = d; const l = M.lados[s[E + R.F_DEFESA * R.CF + 1]], vd = b2 * l.nx + b3 * l.nz, t = (M.A - b0 * l.nx - b1 * l.nz) / vd; if (vd > 2 && Math.abs(b0 * l.tx + b1 * l.tz + (b2 * l.tx + b3 * l.tz) * t) < R.GOL.m - 0.2) { o.defesas++; o.def[s[E + R.F_DEFESA * R.CF + 1]]++; } } else if (d === n) vistoD = d;
    if (s[G + R.MODO] !== modo) { modo = s[G + R.MODO]; if (modo) { o.gols.push([s[G + R.REDE], s[G + R.QUEM]]); o.sofreu[s[G + R.REDE]]++; } } if (s[G + R.BOLA] === 2 && s[G + R.BDESDE] === n && modo === 0 && s[G + R.BX]) o.noMeio++;
  }
  o.t = n / 60; o.p = [...s.subarray(G + R.PTS, G + R.PTS + q)]; o.relogio = s[G + R.MODO] !== R.FIM; const mx = Math.max(...o.p), e = o.p.filter(x => x === mx).length; o.venceu = o.p.map(x => (x === mx ? 1 / e : 0)); return o;
}
