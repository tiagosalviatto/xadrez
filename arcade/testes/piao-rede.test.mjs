// node arcade/testes/piao-rede.test.mjs [matches of the frame rate proof] [only: tombos | gente | robo]: what the players see and how fair it is, on the network.
// 1. Falls: shown only when compasso's certo() says so (same rule as piao-cena.js). How many are taken back, and how long they wait on the rim.
// 2. Frame rate: the same player at 20, 30 and 60 frames per second. `gente` touches at any moment, 200 ms after seeing; `robo` decides on its frames.
import * as R from '../src/jogos/piao-regra.js';
import { piao } from './piao-banco.mjs';
import { banco, rng } from './compasso-banco.mjs';
let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok   ' : ' FALHA ') + t); if (!c) falhas++; }, N = Number(process.argv[2]) || 1600, so = process.argv[3];
const med = (L, p = 0.5) => { L = Float64Array.from(L).sort(); return L[Math.min(L.length - 1, Math.floor(L.length * p))] ?? 0; };

if (!so || so === 'tombos') for (const [atraso, limite] of [[60, 0.003], [120, 0.004], [180, 0.01], [250, 0.01]]) for (const q of [2, 4]) {
  let vistas = 0, desfeitas = 0; const segura = [];
  for (let m = 0; m < 40; m++) {
    const r = rng(m * 13 + 5), mem = Array.from({ length: q }, () => ({})), prox = Array(q).fill(0), B = banco({ q, monta: piao(q), sem: m + 1, atraso, perda: 0.01 }), reg = {};
    B.corre(100000, {
      antes(p, f) { if (f < 0 || B.t < prox[p.k]) return; prox[p.k] = B.t + 100 + r() * 50; p.c.comanda(R.pensa(p.c.estado, q, p.k, p.c.n, 0.8, mem[p.k], r), f); },
      quadro(p) {
        const s = p.c.estado; if (s[R.MODO] === R.CAINDO) return;
        for (let k = 0; k < q; k++) {
          const x = reg[[p.k, k, s[R.RODADA]]] ??= {}, c = s[k * R.P + R.CAIU];
          if (s[k * R.P + R.VIVO]) { if (x.on) { x.on = false; if (!x.d) desfeitas++; x.d = true; } } else if (!x.on && p.c.n - c >= 4 && p.c.certo(c)) { x.on = true; if (!x.t) { x.t = true; vistas++; segura.push((p.c.n - c - 4) / 60 * 1000); } }
        }
      },
    });
  }
  console.log(`         ${atraso} ms, ${q} pessoas: ${desfeitas} de ${vistas} tombos desfeitos (${(100 * desfeitas / vistas).toFixed(2)}%), espera a mais na borda: mediana ${med(segura).toFixed(0)} ms, p90 ${med(segura, 0.9).toFixed(0)}, p99 ${med(segura, 0.99).toFixed(0)}`);
  ok(desfeitas / vistas <= limite, 'tombo mostrado é tombo de verdade'); if (atraso === 60) ok(med(segura, 0.9) <= 70, 'com 60 ms ninguém nota a espera');
}

const persegue = (s, k) => { const b = k * R.P, a = (1 - k) * R.P, x = s[a] - s[b], z = s[a + 1] - s[b + 1], l = Math.hypot(x, z) || 1; return [x / l * 100, z / l * 100]; };
function duelo(m, fps, modo, atraso) { // returns the points of the one with `fps` and of the one at 60
  const q = 2, l = m & 1, r = rng(m * 17 + 3), B = banco({ q, monta: piao(q), sem: m + 1, atraso, perda: 0.01, host: (m >> 1) & 1 }), mem = [{}, {}], prox = [0, 0], dedo = [[], []]; B.fones[l].passo = 1000 / fps; let fim = false;
  const visao = (p) => { // people: look at the screen now, the finger answers 200 ms later, whenever that is
    const k = p.k, s = p.c.estado, b = k * R.P, ro = Math.hypot(s[b], s[b + 1]), e = mem[k].e = (mem[k].e || 0) * 0.8 + (r() - 0.5) * 0.8; let v = persegue(s, k);
    if (ro > R.raioDe(s, q, p.c.n) - 1.2 && s[b] * s[b + 2] + s[b + 1] * s[b + 3] > 0) v = [-s[b] / ro * 100, -s[b + 1] / ro * 100]; const c = Math.cos(e), t = Math.sin(e); dedo[k].push({ t: B.t + 200, v: [v[0] * c - v[1] * t, v[0] * t + v[1] * c] });
  };
  for (let t = 0; t < 148000 && !fim;) {
    t += 500; B.corre(t, {
      toque(p, f) { if (modo !== 'gente' || f < 0) return; const L = dedo[p.k]; while (L.length && L[0].t <= B.t) p.c.comanda(L.shift().v, f); if (B.t >= prox[p.k]) { prox[p.k] = B.t + 110 + r() * 60; visao(p); } },
      quadro(p, f) { // the shell calls robo() right after the frame
        if (p.c.firme[R.MODO] === R.FIM) fim = true; if (modo === 'gente' || f < 0 || B.t < prox[p.k]) return;
        prox[p.k] = B.t + 100 + r() * 50; p.c.comanda(R.pensa(p.c.estado, q, p.k, p.c.n, 0.8, mem[p.k], r), f);
      },
    });
  }
  const f = B.fones[0].c.firme; return [f[R.PTS + l], f[R.PTS + 1 - l]];
}
for (const modo of ['gente', 'robo'].filter(m => !so || so === m)) for (const fps of [60, 30, 20]) for (const atraso of [100]) {
  let a = 0, b = 0; for (let m = 0; m < N; m++) { const [x, y] = duelo(m, fps, modo, atraso); if (x > y) a++; else if (y > x) b++; }
  const v = 100 * a / (a + b); ok(v >= 47 && v <= 53, `${modo}: ${fps} contra 60 quadros por segundo vence ${v.toFixed(1)}% (${N} partidas)`);
}
console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
