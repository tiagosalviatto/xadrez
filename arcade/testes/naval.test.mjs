// node arcade/testes/naval.test.mjs : rules of the naval battle and thousands of whole matches (length and fairness).
import { TODOS } from '../src/catalogo.js';
import { CASAS, FROTA, TOTAL, VOO, AGUA, ACERTO, FUNDO, SAIU, VOLTOU, DOBRO, VEZ, casasDe, cabe, frotaOk, sorteia, encaixa, apura, aberta, vence, nota, vivos, escolhe, esconderMs } from '../src/jogos/naval-regra.js';
const rng = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok   ' : ' FALHA ') + t); if (!c) falhas++; }, R = rng(1);

// ---- fleets
let ruins = 0, sem = 0; const uso = new Float64Array(CASAS);
for (let k = 0; k < 4000; k++) {
  const f = sorteia(R); if (!frotaOk(f)) ruins++; f.forEach((b, i) => casasDe(b, FROTA[i]).forEach(c => uso[c]++));
  const i = k % 3, p = encaixa(f, i, R() * 9 - 2, R() * 9 - 2, k & 1), g = f.map((b, j) => (j === i ? p : b)); if (!frotaOk(g)) sem++;
}
ok(!ruins, 'frota sorteada é sempre válida'); ok(!sem, 'todo barco solto cai num lugar válido'); ok(Math.min(...uso) > 300, 'toda casa pode ter barco');
{ const f = [[0, 0, 0], [0, 2, 0], [4, 4, 1]]; ok(frotaOk(f) && !cabe(f, 1, [0, 1, 0]) && !cabe(f, 1, [3, 1, 0]) && cabe(f, 1, [5, 0, 1]), 'não encosta, nem pela quina'); ok(encaixa(f, 0, 1, 0, 0).join() === '0,0,0', 'solto no mesmo lugar, fica'); }
ok([null, [], [[0, 0, 0]], [[0, 0, 0], [0, 2, 0], [5, 5, 1]], [[0, 0, 0], [0, 2, 2], [4, 4, 1]], [[0.5, 0, 0], [0, 2, 0], [4, 4, 1]], [['0', 0, 0], [0, 2, 0], [4, 4, 1]]].every(f => !frotaOk(f)), 'frota malformada é recusada');

// ---- one shot, several answers
{
  const f = [[[0, 0, 0], [0, 2, 0], [0, 4, 0]], [[0, 0, 0], [0, 2, 0], [4, 4, 1]], [[3, 0, 1], [0, 2, 0], [0, 5, 0]]], ini = { c: 1000, f }; let E = apura(3, 0, ini, [[0, 1000]]);
  ok(E.ultimo.res.map(r => r.o + ':' + r.r).join() === '1:2,2:1' && E.vez === 0 && E.inteiras.join() === '7,6,7', 'uma bomba, uma resposta por adversário; quem acerta continua');
  E = apura(3, 0, ini, [[0, 1000], [1, 3000], [2, 5000]]); ok(E.afundou[1][0] && E.mar[1][6] === AGUA && E.mar[1][0] === FUNDO && E.vez === 1, 'afundou: barco à mostra, água em volta; três seguidas e passa a vez');
  ok(!apura(3, 0, ini, [[0, 1000], [0, 3000]]).ok && !apura(3, 0, ini, [[40, 1000]]).ok && !apura(3, 0, ini, [[0, 100]]).ok && !apura(3, 0, ini, [[0, 1000], [1, 1300]]).ok && !apura(3, 0, ini, [[0, NaN]]).ok, 'tiro repetido, fora do mar ou fora de hora é recusado');
}
{ const A = [[1, 10], [2, 20]], B = [[1, 10], [3, 19]], C = [[1, 10]]; ok(vence(A, C) && !vence(C, A) && vence(B, A) && !vence(A, B), 'duas listas: vence a maior, depois o tiro mais cedo'); }

// ---- double bombs, revenge, whoever left, tie-break
{
  const f = [[[0, 0, 0], [0, 2, 0], [0, 4, 0]], [[0, 0, 0], [0, 2, 0], [4, 4, 1]], [[3, 0, 1], [0, 2, 0], [0, 5, 0]]], ini = { c: 0, f }, agua = [11, 17, 23, 29, 5, 10, 16, 22, 28, 4, 9, 15]; let T = [], E = apura(3, 0, ini, T);
  const joga = (c) => { T.push([c, E.abre]); E = apura(3, 0, ini, T); return E.ok; };
  while (E.tiros < DOBRO[3]) joga(agua.find(c => aberta(E, E.vez, c)) ?? [...Array(36).keys()].find(c => aberta(E, E.vez, c))); const quem = E.vez, c = [...Array(36).keys()].find(c => c % 6 < 5 && aberta(E, quem, c)); joga(c); ok(E.ok && E.ultimo.casas.join() === [c, c + 1].join(), 'a partir do tiro ' + DOBRO[3] + ', duas bombas lado a lado');
  let c0 = apura(3, 0, ini, [[SAIU + 1, 500]]); ok(c0.ok && !c0.inteiras[1] && c0.afundou[1].every(v => v) && !c0.fim && c0.vez === 0, 'quem abandonou: frota no fundo, a partida segue'); ok(apura(3, 0, ini, [[SAIU, 500]]).vez === 1, 'na vez dele, passa');
  const v = apura(3, 0, ini, [[SAIU + 1, 500], [VOLTOU + 1, 2000], [35, 3000]]); ok(v.ok && !v.inteiras[1] && v.vez === 1, 'voltou depois: joga sem frota'); ok(![[[SAIU + 7, 500]], [[VOLTOU, 500]], [[SAIU + 1, 500], [SAIU + 1, 900]]].some(L => apura(3, 0, ini, L).ok), 'abandono malformado ou repetido é recusado'); ok(vence([[3, 900]], [[SAIU, 100]]) && !vence([[SAIU, 100]], [[3, 900]]), 'tiro vale mais que abandono no mesmo número');
  const k = apura(3, 0, ini, []); k.inteiras = [0, 0, 0]; k.caiu = [9, 9, 3]; k.acertos = [4, 5, 9]; ok([0, 1, 2].map(i => nota(k, f, i)).join() === '0,1,0', 'caíram juntos: vence quem acertou mais'); k.inteiras = [3, 3, 1]; k.acertos = [4, 4, 0]; k.acertou = [8, 6, 0]; k.caiu = [0, 0, 0]; ok(nota(k, f, 1) === 4 && nota(k, f, 0) === 3, 'mesmo número de acertos: quem chegou antes');
}

// ---- whole matches at the pace of people, stopped by the real clock
const LIMITE = TODOS.find(j => j.g === 'naval').dur;
function partida(q, hs, R, pensa) {
  const ini = { c: esconderMs(LIMITE) + 1100, f: Array.from({ length: q }, () => sorteia(R)) }, v0 = Math.floor(R() * q), T = []; let E = apura(q, v0, ini, T), relogio = false, vinga = 0;
  while (!E.fim) {
    const quem = E.vez, c = E.abre + Math.min(VEZ, pensa[0] + R() * (pensa[1] - pensa[0])), casa = escolhe(E, quem, hs[quem], R); if (c > LIMITE - 1500) { relogio = true; break; } if (!aberta(E, quem, casa)) { falhas++; break; } if (!E.inteiras[quem]) vinga++;
    T.push([casa, c]); E = apura(q, v0, ini, T); if (!E.ok || T.length > 200) { falhas++; break; }
  }
  const P = hs.map((_, k) => nota(E, ini.f, k)), topo = Math.max(...P); return { t: relogio ? LIMITE / 1000 : (E.ultimo.c + VOO + 1500) / 1000, n: T.length, relogio, empate: P.filter(p => p === topo).length > 1, ganhou: P.indexOf(topo), v0, vinga };
}
const med = (L, p = 0.5) => L.sort((a, b) => a - b)[Math.floor(L.length * p)];
for (const pensa of [[2000, 6000], [3000, 8000], [900, 4200]]) for (const q of [2, 3, 4]) for (const h of [0.8, 0.45, 0]) {
  const L = Array.from({ length: 600 }, (_, g) => partida(q, Array(q).fill(h), rng(g * 97 + q), pensa)), lugar = Array(q).fill(0), m = med(L.map(x => x.t)), rel = L.filter(x => x.relogio).length / 6, emp = L.filter(x => x.empate).length; for (const x of L) lugar[(x.ganhou - x.v0 + q) % q]++;
  console.log(`       ${pensa.map(v => v / 1000).join(' a ')} s, ${q} pessoas, nível ${h}: ${med(L.map(x => x.n))} tiros, ${m.toFixed(0)} s (${med(L.map(x => x.t), 0.1).toFixed(0)} a ${med(L.map(x => x.t), 0.9).toFixed(0)}), pelo relógio ${rel.toFixed(1)}%, empates ${emp}, por ordem de saída ${lugar.map(v => (v / 6).toFixed(0) + '%').join(' ')}, tiros de vingança ${med(L.map(x => x.vinga))}`);
  if (pensa[0] === 2000 && h) ok(rel < 5 && !emp && m > 100 && m <= 170, 'ritmo de gente: acaba sozinha, sem empate, no tempo certo');
}
for (const [a, b] of [[1, 0.45], [1, 0], [0.45, 0]]) { let v = 0; for (let g = 0; g < 600; g++) v += partida(2, [a, b], rng(g + 5000), [2000, 6000]).ganhou === 0; console.log(`       nível ${a} contra ${b}: ganha ${(v / 6).toFixed(0)}%`); ok(v / 600 > 0.6, 'o nível do computador muda o resultado'); }
console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
