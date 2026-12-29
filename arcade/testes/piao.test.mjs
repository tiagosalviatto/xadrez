// node arcade/testes/piao.test.mjs [matches]: rules of the spinning tops, whole matches between computers, and the three proofs of the network
// (position of the others, size of the corrections, advantage of the host) with 120 ms of delay and 2% loss.
import { MS } from '../src/compasso.js';
import * as R from '../src/jogos/piao-regra.js';
import { piao as monta } from './piao-banco.mjs';
import { banco, rng } from './compasso-banco.mjs';
const N = Number(process.argv[2]) || 200, D = 2 * R.RAIO, med = (L, p = 0.5) => { L = Float64Array.from(L).sort(); return L[Math.min(L.length - 1, Math.floor(L.length * p))]; };
let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok   ' : ' FALHA ') + t); if (!c) falhas++; };
const cmd = (x, z) => R.limpa([x, z]), corre = (s, q, c, n0, n) => { for (let n1 = n0 + n; n0 < n1; n0++) R.passo(s, q, c, n0); return n0; };

// ---- one top, one hit
{
  const s = R.inicio(2); s[R.X] = -3; s[R.Z] = 0; s[R.P] = 0; s[R.P + 1] = 60; s[R.P + R.VIVO] = 1; let n = 0, v1 = 0; for (; s[R.X] < 0 && n < 300; n++) { R.passo(s, 2, [cmd(100, 0), R.NADA], n); s[R.P + 1] = 0; s[R.P] = 4; s[R.P + R.VX] = s[R.P + R.VZ] = 0; v1 = s[R.VX]; }
  console.log(`         3 unidades em ${(n / 60).toFixed(2)} s, velocidade ${v1.toFixed(1)}`); ok(n < 45, 'pega embalo em menos de 0,75 s');
  let p = 0; const x0 = s[R.X]; while (s[R.VX] > 0 && p < 200) { R.passo(s, 2, [cmd(-100, 0), R.NADA], n++); s[R.P] = 0; s[R.P + 1] = 4; p++; } ok(s[R.X] - x0 < 1.6 && p < 24, `freia em ${(s[R.X] - x0).toFixed(2)} unidades, ${(p / 60).toFixed(2)} s`);
}
const choque = (va, vb, foge = true) => { const s = R.inicio(2); s[0] = -1.2; s[1] = 0; s[R.VX] = va; s[R.P] = 0.3; s[R.P + 1] = 0; s[R.P + R.VX] = vb; let n = corre(s, 2, [R.NADA, R.NADA], 0, 1); for (; n < 90; n++) R.passo(s, 2, [cmd(-s[0] * 90, -s[1] * 90), foge ? cmd(-s[R.P] * 90, -s[R.P + 1] * 90) : R.NADA], n); return s; };
{ const a = choque(7.5, 0), h = 'quem corre empurra mais'; const s = R.inicio(2); s[0] = -0.8; s[1] = 0; s[R.VX] = 7; s[R.P] = 0.68; s[R.P + 1] = 0; s[R.P + R.VX] = -2.5; corre(s, 2, [R.NADA, R.NADA], 0, 2); ok(s[R.P + R.VX] > 7 && s[R.VX] > -4 && s[R.P + R.TONTO] > 8, h + `: ${s[R.VX].toFixed(1)} e ${s[R.P + R.VX].toFixed(1)}`); ok(a[R.P + R.VIVO] === 1, 'no centro, quem reage aguenta uma batida cheia'); const e = R.inicio(2); e[0] = 0.4; e[1] = 0; e[R.VX] = 7.5; e[R.P] = 2.2; e[R.P + 1] = 0; let n = 0; for (; n < 90 && e[R.P + R.VIVO]; n++) R.passo(e, 2, [R.NADA, cmd(-e[R.P] * 90, -e[R.P + 1] * 90)], n); ok(!e[R.P + R.VIVO], 'perto da borda, a mesma batida derruba'); }
{ const s = R.inicio(2); s[R.P] = 1; s[R.P + 1] = 1; s[0] = -1; s[1] = -1; corre(s, 2, [R.NADA, R.NADA], 0, 1260); ok(R.vivos(s, 2) <= 1 || s[R.RODADA] > 0, 'a borda murcha e sempre sobra um'); }
{ const s = R.inicio(3), L = R.fecha(s, 3); ok(!!R.abre(L, 3, s) && [null, {}, [], L.slice(1), L.map(String), [...L.slice(0, -1), NaN], [9, ...L.slice(1)]].every(x => R.abre(x, 3, s) === null), 'estado malformado é recusado'); ok([null, {}, 'a', [1], [NaN, 1], ['1', 2]].every(x => R.limpa(x) === null) && R.limpa([900, 0])[0] === 100, 'comando malformado é recusado'); }

// ---- whole matches between equal computers, no network
for (const h of [0.2, 0.6, 1]) for (const q of [2, 3, 4]) {
  const V = new Array(q).fill(0), T = [], Q = [], U = [], esp = []; let tempo = 0, nulas = 0, rod = 0;
  for (let m = 0; m < 200; m++) {
    const s = R.inicio(q), c = Array(q).fill(R.NADA), mem = c.map(() => ({})), r = rng(m * 7 + q), ph = c.map(() => 0); let n = 0;
    for (; n < 7200 && s[R.MODO] !== R.FIM; n++) { for (let k = 0; k < q; k++) if (n >= ph[k] && (ph[k] = n + 6 + Math.floor(r() * 5)))  c[k] = R.limpa(R.pensa(s, q, k, n, h, mem[k], r)); const md = s[R.MODO]; R.passo(s, q, c, n); if (md === R.JOGO && s[R.MODO] !== R.JOGO) { rod++; Q.push((n - s[R.INICIO]) / 60); if (s[R.VENCEU] < 0) nulas++; let p = n; for (let k = 0; k < q; k++) if (s[k * R.P + R.CAIU] > 0) p = Math.min(p, s[k * R.P + R.CAIU]); esp.push((n - p) / 60); } }
    if (n >= 7200) tempo++; T.push(n / 60); const p = [...s.subarray(R.PTS, R.PTS + q)], mx = Math.max(...p); p.forEach((x, k) => { if (x === mx) V[k]++; });
  }
  console.log(`         h ${h} q ${q}: partida ${med(T).toFixed(0)} s (${med(T, 0.1).toFixed(0)} a ${med(T, 0.9).toFixed(0)}), rodada ${med(Q).toFixed(1)} s (${med(Q, 0.1).toFixed(1)} a ${med(Q, 0.9).toFixed(1)}), ${(rod / 200).toFixed(1)} rodadas, espera do primeiro ${med(esp).toFixed(1)}/${med(esp, 0.9).toFixed(1)} s, vitórias ${V}, sem vencedor ${nulas}, por tempo ${tempo}`);
}
for (const [a, b] of [[1, 0.45], [0.45, 0], [1, 0]]) { let v = 0; for (let m = 0; m < 200; m++) { const s = R.inicio(2), c = [R.NADA, R.NADA], mem = [{}, {}], r = rng(m + 99), h = m & 1 ? [a, b] : [b, a]; let n = 0; for (; n < 7200 && s[R.MODO] !== R.FIM; n++) { for (let k = 0; k < 2; k++) if (r() < 0.14) c[k] = R.limpa(R.pensa(s, 2, k, n, h[k], mem[k], r)); R.passo(s, 2, c, n); } if (s[R.PTS + (m & 1 ? 0 : 1)] > s[R.PTS + (m & 1 ? 1 : 0)]) v++; } ok(v > 120, `computador ${a} vence ${b} em ${(v / 2).toFixed(0)}%`); }

// ---- the network
function rede(q, h, sem, o = {}) {
  const r = rng(sem * 13 + 5), mem = Array.from({ length: q }, () => ({})), prox = new Array(q).fill(0), alvo = new Array(q).fill(0), B = banco({ q, monta: monta(q), sem, ...o }), log = Array.from({ length: q }, () => []), hosts = [], fim = new Array(q).fill(0), ant = {}; const pulo = [], decide = []; let revog = 0; const caiu = {};
  const dedo = (p, f) => { if (f < 0 || B.t < prox[p.k]) return; prox[p.k] = B.t + 100 + r() * 50; const s = p.c.estado; p.c.comanda(R.pensa(s, q, p.k, p.c.n, h, mem[p.k], r)); };
  const quadro = (p, f) => {
    const s = p.c.estado; for (let k = 0; k < q; k++) { const v = p.c.ve(k), e = p.c.erro(k), id = p.k + '.' + k, a = ant[id], rod = s[R.RODADA]; if (k !== p.k && s[R.MODO] === R.JOGO) log[p.k].push([f, k, v[0], v[1], rod]);
      if (a && a[2] === rod && a[3] === s[R.MODO] && s[k * R.P + R.VIVO]) { const vx = s[k * R.P + R.VX], vz = s[k * R.P + R.VZ]; const j = Math.hypot(v[0] - a[0], v[1] - a[1]) - Math.hypot(vx, vz) * (B.t - a[4]) / 1000; pulo.push(j); if (j > 0.3 && process.env.VER) console.log('pulo', p.k, k, 'n', p.c.n, 'j', j.toFixed(2), 'v', vx.toFixed(1), vz.toFixed(1), 'dt', B.t - a[4], 'erro', e[0].toFixed(2), e[1].toFixed(2), 'antes', a.map(x => +x.toFixed(2)).join(' '), 'vivo', s[k * R.P + R.VIVO], 'fatos', [...s.subarray(R.FATOS, R.FATOS + 4)].map(x => +x.toFixed(1)).join()); } ant[id] = [v[0], v[1], rod, s[R.MODO], B.t];
      const w = id + '.' + rod; if (!s[k * R.P + R.VIVO]) caiu[w] = 1; else if (caiu[w] === 1 && s[R.MODO] !== R.CAINDO) { caiu[w] = 2; revog++; } }
    if (!fim[p.k] && p.c.firme[R.MODO] === R.FIM) fim[p.k] = B.t;
  };
  let t = 0; while (t < 122000 && !fim.every(x => x)) { t += 500; B.corre(t, { antes: dedo, quadro }); }
  return { B, log, pulo, revog, fim, pts: B.fones.map(p => [...p.c.firme.subarray(R.PTS, R.PTS + q)]), voltou: Math.max(...B.fones.map(p => p.c.medida.voltou)), passos: B.fones.map(p => p.c.medida.passos / p.c.n) };
}
// The truth: one simulation that knew every command from the start.
function verdade(q, B) { const L = B.fones.map(p => p.dito), s = R.inicio(q), out = []; const at = new Array(q).fill(0), c = Array(q).fill(R.NADA), n = Math.max(...B.fones.map(p => p.c.n)); for (let i = 0; i < n; i++) { out.push(Float64Array.from(s)); for (let k = 0; k < q; k++) while (at[k] < L[k].length && L[k][at[k]].n <= i) c[k] = L[k][at[k]++].v; R.passo(s, q, c, i); } return out; }
export { rede, verdade, monta };
for (const q of [2, 4]) {
  const E = [], J = [], por = []; let rv = 0, rd = 0, iguais = 0, tot = 0, volt = 0, ps = 0, pico = 0;
  for (let m = 0; m < (q === 2 ? 24 : 12); m++) {
    const dito = Array.from({ length: q }, () => []), base = monta(q), x = rede(q, 0.8, m + 1, { monta: (eu, l) => base(eu, { ...l, enviar(d) { for (const c of d.i || []) if (!dito[eu].some(z => z.n === c[0])) dito[eu].push({ n: c[0], v: c[1] }); l.enviar(d); } }) });
    x.B.fones.forEach((p, k) => p.dito = dito[k]); const V = verdade(q, x.B); for (const L of x.log) for (const [f, k, a, b, rod] of L) { const u = f / MS - 1, i = Math.floor(u), s = V[i], z = V[i + 1]; if (!s || !z || s[R.RODADA] !== rod || z[R.RODADA] !== rod || s[R.MODO] !== R.JOGO) continue; const g = u - i, w = k * R.P; E.push(Math.hypot(a - s[w] - (z[w] - s[w]) * g, b - s[w + 1] - (z[w + 1] - s[w + 1]) * g) / D); }
    for (const v of x.pulo) J.push(v / D); rv += x.revog; rd += x.pts[0].reduce((a, b) => a + b, 0) * q * (q - 1); volt = Math.max(volt, x.voltou); ps += x.passos[1] / (q === 2 ? 24 : 12); tot++; if (new Set(x.pts.map(String)).size === 1) iguais++; const seg = Math.max(...x.fim) / 1000; x.B.enviadas.forEach((e, k) => { por.push(e / seg); pico = Math.max(pico, ...Object.values(x.B.porSegundo[k])); });
  }
  let mx = 0; for (const v of J) if (v > mx) mx = v;
  console.log(`         q ${q}: erro da posição do outro (em piões) mediana ${med(E).toFixed(3)}, p95 ${med(E, 0.95).toFixed(3)}, p99 ${med(E, 0.99).toFixed(3)} | correção por quadro p99.9 ${med(J, 0.999).toFixed(3)}, máximo ${mx.toFixed(3)} | mensagens/s média ${(por.reduce((a, b) => a + b) / por.length).toFixed(1)}, pior ${Math.max(...por).toFixed(1)}, pico ${pico} | quedas desfeitas ${rv} de ${rd} vistas | volta até ${volt} passos, ${ps.toFixed(1)} passos por passo`);
  ok(med(E, 0.95) < 0.5, 'posição do outro: menos de meio pião em 95% dos quadros'); ok(mx < 0.25, 'correção nunca salta um quarto de pião'); ok(iguais === tot, 'mesmo placar em todos os celulares');
}
{
  let v = 0, e = 0; const t = Date.now(); for (let m = 0; m < N; m++) { const x = rede(2, 0.8, 1000 + m, { host: m & 1 }), p = x.pts[0]; if (p[m & 1] > p[1 - (m & 1)]) v++; else if (p[0] === p[1]) e++; }
  console.log(`         ${N} partidas em rede em ${((Date.now() - t) / 1000).toFixed(0)} s, ${e} empates`); ok(v / (N - e) <= 0.55, `anfitrião vence ${(100 * v / (N - e)).toFixed(1)}%`);
}
console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
