// node arcade/testes/volei.test.mjs [rede|gente]   Beach volleyball without a screen: geometry, garbage, the proof of one owner per ball under delay, and whole matches of simulated people.
import assert from 'node:assert/strict'; import * as R from '../src/jogos/volei-regra.js'; import { partida, mede, COMUM, rng } from './volei-gente.mjs';
const so = process.argv[2], S = rng(5), diz = (...a) => console.log('  ok  ', ...a), eus = (q, o = {}) => Array.from({ length: q }, () => ({ ...COMUM, ...o }));

if (!so) { // ---- geometry: every aim, from anywhere, falls well inside the sand of exactly one opponent
  let n = 0; for (const q of [2, 3, 4]) for (let i = 0; i < 4000; i++) {
    const k = Math.floor(S() * q), a = S() * 6.283, r = Math.sqrt(S()) * R.CAMPO[q].rx, [x, z] = R.prende(Math.sin(a) * r, Math.cos(a) * r, k, q, 0.75, 0.8); assert.equal(R.fatia(x, z, q), k); assert(R.dentro(x, z, q, 0.7));
    const f = S() * 6.283, m = R.mira(k, q, x, z, Math.sin(f), Math.cos(f)); assert(m, 'aim found'); assert.notEqual(m.k, k); assert.equal(R.fatia(m.x, m.z, q), m.k); assert(R.dentro(m.x, m.z, q, 0.7)); const l = R.local(m.x, m.z, m.k, q), h = Math.PI / q; assert(l[1] * Math.sin(h) - Math.abs(l[0]) * Math.cos(h) > 0.75, 'away from the net'); n++;
    const fora = q > 2 ? (k + 1) % q : -1, m2 = R.mira(k, q, x, z, Math.sin(f), Math.cos(f), (j) => (j === fora ? 0 : 1)); assert(m2 && m2.k !== fora, 'never to somebody who left');
  } diz(n, 'aims: always one clear owner');
  const L = R.criarLivro(3, () => rng(7)), v = L.voo(); for (const x of [null, 5, 'a', [], [NaN], [0, 1, 2, 3, 4, 5, 6, 7], [v.k, v.t0 + 900, 0, 0, 1e9, 0, 900, 0], [(v.k + 1) % 3, v.t0 + 900, 0, 0, 0, 300, 900, 0]]) assert.equal(L.toca(x, 1e5), false);
  for (const x of [[null, [], []], [0, null, []], [0, [[1, 2]], []], [5, [], []], [0, [[1e9, 5, 0, 1, 0, 0]], []], [0, [[3, 9e8, 0, 1, 0, 0]], []], [0, [], [[NaN]]], [0, [], 7]]) assert.equal(L.junta(...x, 5000), false); assert.deepEqual([L.R.length, L.C.length], [0, 0]); diz('garbage refused');
}
/** Watches every phone: nothing it showed may change afterwards. */
function vigia(q, o = {}) {
  const visto = Array.from({ length: q }, () => ({ R: [], C: [] })), r = { desfeitos: 0, quais: [], parado: 0 }; let voo = null, desde = 0;
  return { r, cada(t, M, sai) { M.forEach((m, k) => { if (sai.has(k)) return; const v = visto[k], L = m.L; const base = v.R.every((e, i) => L.R[i] && e.join() === L.R[i].join()); const igual = L.R.length > v.R.length || v.C.every((h, i) => L.C[i] && h.join() === L.C[i].join()); if (!base || !igual) { r.desfeitos++; r.quais.push([Math.round(t), k]); } v.R = L.R.map(e => e.slice()); v.C = L.C.map(h => h.slice()); });
    // without an owner: how long the most advanced ledger stands still after the ball should have come down
    const melhor = M.filter((_, k) => !sai.has(k)).reduce((a, b) => (b.L.R.length > a.L.R.length || (b.L.R.length === a.L.R.length && b.L.C.length > a.L.C.length) ? b : a)), v = melhor.L.voo(); if (v !== voo) { voo = v; } r.parado = Math.max(r.parado, t - v.t0 - v.T); if (o.cada) o.cada(t, M, sai); } };
}
if (!so || so === 'rede') {
  for (const [nome, d, j, perda] of [['60 ms', 60, 40, 0.01], ['200 ms', 200, 60, 0.01], ['250 ms, 5% lost', 250, 100, 0.05]]) for (const q of [2, 3, 4]) {
    let trocas = 0, desf = 0, dif = 0, parado = 0, msgs = 0, bytes = 0, seg = 0; for (let i = 0; trocas < 500; i++) { const w = vigia(q), P = partida(q, eus(q), 900 + i, { d, j, perda }, { cada: w.cada }); trocas += P.L.R.reduce((a, e) => a + e[0] + 1, 0); desf += w.r.desfeitos; parado = Math.max(parado, w.r.parado); if (new Set(P.M.map(m => m.L.pontos().join())).size > 1) dif++; msgs += P.msgs; bytes += P.bytes; seg += P.dur / 1000; }
    assert.equal(desf, 0, nome + ' q' + q + ' undone'); assert.equal(dif, 0, 'same score'); assert(parado < 1500, 'ball without owner ' + parado); diz(`${q} players, ${nome}: ${trocas} balls, none undone, same score, longest silence ${Math.round(parado)} ms, ${(msgs / seg / q).toFixed(1)} msg/s and ${(bytes / msgs).toFixed(0)} bytes each`);
  }
  for (const q of [3, 4]) { // the owner of the ball freezes or leaves: the host settles and everybody agrees
    let max = 0, pior = 0; for (let i = 0; i < 60; i++) { const w = vigia(q, { cada(t, M, sai) { if (i % 2 && t > 9000 && !sai.size) sai.add(0); } }), P = partida(q, eus(q), 300 + i, { d: 120, j: 60, perda: 0.02 }, { cada: w.cada, gelo: (k, t) => !(i % 2) && k === q - 1 && t > 6000 && t < 12000 + i * 37 }); max = Math.max(max, w.r.parado); const vivos = P.M.filter((_, k) => !P.sai.has(k)); assert.equal(new Set(vivos.map(m => m.L.pontos().join())).size, 1); for (const [, k] of w.r.quais) assert(!(i % 2) && k === q - 1, 'only the phone that froze may correct itself'); pior += w.r.desfeitos; if (P.sai.size) assert(P.L.R.filter(e => e[1] > 12000).every(e => e[4] !== 0), 'no serve to who left'); }
    assert(max < 2700); diz(`${q} players, one freezes or the host leaves: goes on after ${Math.round(max)} ms at most, ${pior} corrections, all on the frozen phone`);
  }
  { // a page that comes back takes the whole match and goes on
    let ok = 0; for (let i = 0; i < 6; i++) { const P = partida(2, eus(2), 40 + i, { d: 80, j: 30, perda: 0 }), x = JSON.parse(JSON.stringify(P.M[0].tudo())), N = R.criarLivro(2, (sal) => { let h = 2166136261 ^ (40 + i); for (const c of sal) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return rng(h); }); assert(N.junta(x.b, x.r, x.c, 1e6)); assert.deepEqual(N.pontos(), P.L.pontos()); ok++; } diz(ok, 'reloads: same score');
  }
}
if (!so || so === 'gente') {
  const n = 30, linha = (t, x) => console.log('      ', t.padEnd(24), `wins ${x.vit.join('/')}% | ${x.dur.join('/')} s | hits ${x.rali.join('/')} | wait ${x.media_espera} s, over 10 s ${x.mais10}%, over 15 s ${x.mais15}% | warning ${x.aviso[1]} ms | dive ball lost ${x.pop}% | clock ${x.relogio}`);
  for (const q of [2, 3, 4]) {
    const c = mede(q, eus(q), n * 4); linha(q + ' common', c); assert(c.dur[1] >= 55 && c.dur[1] <= 100, 'length'); assert(c.rali[1] >= 3 && c.rali[1] <= 9, 'rally'); assert(c.media_espera < 6 && c.mais15 <= 5, 'wait'); assert(c.aviso[1] >= 700, 'warning'); assert(q === 4 || (c.pop >= 12 && c.pop <= 28), 'price of a dive'); assert(c.relogio <= n * 0.24, 'clock');
    const x = (o) => { const G = eus(q); G[0] = { ...COMUM, ...o }; return mede(q, G, n * (q === 4 ? 4 : 2), undefined, { roda: 1 }); }, justo = 100 / q;
    const parado = x({ volta: 0 }), solta = x({ corte: 0 }), corta = x({ corte: 1 }), cego = x({ corte: 1, mira: 'fixo' }), meio = q > 2 ? mede(q, eus(q, { corte: 0.3 }), n * 2) : null, bom = x({ reage: 200, erro: 0.25, corte: 0.8, torto: 8, cochila: 0.02 }); linha(q + ' stays where it hit', parado); linha(q + ' never aims', solta); linha(q + ' always aims', corta); linha(q + ' always the same corner', cego); linha(q + ' very good', bom); if (meio) linha(q + ' all aim half as much', meio);
    assert(parado.vit[0] < justo * 0.7 && solta.vit[0] < justo * 0.85 && corta.vit[0] < justo * 1.6 && cego.vit[0] < justo * 1.15, 'no lazy way to win'); assert(bom.vit[0] > justo * 1.2, 'skill pays');
  }
}
if (!so || so === 'robo') {
  const duelo = (a, b, n = 80) => mede(2, [a, b], n, undefined, { roda: 1 }), l = [[1, 0.45], [0.45, 0]].map(([a, b]) => { const x = duelo({ h: a }, { h: b }); console.log('       computer', a, 'x', b, x.vit.join('/'), x.dur.join('/'), 's, hits', x.rali.join('/')); return x.vit[0]; }); assert(l.every(v => v >= 60 && v <= 88), 'levels of the computer');
  for (const h of [0, 0.45, 1]) { const x = duelo(COMUM, { h }, 60); console.log('       common x computer', h, x.vit.join('/'), x.dur.join('/'), 's'); }
}
console.log('TUDO OK');
