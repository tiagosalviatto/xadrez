// node arcade/src/jogos/sinuca-teste.mjs : physics and rules of the pool game, thousands of shots, plus the length of whole matches.
import { mesa, comeco, simular, regra, ideias, veloc, feitas, total, mil, RB, VMAX } from '../src/jogos/sinuca-fisica.js';
const rng = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok   ' : ' FALHA ') + t); if (!c) falhas++; };
for (const q of [2, 3, 4]) {
  const { M, dono, est } = comeco(q, rng(q)), n = q === 2 ? 5 : q === 3 ? 4 : 3; ok([...Array(q).keys()].every(k => total(dono, k) === n), `${q}: ${n} bolas para cada um`);
  let junto = 0; est.b.forEach((a, i) => est.b.forEach((b, j) => { if (j > i && Math.hypot(a[0] - b[0], a[1] - b[1]) < 2000 * RB) junto++; })); ok(!junto, `${q}: monte sem sobreposição`);
  const R = rng(7); let fora = 0, cresce = 0, difere = 0, conta = 0, sobre = 0, lento = 0, dur = 0, N = 1500, ms = 0;
  for (let k = 0; k < N; k++) {
    const b = k % 3 ? est.b.map(() => { const p = []; for (; ;) { p[0] = mil((R() - 0.5) * (M.w - 0.8)); p[1] = mil((R() - 0.5) * (M.h - 0.8)); return p; } }) : est.b, lim = []; if (k % 3) for (let i = 0; i < b.length; i++) if (b.slice(0, i).some((o, j) => o && !lim.includes(j) && Math.hypot(o[0] - b[i][0], o[1] - b[i][1]) < 730)) lim.push(i);
    const c = b.map((p, i) => (i && lim.includes(i) ? null : p)), a = R() * 6.283, v = k % 2 ? VMAX : VMAX * R(), vx = mil(Math.cos(a) * v) / 1000, vz = mil(Math.sin(a) * v) / 1000, t0 = performance.now(), S = simular(M, c, vx, vz); ms = Math.max(ms, k > 50 ? performance.now() - t0 : 0); const S2 = simular(M, c, vx, vz);
    dur = Math.max(dur, S.dur); if (S.dur >= 11.9) lento++; cresce += S.cresceu; if (JSON.stringify([S.b, S.Q, S.ev]) !== JSON.stringify([S2.b, S2.Q, S2.ev])) difere++;
    for (let i = 0; i < S.Q.length; i += 2) if (Math.abs(S.Q[i]) > M.X + 0.75 || Math.abs(S.Q[i + 1]) > M.Z + 0.75) fora++;
    for (let i = 0; i < c.length; i++) { const cai = S.ev.filter(e => e.k === 'c' && e.i === i).length; if (c[i] ? (S.b[i] ? 0 : 1) !== cai : cai) conta++; if (S.b[i]) for (let j = 0; j < i; j++) if (S.b[j] && Math.hypot(S.b[i][0] - S.b[j][0], S.b[i][1] - S.b[j][1]) < 2000 * RB - 25) sobre++; }
  }
  ok(!fora, `${q}: nada atravessa a tabela (${N} tacadas)`); ok(!cresce, `${q}: energia nunca cresce`); ok(!difere, `${q}: mesma tacada, mesmo resultado`); ok(!conta, `${q}: toda bola que cai é contada uma vez`); ok(!sobre, `${q}: ninguém para em cima de ninguém`); ok(!lento && dur < 9, `${q}: tacada mais longa ${dur.toFixed(1)} s`); console.log(`       cálculo mais lento ${ms.toFixed(1)} ms`);
  for (const [nome, ruido] of [['bom', 0.012], ['comum', 0.035], ['ruim', 0.08]]) { // whole matches: 5 s to aim each turn
    const T = [], C = [], V = Array(q).fill(0), prim = []; for (let g = 0; g < 60; g++) { const RR = rng(g * 31 + q), p = comeco(q, RR); let e = p.est, t = 0, c = 0, w = null; const v0 = e.v; while (w == null && c < 150) { const L = ideias(M, p.dono, e), [dx, dz, f] = L[0], a = Math.atan2(dz, dx) + (RR() + RR() + RR() - 1.5) * ruido * 1.6, v = veloc(c ? f : 1), S = simular(M, e.b, mil(Math.cos(a) * v) / 1000, mil(Math.sin(a) * v) / 1000, false), r = regra(M, p.dono, e, S); t += 5.3 + S.dur; c++; if (r.est.n !== e.n + 1 || [...Array(q).keys()].some(k => feitas(p.dono, r.est.b, k) < feitas(p.dono, e.b, k))) falhas++; e = r.est; w = r.venceu; } T.push(t); C.push(c); if (w != null) { V[w]++; prim.push(w === v0); } }
    T.sort((a, b) => a - b); C.sort((a, b) => a - b); console.log(`       ${q} pessoas, mira ${nome}: ${C[30]} tacadas, partida de ${T[30].toFixed(0)} s (${T[6].toFixed(0)} a ${T[54].toFixed(0)}), quem abre ganha ${(prim.filter(Boolean).length / 60 * 100).toFixed(0)}%, vitórias ${V}`); }
}
console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
