// node arcade/testes/piao-some.test.mjs : nobody disappears from the bowl because the room lost sight of a phone for a moment (seen by real people with 3 phones).
import * as R from '../src/jogos/piao-regra.js';
import { piao } from './piao-banco.mjs';
import { banco, rng } from './compasso-banco.mjs';
let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok   ' : ' FALHA ') + t); if (!c) falhas++; };
for (const q of [2, 3, 4]) {
  let sumidas = 0, vivas = 0, ausenteVence = 0; for (let m = 0; m < 12; m++) {
    const r = rng(m * 5 + q), mem = Array.from({ length: q }, () => ({})), prox = Array(q).fill(0), B = banco({ q, monta: piao(q), sem: m + 1, atraso: 90 }), foi = m % 4 === 3; // every fourth match the player leaves for good instead of blinking
    B.corre(60000, {
      antes(p, f) { if (f < 0 || B.t < prox[p.k] || (foi && p.k === 1 && B.t > 9000)) return; prox[p.k] = B.t + 110; p.c.comanda(R.pensa(p.c.estado, q, p.k, p.c.n, 0.6, mem[p.k], r), f); },
      quadro(p) { B.fones[1].on = foi ? B.t < 9000 : B.t % 5000 > 1200; const s = p.c.estado; if (s[R.MODO] !== R.JOGO || p.c.n - s[R.DESDE] > 12) return; for (let k = 0; k < q; k++) s[k * R.P + R.VIVO] ? vivas++ : sumidas++; },
    });
    if (foi) { const f = B.fones[0].c.firme; if (f[R.PTS + 1] >= R.ALVO[q]) ausenteVence++; }
  }
  ok(!sumidas, `${q} pessoas, sinal piscando: ${sumidas} piões fora no começo da rodada, ${vivas} dentro`); ok(!ausenteVence, 'quem foi embora não vence');
}
console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
