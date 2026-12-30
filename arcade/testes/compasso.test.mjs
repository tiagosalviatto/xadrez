// node arcade/testes/compasso.test.mjs: src/compasso.js under bad luck: long delays, a host that leaves, a page that reloads or sleeps, garbage,
// half the frame rate. Runs the spinning tops (real game) and a small car (angle, other state type) to show that it does not depend on the game.
import { criarCompasso, MS } from '../src/compasso.js';
import * as R from '../src/jogos/piao-regra.js';
import { piao } from './piao-banco.mjs';
import { banco, rng } from './compasso-banco.mjs';
let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok   ' : ' FALHA ') + t); if (!c) falhas++; }, med = (L, p = 0.5) => { L = Float64Array.from(L).sort(); return L[Math.min(L.length - 1, Math.floor(L.length * p))] ?? 0; };
const mao = (q, r, h = 0.7) => { const mem = Array.from({ length: q }, () => ({})), prox = new Array(q).fill(0); return (B) => (p, f) => { if (f < 0 || B.t < prox[p.k]) return; prox[p.k] = B.t + 90 + r() * 60; p.c.comanda(R.pensa(p.c.estado, q, p.k, p.c.n, h, mem[p.k], r)); }; };
const igual = (B, q, vivos = B.fones) => { const n = Math.min(...vivos.map(p => p.c.n)), f = vivos.map(p => p.c.noPasso(n)); let d = 0; for (const s of f) for (let k = 0; k < q; k++) if (s[k * R.P + R.VIVO] && f[0][k * R.P + R.VIVO]) d = Math.max(d, Math.hypot(s[k * R.P] - f[0][k * R.P], s[k * R.P + 1] - f[0][k * R.P + 1])); return d; };
// Everybody lets go: after a second all phones must hold the same state.
const assenta = (B, q) => { const t = B.t; B.corre(t + 1400, { antes: (p) => p.c.comanda(R.NADA) }); return igual(B, q, B.fones.filter(p => p.vivo)); };

// ---- delay
for (const [atraso, perda] of [[60, 0.01], [120, 0.02], [250, 0.02], [180, 0.1]]) {
  const E = [], q = 4; let pior = 0; for (let m = 0; m < 6; m++) { const r = rng(m + 3), B = banco({ q, monta: piao(q), atraso, perda, sem: m + 40, relogio: 0 }), dedo = mao(q, r)(B); for (let t = 0; t < 30000; t += 250) { B.corre(t, { antes: dedo }); const s = B.fones.map(p => p.c); for (let a = 1; a < q; a++) if (s[a].estado[R.RODADA] === s[0].estado[R.RODADA]) for (let k = 0; k < q; k++) if (s[a].estado[k * R.P + R.VIVO]) E.push(Math.hypot(s[a].ve(k)[0] - s[0].ve(k)[0], s[a].ve(k)[1] - s[0].ve(k)[1]) / (2 * R.RAIO)); } pior = Math.max(pior, assenta(B, q)); }
  console.log(`         ${atraso} ms, perda ${perda}: dois celulares no mesmo instante diferem (em piões) mediana ${med(E).toFixed(3)}, p95 ${med(E, 0.95).toFixed(3)}, p99 ${med(E, 0.99).toFixed(3)}; parados, ${pior.toFixed(4)}`); ok(pior < 0.02, 'soltando o dedo, todos ficam iguais'); if (atraso <= 120) ok(med(E, 0.95) < 0.5, 'menos de meio pião em 95%');
}

// ---- wild finger: opposite directions all the time
{ const q = 2, r = rng(8), J = []; let pico = 0; const B = banco({ q, monta: piao(q), sem: 5 }); const ant = {}; B.corre(40000, { antes(p, f) { if (f > 0 && r() < 0.25) p.c.comanda([r() * 200 - 100, r() * 200 - 100]); }, quadro(p) { const s = p.c.estado, k = 1 - p.k, v = p.c.ve(k), a = ant[p.k]; if (a && a[2] === v[2] && s[R.MODO] === 0) J.push(Math.hypot(v[0] - a[0], v[1] - a[1]) - Math.hypot(s[k * R.P + 2], s[k * R.P + 3]) * MS / 1000); ant[p.k] = [...v]; } }); for (const o of B.porSegundo) pico = Math.max(pico, ...Object.values(o)); let m = 0; for (const v of J) m = Math.max(m, v); console.log(`         dedo doido: ${(B.enviadas[0] / 40).toFixed(1)} e ${(B.enviadas[1] / 40).toFixed(1)} mensagens/s, pico ${pico}, correção máxima ${(m / 1.48).toFixed(3)} de pião`); ok(m / 1.48 < 0.25 && B.enviadas.every(e => e / 40 < 9), 'dedo doido cabe na cota e não faz saltar'); }

// ---- the host leaves, a page reloads, a page sleeps
{
  const q = 3, r = rng(21), B = banco({ q, monta: piao(q), sem: 9 }), dedo = mao(q, r)(B); B.corre(12000, { antes: dedo }); const antes = B.fones[1].c.estado[R.RODADA];
  B.fones[0].on = B.fones[0].vivo = false; B.corre(14000, { antes: dedo }); B.host = 1; B.corre(16000, { antes: dedo }); const pontosDele = B.fones[1].c.firme[R.PTS]; B.corre(30000, { antes: dedo }); const s = B.fones[1].c.estado; ok(s[R.RODADA] > antes && assenta(B, q) < 0.02, 'anfitrião sai: 2 s sem ninguém, outro assume, todos iguais'); ok(s[R.CAIU] !== -2 && B.fones[1].c.firme[R.PTS] === pontosDele, 'quem saiu fica parado na tigela, à vista, e não ganha ponto');
  const velho = B.fones[2], pts = [...B.fones[1].c.estado.subarray(R.PTS, R.PTS + q)].join(); B.novo(2); velho.c.restaurar(JSON.parse(JSON.stringify(B.fones[1].c.resumo()))); B.corre(B.t + 300, { antes: dedo }); ok([...velho.c.estado.subarray(R.PTS, R.PTS + q)].join() === pts, 'página recarregada: placar de volta em 0,3 s'); B.corre(B.t + 3000, { antes: dedo }); ok(assenta(B, q) < 0.02, 'e joga igual aos outros');
  B.novo(2); B.corre(B.t + 1500, { antes: dedo }); ok(assenta(B, q) < 0.02, 'recarregada sem resumo: a foto seguinte do anfitrião resolve');
  B.fones[2].dorme = B.t + 6000; B.corre(B.t + 7500, { antes: dedo }); ok(assenta(B, q) < 0.02, 'página 6 s escondida, recebendo mensagens: volta igual');
  B.fones[2].dorme = B.t + 25000; B.fones[2].vivo = true; B.corre(B.t + 27000, { antes: dedo }); ok(assenta(B, q) < 0.02, '25 s escondida: volta igual');
  B.fones[0].vivo = B.fones[0].on = true; B.novo(0); B.corre(B.t + 9000, { antes: dedo }); ok(assenta(B, q) < 0.02 && B.fones[1].c.lista[0].at(-1).v[2] !== 1, 'quem saiu volta e recebe comando de novo');
}
// ---- garbage
{ const q = 2, B = banco({ q, monta: piao(q), sem: 2, perda: 0 }), dedo = mao(q, rng(4))(B); B.corre(5000, { antes: dedo }); const c = B.fones[1].c, f = c.resumo().f, ruim = [null, 1, 'x', {}, { i: 1 }, { i: [null, [1], ['a', [1, 1]], [1e12, [1, 1]], [-4, [1, 1]], [NaN, [1, 1]], [400, null], [400, ['a', 1]]] }, { f: null }, { f: [] }, { f: [1, 2, 3] }, { f: [f[0], f[1].slice(1), f[2]] }, { f: [f[0], f[1], [null, null]] }, { f: [NaN, f[1], f[2]] }, { f: [1e9, f[1], f[2]] }, { f: [f[0], f[1].map(() => 'a'), f[2]] }]; for (const x of ruim) for (const h of [true, false]) c.receber(0, x, h); c.receber(9, { i: [[300, [1, 1]]] }, false); B.corre(9000, { antes: dedo }); ok(assenta(B, q) < 0.02 && c.estado.every(Number.isFinite), 'mensagem quebrada não muda nada'); }
// ---- a false state, well formed: from the host or as the answer to a reloaded page
{
  const q = 3, joga = (nome, ataque) => {
    const B = banco({ q, monta: piao(q), sem: 3, atraso: 100, perda: 0 }), dedo = mao(q, rng(4))(B); B.corre(5000, { antes: dedo }); const c = B.fones.map(p => p.c), passos = c[1].medida.passos; ataque(c, B); B.corre(5100, { antes: dedo }); const gasto = c[1].medida.passos - passos; B.corre(9000, { antes: dedo });
    const longe = Math.max(...B.fones.map(p => Math.abs(p.c.n - B.fase(p) / MS))); ok(longe < 3 && gasto < 1200 && assenta(B, q) < 0.02 && new Set(c.map(x => [...x.firme.subarray(R.PTS, R.PTS + q)].join())).size === 1, nome);
  };
  const foto = (c, muda) => { const f = c[0].resumo().f; muda(f); return f; };
  for (const [nome, n] of [['passo 1e9', () => 1e9], ['14 s à frente', (n) => n + 890], ['61 passos à frente', (n) => n + 90], ['passo 0', () => 0], ['passo negativo', () => -5], ['meio passo', (n) => n + 0.5]]) {
    joga(`anfitrião manda ${nome}`, (c) => c[1].receber(0, { f: foto(c, f => { f[0] = n(f[0]); }) }, true)); joga(`resumo com ${nome}, num convidado e no anfitrião`, (c) => { for (const k of [1, 0]) c[k].restaurar({ f: foto(c, f => { f[0] = n(f[0]); }) }); });
  }
  for (const [nome, i, v] of [['posição 1e15', 9, 1e15], ['tonto 1e9', 13, 1e9], ['vencedor 99', 3, 99], ['pontos -1', 6, -1], ['rodada no futuro', 1, 1e8], ['número quebrado', 10, 0.5], ['nulo', 11, null]]) joga(`estado com ${nome}`, (c) => { c[1].receber(0, { f: foto(c, f => { f[1][i] = v; }) }, true); c[2].restaurar({ f: foto(c, f => { f[1][i] = v; }) }); });
  joga('comando no futuro distante e horizonte falso', (c) => { for (const k of [0, 1]) c[k].receber(2, { i: [[c[k].n + 200, [100, 0]]], n: c[k].n + 5000 }, false); });
  const c = piao(2)(0, { enviar() {}, anfitriao: () => false, presente: () => true }), B = banco({ q: 2, monta: piao(2), sem: 1 }); B.corre(4000); const r = B.fones[0].c.resumo(); ok(c.restaurar(r) && (c.anda(4100, 1 / 60), c.firmeEm === r.f[0]), 'resumo que chega antes do primeiro quadro espera por ele');
}
// ---- out of order: what is settled never goes back
{ const q = 3, B = banco({ q, monta: piao(q), sem: 6, atraso: 200, perda: 0.05 }), dedo = mao(q, rng(9))(B), alto = [0, 0, 0]; let voltas = 0; B.corre(40000, { antes: dedo, quadro(p) { if (p.c.firmeEm < alto[p.k]) voltas++; alto[p.k] = p.c.firmeEm; } }); ok(!voltas, 'estado antigo que chega depois do novo não vale'); }
// ---- training: second copy at 30 frames per second; cost
{
  const q = 2, B = banco({ q, monta: piao(q), sem: 3, atraso: 35, perda: 0 }), dedo = mao(q, rng(6))(B); B.fones[1].passo = 1000 / 30; B.corre(20000, { antes: dedo }); ok(assenta(B, q) < 0.02, 'uma cópia a 30 quadros por segundo joga igual');
  for (const [q, atraso] of [[2, 120], [4, 120], [4, 250]]) { const B = banco({ q, monta: piao(q), sem: 3, atraso }), dedo = mao(q, rng(6))(B); let g = 0, n = 0, pior = 0; for (const p of B.fones) { const a = p.c.anda; p.c.anda = (f, d) => { const t = performance.now(); a(f, d); const x = performance.now() - t; g += x; n++; if (B.t > 3000) pior = Math.max(pior, x); }; } B.corre(30000, { antes: dedo }); console.log(`         custo com ${q} pessoas e ${atraso} ms: ${(g / n * 1000).toFixed(0)} us por quadro, pior ${pior.toFixed(2)} ms`); ok(g / n < 0.3, 'conta leve'); }
}
// ---- another kind of game: a car with an angle, state is an object
{
  const nada = [0, 0], carro = (eu, l) => criarCompasso({ q: 2, eu, corpos: 2, dim: 3, voltas: [2], parado: nada, saiu: nada, limpa: (v) => (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? v.map(Math.round) : null), muda: (a, b) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])) / 50, inicio: () => ({ c: [[0, 0, 0, 1, 0], [3, 0, 3, 1, 0]] }), copia(a, b) { a.c.forEach((x, i) => { for (let d = 0; d < 5; d++) b.c[i][d] = x[d]; }); }, passo(s, m) { s.c.forEach((x, i) => { const g = m[i][0] / 100 * 0.05; const c = x[3] - x[4] * g, t = x[4] + x[3] * g, l = Math.sqrt(c * c + t * t); x[3] = c / l; x[4] = t / l; x[2] += g; x[0] += x[3] * 0.05; x[1] += x[4] * 0.05; }); }, fecha: (s) => s.c.flat().map(v => Math.round(v * 1e5)), abre: (L) => (Array.isArray(L) && L.length === 10 ? { c: [L.slice(0, 5), L.slice(5)].map(a => a.map(v => v / 1e5)) } : null), onde(s, i, o) { for (let d = 0; d < 3; d++) o[d] = s.c[i][d]; }, ...l });
  const r = rng(3), B = banco({ q: 2, monta: carro, sem: 4 }); B.corre(20000, { antes(p) { if (r() < 0.1) p.c.comanda([r() * 200 - 100, 0]); } }); B.corre(21500, { antes: (p) => p.c.comanda(nada) }); const [a, b] = B.fones.map(p => p.c); const f = (c) => JSON.stringify(c.firme.c.map(x => x.map(v => +v.toFixed(3)))); B.corre(24000); ok(Math.abs(a.estado.c[0][2] - b.estado.c[0][2]) < 0.002, 'outro jogo, com ângulo e estado em objeto, também fica igual');
}
console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
