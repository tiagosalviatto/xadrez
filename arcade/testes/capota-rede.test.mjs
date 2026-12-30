// node arcade/testes/capota-rede.test.mjs [matches per case] [only: estouros | justica | some]: Capotagem on a bad network.
// 1. A burst is shown under the same rule as in capota-cena.js: never taken back, same score on every phone; how long it waits.
// 2. Fairness in a duel between equals: host, seat, phone at 20 or 30 frames per second.
// 3. A phone the room loses sight of for a moment stays in the game; whoever left for good does not win.
import * as R from '../src/jogos/capota-regra.js';
import { capota, pessoa } from './capota-banco.mjs';
import { banco, rng } from './compasso-banco.mjs';
const N = Number(process.argv[2]) || 12, so = process.argv[3]; let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok   ' : ' FALHA ') + t); if (!c) falhas++; }, med = (L, p = 0.5) => { L = Float64Array.from(L).sort(); return L[Math.min(L.length - 1, Math.floor(L.length * p))] ?? 0; };
/** Whole match. h[k]: skill of each. cada(phone): after every frame. */
function partida(q, h, o, cada, ate = 150000) {
  const r = rng(o.sem * 91 + 7), B = banco({ q, monta: capota(q), ...o }), G = h.map((x, k) => pessoa(q, k, x, r)), visto = Array(q).fill(-1), fila = h.map(() => []), tela = []; // tela: what a slow screen keeps showing between its frames
  if (o.fps20 !== undefined) B.fones[o.fps20].passo = 1000 / o.lento; let t = 0;
  while (t < ate && !B.fones.every(p => !p.vivo || !p.on || p.c.firme[R.PARTIDA] === R.FIM)) { t += 500; B.corre(t, {
    toque(p, f) { const L = fila[p.k]; while (L.length && L[0].t <= B.t) { const c = L.shift().c; p.c.comanda(c, f); } }, // the thumb does not wait for the frames
    quadro(p, f) { if (f < 0) return; const n = p.c.n; if (n > visto[p.k]) { while (visto[p.k] < n) { visto[p.k]++; const na = visto[p.k] === n ? p.c.estado : tela[p.k] || p.c.estado; G[p.k].ve(na, visto[p.k]); } tela[p.k] = Float64Array.from(p.c.estado); const c = G[p.k].manda(n); if (c && (o.foi !== p.k || B.t < 15000)) fila[p.k].push({ t: B.t + r() * 16, c }); } cada && cada(p, B); },
  }); }
  return B;
}
if (!so || so === 'estouros') for (const [atraso, perda] of [[60, 0.02], [120, 0.02], [180, 0.02], [250, 0.05]]) for (const q of [2, 4]) {
  let vistos = 0, desfeitos = 0, iguais = 0, sustos = 0; const espera = [], msgs = [], salta = [];
  for (let m = 0; m < N; m++) {
    const reg = {}, dep = {}, ant = {};
    const B = partida(q, Array(q).fill(0.6), { sem: m + 1, atraso, perda, host: m % q }, (p, B) => {
      const s = p.c.estado; for (let k = 0; k < q; k++) {
        const b = k * R.P, id = p.k + '.' + k, x = reg[id] ??= { on: false, ate: 0 }, md = s[b + R.MODO];
        if (md === R.INCHA && !x.i) x.i = s[b + R.DESDE]; if (md === R.ANDA && x.i && !x.on) { sustos++; x.i = 0; }
        if (!x.on && R.podeMostrar(s, k, p.c.firmeEm)) { x.on = true; x.c = s[b + R.DESDE]; x.i = 0; vistos++; espera.push((p.c.n - x.c) / 60 * 1000); dep[id + '.' + x.c] = 1; }
        else if (x.on && md !== R.FORA) { x.on = false; if (md !== R.ANDA || s[b + R.DESDE] < x.c + R.TICKS.fora - 1) desfeitos++; }
        const v = p.c.ve(k), a = ant[id]; if (a && a[3] === v[3] && md === R.ANDA) salta.push(Math.hypot(v[0] - a[0], v[1] - a[1]) - Math.hypot(s[b + 4], s[b + 5]) * (B.t - a[4]) / 1000); ant[id] = [v[0], v[1], 0, v[3], B.t];
      }
    });
    B.corre(B.t + 1500); if (new Set(B.fones.map(p => String([...p.c.firme.subarray(R.PTS, R.PTS + q)]))).size === 1) iguais++; B.enviadas.forEach(e => msgs.push(e / B.t * 1000));
  }
  console.log(`         ${atraso} ms, perda ${perda * 100}%, ${q} pessoas: ${desfeitos} de ${vistos} estouros desfeitos; sustos (inchou e voltou) ${sustos}; espera além do combinado: mediana ${med(espera).toFixed(0)} ms, p90 ${med(espera, 0.9).toFixed(0)}, máx ${med(espera, 1).toFixed(0)}; correção por quadro p99,9 ${med(salta, 0.999).toFixed(2)}; ${(msgs.reduce((a, b) => a + b, 0) / msgs.length).toFixed(1)} mensagens/s`);
  ok(!desfeitos && vistos > 20, 'estouro mostrado nunca é desfeito'); ok(iguais === N, `mesmo placar em todos (${iguais} de ${N})`);
}
if (!so || so === 'justica') { const M = N * 25;
  const duelo = (nome, monta) => { let v = 0, t = 0; for (let m = 0; m < M; m++) { const [o, quem] = monta(m), B = partida(2, [0.6, 0.6], { sem: m + 1, atraso: 100, perda: 0.01, ...o }), f = B.fones[0].c.firme, a = f[R.PTS + quem], b = f[R.PTS + 1 - quem]; if (a !== b) { t++; if (a > b) v++; } } const p = 100 * v / t; ok(p >= 45 && p <= 55, `${nome}: ${p.toFixed(1)}% de ${t} duelos`); };
  duelo('anfitrião vence', (m) => [{ host: m & 1 }, m & 1]); duelo('lugar da esquerda vence', (m) => [{ host: m & 1 }, 0]);
  for (const fps of [30, 20]) duelo(`celular a ${fps} quadros vence`, (m) => [{ host: (m >> 1) & 1, fps20: m & 1, lento: fps }, m & 1]);
}
if (!so || so === 'some') for (const q of [2, 3, 4]) {
  let fora = 0, vence = 0, pior = 0; for (let m = 0; m < N; m++) { const foi = m % 3 === 2, some = {}; const B = partida(q, Array(q).fill(0.6), { sem: m + 1, atraso: 90, foi: foi ? 1 : -1 }, (p, B) => { B.fones[1].on = foi ? B.t < 15000 : B.t % 5000 > 1200; if (foi) return; const s = p.c.estado; if (s[R.PARTIDA] || p.k) return; for (let k = 0; k < q; k++) { some[k] = s[k * R.P + R.MODO] === R.FORA ? (some[k] || 0) + 1 : 0; pior = Math.max(pior, some[k]); } }); const f = B.fones[0].c.firme; if (foi && f[R.PTS + 1] >= R.ALVO[q]) vence++; if (!foi && B.fones[0].c.firme[R.P + R.MODO] === R.FORA && !f[R.PARTIDA]) fora++; }
  ok(!vence, `${q} pessoas: quem foi embora não vence`); ok(!fora && pior < 160, `sinal piscando: ausência mais longa da pista ${(pior / 60).toFixed(1)} s`);
}
console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
