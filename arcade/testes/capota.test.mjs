// node arcade/testes/capota.test.mjs [matches per case] [only: fisica | gente | tatica | robo | lugar]: rules of Capotagem without a network.
// fisica: track without corners, 10 simulated minutes with random thumbs (stuck, shaking, energy). gente: length and balance between people (late eyes, slow thumbs).
// tatica: each lazy way of playing against an ordinary person. robo: levels of the computer. lugar: nobody wins because of the seat.
import * as R from '../src/jogos/capota-regra.js';
import { pessoa } from './capota-banco.mjs';
import { rng } from './compasso-banco.mjs';
const N = Number(process.argv[2]) || 40, so = process.argv[3], LIMITE = 9000; let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok   ' : ' FALHA ') + t); if (!c) falhas++; }, med = (L, p = 0.5) => { L = Float64Array.from(L).sort(); return L[Math.min(L.length - 1, Math.floor(L.length * p))] ?? 0; }, faz = (t) => !so || so === t;
const pula = (m) => (m.j = ((m.j || 0) + 1) % 64), perto = (s, q, k) => { let t = 0, d = 99; for (let j = 0; j < q; j++) if (j !== k && s[j * R.P + R.MODO] === R.ANDA) { const e = s[j * R.P] - s[k * R.P]; if (Math.abs(e) < d) { d = Math.abs(e); t = Math.sign(e); } } return t; };
const TATICA = { 'persegue e pula': (s, q, k, m) => { const H = m.h ||= []; H.push(perto(s, q, k)); if (H.length > 3) H.shift(); return [H[0], pula(m)]; }, 'parado': () => [0, 0], 'só gás': () => [1, 0], 'só ré': () => [-1, 0], 'só pula': (s, q, k, m) => [0, pula(m)], 'gás e pulo': (s, q, k, m) => [1, pula(m)], 'vai reto no outro': (s, q, k, m) => { const H = m.h ||= []; H.push(perto(s, q, k)); if (H.length > 3) H.shift(); return [H[0], 0]; }, 'foge': (s, q, k) => [-perto(s, q, k), 0], 'ao acaso': (s, q, k, m, r) => (r() < 0.3 ? (m.c = [Math.floor(r() * 3) - 1, r() < 0.3 ? pula(m) : m.j || 0]) : m.c || [0, 0]) };
/** quem: per seat, { g: skill of a person } | { r: level of the computer } | { t: lazy tactic }. */
function partida(quem, sem) {
  const q = quem.length, r = rng(sem * 7919 + q), s = R.inicio(q), c = quem.map(() => [0, 0]), J = quem.map((w, k) => (w.g !== undefined ? pessoa(q, k, w.g, r) : { m: {}, prox: 0 })), vida = [], x = { pops: 0, sos: 0 }; let n = 0;
  for (; n < LIMITE && s[R.PARTIDA] !== R.FIM; n++) {
    quem.forEach((w, k) => { const o = J[k]; if (o.ve) { o.ve(s, n); c[k] = o.manda(n) || c[k]; } else if (n >= o.prox) { o.prox = n + 7 + Math.floor(r() * 3); c[k] = R.limpa(w.t ? TATICA[w.t](s, q, k, o.m, r) : R.pensa(s, q, k, n, w.r, o.m, r)); } });
    R.passo(s, q, c, n); for (let k = 0; k < q; k++) { const b = k * R.P; if (s[b + R.MODO] === R.INCHA && s[b + R.DESDE] === n) { x.pops++; if (s[b + R.AUTOR] < 0) x.sos++; if (s[b + R.ATE] > 0) vida.push((n - s[b + R.ATE]) / 60); } }
  }
  const p = [...s.subarray(R.PTS, R.PTS + q)], alto = Math.max(...p); return { ...x, n, p, vida, tempo: n >= LIMITE, v: p.map(a => (a === alto ? 1 / p.filter(b => b === alto).length : 0)) };
}
function serie(quem, vezes = N, gira = true) { const q = quem.length, V = Array(q).fill(0), T = [], vida = []; let tempo = 0, pops = 0, sos = 0; for (let m = 0; m < vezes; m++) { const g = gira ? m % q : 0, x = partida(quem.map((_, i) => quem[(i + g) % q]), m + 1); x.v.forEach((v, i) => { V[(i + g) % q] += v; }); T.push(x.n / 60); vida.push(...x.vida); tempo += x.tempo; pops += x.pops; sos += x.sos; } return { V: V.map(v => 100 * v / vezes), T, tempo: 100 * tempo / vezes, pops: pops / vezes, sos: 100 * sos / pops, vida }; }

if (faz('fisica')) {
  for (const q of [2, 3, 4]) { let pior = 0; const o = {}; const L = R.PISTA[q].larg; let a = null; for (let i = 0; i <= 4000; i++) { const x = -L + 2 * L * i / 4000, y = R.altura(q, x); R.chao(q, x, y + 0.5, o); const ang = Math.atan2(o.nx, o.ny); if (a !== null) pior = Math.max(pior, Math.abs(ang - a)); a = ang; } ok(pior < 0.05, `pista de ${q}: a inclinação nunca dá salto (maior ${(pior * 180 / Math.PI).toFixed(1)} graus)`); }
  for (const q of [2, 3, 4]) {
    const s = R.inicio(q), r = rng(q * 5), c = Array.from({ length: q }, () => [0, 0]), e = c.map(() => ({ n: 0, d: 0, esq: 0, x: 0, y: 0, par: 0 })); let presos = 0, pops = 0, vmax = 0, ymax = 0, fora = 0, repouso = 0, treme = 0; const energia = [];
    for (let n = 0; n < 36000; n++) {
      const solto = n % 3600 > 3300; for (let k = 0; k < q; k++) if (solto) c[k] = [0, c[k][1]]; else if (r() < 0.06) c[k] = [Math.floor(r() * 3) - 1, r() < 0.3 ? (c[k][1] + 1) % 64 : c[k][1]]; // the last 5 s of each minute: hands off
      for (let k = 0; k < 4; k++) s[R.PTS + k] = 0; R.passo(s, q, c, n); let E = 0;
      for (let k = 0; k < q; k++) {
        const b = k * R.P, v = Math.hypot(s[b + 4], s[b + 5]), g = e[k]; vmax = Math.max(vmax, v); ymax = Math.max(ymax, s[b + 1]); E = Math.max(E, v * v / 2 + 19 * (s[b + 1] + 2)); if (!(Math.abs(s[b]) < R.PISTA[q].larg + 4) || !(s[b + 1] > -3)) fora++; if (s[b + R.MODO] === R.INCHA && s[b + R.DESDE] === n) pops++;
        if (s[b + R.MODO] !== R.ANDA || Math.hypot(s[b] - g.x, s[b + 1] - g.y) > 0.4) Object.assign(g, { n: 0, d: 0, esq: 0, x: s[b], y: s[b + 1] }); else { g.n++; if (c[k][0] > 0) g.d++; if (c[k][0] < 0) g.esq++; if (g.n === 120 && g.d > 20 && g.esq > 20) presos++; } // two seconds in the same place although both pedals were tried
        if (solto && n % 3600 > 3540 && s[b + R.MODO] === R.ANDA && n - s[b + R.ATE] > 60) { if (n % 3600 === 3541) { g.vai = 0; g.sinal = 0; } const z = Math.abs(s[b + R.W]) > 0.3 ? Math.sign(s[b + R.W]) : 0; if (z && z !== g.sinal) { g.vai++; g.sinal = z; } if (n % 3600 === 3599) { repouso++; if (g.vai > 4) treme++; } } // shaking: the spin changes side more than 4 times in the last second
      }
      if (n % 60 === 0) energia.push(E);
    }
    const A = med(energia.slice(0, 150), 0.9), B = med(energia.slice(-150), 0.9); ok(!presos && !fora, `${q} carros, 10 min ao acaso: ${presos} presos, ${fora} fora da pista, ${pops} estouros`); ok(vmax <= 21 && B < A * 1.3, `energia não cresce (p90 ${A.toFixed(0)} no começo, ${B.toFixed(0)} no fim; velocidade máxima ${vmax.toFixed(1)}, altura ${ymax.toFixed(1)})`); ok(!treme && repouso > 9, `sem mexer, ninguém treme (${treme} de ${repouso} carros parados)`);
  }
  const q = 3, s = R.inicio(q), L = R.fecha(s, q); ok(!!R.abre(L, q, s) && [null, {}, [], L.slice(1), L.map(String), [...L.slice(0, -1), NaN], [7, ...L.slice(1)], [...L.slice(0, 6), 9e9, ...L.slice(7)]].every(x => R.abre(x, q, s) === null), 'estado malformado é recusado'); ok([null, {}, 'a', [1], [NaN, 1], [1, 2.5], [1, 99], [1, -1]].every(x => R.limpa(x) === null) && R.limpa([900, 3])[0] === 1, 'comando malformado é recusado');
  { const r = rng(3), a = R.inicio(4), c = [0, 1, 2, 3].map(() => [0, 0]); let b = Float64Array.from(a), igual = true; for (let n = 0; n < 6000; n++) { for (const k of [0, 1, 2, 3]) if (r() < 0.08) c[k] = [Math.floor(r() * 3) - 1, r() < 0.3 ? (c[k][1] + 1) % 64 : c[k][1]]; R.passo(a, 4, c, n); R.passo(b, 4, c, n); if (n % 50 === 0) b = R.abre(JSON.parse(JSON.stringify(R.fecha(b, 4))), 4, b, n + 1); if (String(R.fecha(a, 4)) !== String(R.fecha(b, 4))) igual = false; } ok(igual, 'quem recebe o estado pela rede segue idêntico a quem nunca parou'); }
}
if (faz('gente')) {
  const J = {}; for (const [nome, quem] of Object.entries({ 'comuns 2': [0.4, 0.4], 'comuns 3': [0.4, 0.4, 0.4], 'comuns 4': [0.4, 0.4, 0.4, 0.4], 'bons 2': [0.8, 0.8], 'bom e comum': [0.8, 0.4], 'bom e 2 comuns': [0.8, 0.4, 0.4], 'bom e 3 comuns': [0.8, 0.4, 0.4, 0.4] })) { const x = J[nome] = serie(quem.map(g => ({ g }))); console.log(`         ${nome}: ${med(x.T).toFixed(0)} s (${med(x.T, 0.1).toFixed(0)} a ${med(x.T, 0.9).toFixed(0)}), vitórias ${x.V.map(v => v.toFixed(0)).join('/')}%, ${x.pops.toFixed(0)} estouros, ${x.sos.toFixed(0)}% sozinho, no relógio ${x.tempo.toFixed(0)}%, vida depois da bolha ${med(x.vida).toFixed(1)} s`); ok(med(x.T) >= 50 && med(x.T) <= 110 && x.tempo < 5, 'duração certa e o relógio não decide'); }
  ok(J['bom e comum'].V[0] >= 68 && J['bom e comum'].V[0] <= 87, 'duelo: o bom vence de 70 a 85%'); ok(J['bom e 2 comuns'].V[0] > 45 && J['bom e 3 comuns'].V[0] > 38, 'com 3 e 4 o bom vence bem mais do que a sua parte');
}
if (faz('tatica')) for (const t of Object.keys(TATICA)) { const a = serie([{ t }, { g: 0.4 }]), b = serie([{ t }, { g: 0.4 }, { g: 0.4 }, { g: 0.4 }], Math.ceil(N / 2)); const c = t === 'persegue e pula' ? serie([{ t }, { g: 0.8 }]) : null; // a beginner's way that works against the ordinary: it has to lose to whoever plays well
  ok(c ? c.V[0] < 48 && a.V[0] < 68 : a.V[0] < 47 && b.V[0] < 25, `${t}: vence ${a.V[0].toFixed(0)}% no duelo e ${b.V[0].toFixed(0)}% com 4${c ? `, ${c.V[0].toFixed(0)}% contra o bom` : ''}`); }
if (faz('robo')) for (const [a, b, lo, hi] of [[1, 0.45, 60, 85], [0.45, 0, 58, 85], [1, 0, 70, 100]]) { const x = serie([{ r: a }, { r: b }]); ok(x.V[0] >= lo && x.V[0] <= hi, `computador ${a} vence ${b} em ${x.V[0].toFixed(0)}% (${med(x.T).toFixed(0)} s)`); }
if (faz('lugar')) for (const q of [2, 3, 4]) { const x = serie(Array(q).fill({ g: 0.6 }), N * 2, false), folga = 330 / Math.sqrt(N * 2) * 0.5; ok(x.V.every(v => Math.abs(v - 100 / q) < Math.max(5, folga)), `${q} iguais, por lugar: ${x.V.map(v => v.toFixed(0)).join('/')}%`); }
console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
