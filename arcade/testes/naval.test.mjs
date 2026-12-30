// node arcade/testes/naval.test.mjs : rules of the naval battle and thousands of whole matches (length and fairness).
import { TODOS } from '../src/catalogo.js';
import { regras, AGUA, ACERTO, FUNDO, SAIU, VOLTOU, vence, esconderMs } from '../src/jogos/naval-regra.js';
const rng = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok   ' : ' FALHA ') + t); if (!c) falhas++; }, R = rng(1);

// ---- fleets, on both sizes of sea
for (const q of [2, 4]) {
  const { CASAS, FROTA, casasDe, frotaOk, sorteia, encaixa } = regras(q); let ruins = 0, sem = 0; const uso = new Float64Array(CASAS);
  for (let k = 0; k < 4000; k++) {
    const f = sorteia(R); if (!frotaOk(f)) ruins++; f.forEach((b, i) => casasDe(b, FROTA[i]).forEach(c => uso[c]++));
    const i = k % FROTA.length, p = encaixa(f, i, R() * 9 - 2, R() * 9 - 2, k & 1), g = f.map((b, j) => (j === i ? p : b)); if (!frotaOk(g)) sem++;
  }
  ok(!ruins && !sem && Math.min(...uso) > 300, `${q} pessoas: frota sorteada é válida, barco solto cai em lugar válido, toda casa pode ter barco`);
}
{
  const { cabe, frotaOk, encaixa } = regras(2), f = [[0, 0, 0], [0, 2, 0], [4, 4, 1]]; ok(frotaOk(f) && !cabe(f, 1, [0, 1, 0]) && !cabe(f, 1, [3, 1, 0]) && cabe(f, 1, [5, 0, 1]), 'não encosta, nem pela quina'); ok(encaixa(f, 0, 1, 0, 0).join() === '0,0,0', 'solto no mesmo lugar, fica');
  ok([null, [], [[0, 0, 0]], [[0, 0, 0], [0, 2, 0], [5, 5, 1]], [[0, 0, 0], [0, 2, 2], [4, 4, 1]], [[0.5, 0, 0], [0, 2, 0], [4, 4, 1]], [['0', 0, 0], [0, 2, 0], [4, 4, 1]]].every(f => !frotaOk(f)), 'frota malformada é recusada');
}

// ---- one shot, one target
{
  const G = regras(3), { tiro: t } = G, ini = { c: 1000, f: [[[0, 0, 0], [0, 2, 0]], [[0, 0, 0], [0, 2, 0]], [[0, 0, 0], [0, 2, 0]]] }; let E = G.apura(0, ini, [[t(0, 1, 0), 1000]]);
  ok(E.ok && E.mar[1][0] === ACERTO && !E.mar[2][0] && !E.mar[0][0] && E.inteiras.join() === '5,4,5' && E.vez === 0, 'a bomba só mexe no mar do alvo; quem acerta continua'); ok(E.mirou[0] === 1 && E.levou[1] === 0 && G.abreEm(E, 0) === 1 && G.abreEm(E, 2) === 0, 'a próxima vez abre no último atacado; quem nunca atacou, no seguinte da roda');
  E = G.apura(0, ini, [[t(0, 1, 0), 1000], [t(0, 2, 0), 4000]]); ok(E.ok && E.vez === 1 && E.mar[2][0] === ACERTO, 'acertou e mudou de alvo; duas seguidas e passa a vez');
  E = G.apura(0, ini, [[t(0, 1, 0), 1000], [t(0, 1, 1), 4000], [t(1, 2, 24), 8000], [t(2, 1, 2), 12000]]); ok(E.ok && E.afundou[1][0] && E.mar[1][G.N] === AGUA && E.mar[1][0] === FUNDO, 'afundou: barco à mostra, água em volta');
  ok(![[[t(0, 0, 0), 1000]], [[t(0, 3, 0), 1000]], [[t(1, 2, 0), 1000]], [[t(0, 1, 25), 1000]], [[t(0, 1, 0), 100]], [[t(0, 1, 0), 1000], [t(0, 1, 0), 4000]], [[t(0, 1, 0), 1000], [t(0, 1, 1), 1300]], [[t(0, 1, 0), NaN]], [[t(0, 1, 0) + 0.5, 1000]], [[-1, 1000]]].some(L => G.apura(0, ini, L).ok), 'tiro em si mesmo, em quem não existe, fora da vez, do mar ou da hora, ou repetido é recusado');
  E = G.apura(0, ini, [[SAIU + 1, 1200]]); ok(!G.podeMirar(E, 0, 1) && !G.apura(0, ini, [[SAIU + 1, 1200], [t(0, 1, 0), 9000]]).ok, 'quem já caiu não é alvo');
}
{ const A = [[1, 10], [2, 20]], B = [[1, 10], [3, 19]], C = [[1, 10]]; ok(vence(A, C) && !vence(C, A) && vence(B, A) && !vence(A, B), 'duas listas: vence a maior, depois o tiro mais cedo'); }

// ---- more bombs, whoever left, tie-break
{
  const G = regras(4), ini = { c: 0, f: Array(4).fill([[0, 0, 0], [0, 2, 0]]) }, T = []; let E = G.apura(0, ini, T); const larg = [];
  while (E.tiros <= G.TRIPLO) { const o = G.abreEm(E, E.vez), L = G.abertas(E, E.vez, o); T.push([G.tiro(E.vez, o, L.at(-1)), E.abre]); E = G.apura(0, ini, T); if (!E.ok) { ok(false, 'roda de bombas'); break; } larg.push(E.ultimo.casas.length); }
  ok(larg.lastIndexOf(1) === G.DOBRO - 1 && larg.lastIndexOf(2) === G.TRIPLO - 1 && larg.at(-1) === 3, `uma bomba, duas a partir do tiro ${G.DOBRO}, três a partir do ${G.TRIPLO}`); E.tiros = 99; ok([0, 2, 4].map(c => G.alcance(E, c).join('')).join() === '012,123,234', 'as três ficam dentro do mar, em volta do dedo');
}
{
  const G = regras(3), { tiro: t, apura } = G, ini = { c: 0, f: Array(3).fill([[0, 0, 0], [0, 2, 0]]) }, c0 = apura(0, ini, [[SAIU + 1, 500]]);
  ok(c0.ok && !c0.inteiras[1] && c0.afundou[1].every(v => v) && !c0.fim && c0.vez === 0, 'quem abandonou: frota no fundo, a partida segue'); ok(apura(0, ini, [[SAIU, 500]]).vez === 1, 'na vez dele, passa');
  const v = apura(0, ini, [[SAIU + 1, 500], [VOLTOU + 1, 2000], [t(0, 2, 24), 3000]]); ok(v.ok && !v.inteiras[1] && v.vez === 1, 'voltou depois: joga sem frota'); ok(![[[SAIU + 7, 500]], [[VOLTOU, 500]], [[SAIU + 1, 500], [SAIU + 1, 900]]].some(L => apura(0, ini, L).ok), 'abandono malformado ou repetido é recusado'); ok(vence([[3, 900]], [[SAIU, 100]]) && !vence([[SAIU, 100]], [[3, 900]]), 'tiro vale mais que abandono no mesmo número');
  const k = apura(0, ini, []), f = ini.f; k.inteiras = [0, 0, 0]; k.caiu = [9, 9, 3]; k.acertos = [4, 5, 9]; ok([0, 1, 2].map(i => G.nota(k, f, i)).join() === '4,5,9', 'com 3, acerto dado vale ponto'); k.inteiras = [3, 3, 1]; k.acertos = [4, 4, 0]; k.acertou = [8, 6, 0]; k.caiu = [0, 0, 0]; ok(G.nota(k, f, 1) === 8 && G.nota(k, f, 0) === 7, 'mesmo número de acertos: quem chegou antes'); k.fora = [false, true, false]; ok(G.nota(k, f, 1) === 0, 'quem abandonou não vence');
}

// ---- whole matches at the pace of people, stopped by the real clock. How each one picks a target: the computer's way, like people (finish the wounded, pay back,
// insist), a herd (80% attack whoever was just attacked), always the weakest, always the leader.
const MESA = { 2: regras(2), 3: regras(3), 4: regras(4) }, LIMITE = TODOS.find(j => j.g === 'naval').dur, um = (L, R) => L[Math.floor(R() * L.length)], MODOS = {
  robo: (G, E, k, R, h) => G.escolheAlvo(E, k, h, R),
  gente(G, E, k, R) { const L = G.alvos(E, k), r = R(), f = L.filter(o => E.mar[o].includes(ACERTO)); return f.length && r < 0.5 ? um(f, R) : r < 0.7 && L.includes(E.levou[k]) ? E.levou[k] : r < 0.85 && L.includes(E.mirou[k]) ? E.mirou[k] : um(L, R); },
  manada(G, E, k, R) { const L = G.alvos(E, k), u = E.ultimo?.alvo; return L.includes(u) && R() < 0.8 ? u : um(L, R); },
  fraco: (G, E, k, R) => { const L = G.alvos(E, k), m = Math.min(...L.map(o => E.inteiras[o])); return um(L.filter(o => E.inteiras[o] === m), R); }, lider: (G, E, k, R) => { const L = G.alvos(E, k), m = Math.max(...L.map(o => E.inteiras[o])); return um(L.filter(o => E.inteiras[o] === m), R); },
};
function partida(q, hs, R, pensa, modo = 'robo') {
  const G = MESA[q], ini = { c: esconderMs(LIMITE) + 1100, f: Array.from({ length: q }, () => G.sorteia(R)) }, v0 = Math.floor(R() * q), T = []; let E = G.apura(v0, ini, T), relogio = false, vinga = 0, a1 = -1, passou = null; const desde = Array(q).fill(null), esp = []; let lider = -1;
  while (!E.fim) {
    const quem = E.vez, c = Math.round(E.abre + Math.min(G.VEZ, pensa[0] + R() * (pensa[1] - pensa[0]))), x = G.escolhe(E, quem, hs[quem], R, MODOS[modo](G, E, quem, R, hs[quem])); if (c > LIMITE - 1500) { relogio = true; break; } if (!x || !G.aberta(E, quem, x.o, x.casa)) { falhas++; break; } if (!E.inteiras[quem]) vinga++;
    if (a1 < 0) a1 = x.o; if (passou !== quem && desde[quem] != null) esp.push((E.abre - desde[quem]) / 1000); passou = quem; T.push([G.tiro(quem, x.o, x.casa), c]); E = G.apura(v0, ini, T); if (!E.ok || T.length > 200) { falhas++; break; } desde[quem] = E.abre;
    if (lider < 0 && G.vivos(E) === 2 && q > 2) { const m = Math.max(...E.inteiras), L = E.inteiras.map((_, k) => k).filter(k => E.inteiras[k] === m); lider = L.length === 1 ? L[0] : -2; }
  }
  const P = hs.map((_, k) => G.nota(E, ini.f, k)), topo = Math.max(...P); return { t: relogio ? LIMITE / 1000 : (E.ultimo.c + G.VOO + 1500) / 1000, n: T.length, relogio, empate: P.filter(p => p === topo).length > 1, ganhou: P.indexOf(topo), v0, vinga, a1, esp, lider, acertos: E.acertos };
}
const med = (L, p = 0.5) => L.sort((a, b) => a - b)[Math.floor(L.length * p)];
const NG = 400;
for (const [pensa, q, h, modo] of [...[2, 3, 4].flatMap(q => [0.8, 0.45].flatMap(h => (q > 2 ? ['robo', 'gente', 'manada', 'fraco', 'lider'] : ['robo']).map(m => [[2000, 6000], q, h, m]))), ...[2, 3, 4].flatMap(q => [[[3000, 8000], q, 0.45, 'gente'], [[2000, 6000], q, 0, 'gente']])]) {
  const L = Array.from({ length: NG }, (_, g) => partida(q, Array(q).fill(h), rng(g * 97 + q), pensa, modo)), lugar = Array(q).fill(0), pc = (n) => (100 * n / NG).toFixed(0) + '%', t = L.map(x => x.t), m = med(t), rel = L.filter(x => x.relogio).length / NG * 100, emp = L.filter(x => x.empate).length, esp = L.flatMap(x => x.esp), e = med(esp), a = L.filter(x => x.ganhou === x.a1).length / NG; for (const x of L) lugar[(x.ganhou - x.v0 + q) % q]++;
  const D = L.filter(x => x.lider >= 0);
  console.log(`       ${pensa.map(v => v / 1000).join(' a ')} s, ${q} pessoas, nível ${h}, ${modo.padEnd(6)}: ${med(L.map(x => x.n))} tiros, ${m.toFixed(0)} s (${med(t, 0.1).toFixed(0)} a ${med(t, 0.9).toFixed(0)}), relógio ${rel.toFixed(1)}%, espera ${e.toFixed(1)} s (p90 ${med(esp, 0.9).toFixed(1)}), vence por ordem ${lugar.map(pc).join(' ')}, o primeiro atacado vence ${pc(a * NG)}` + (q > 2 ? `, quem lidera a dois vence ${(100 * D.filter(x => x.ganhou === x.lider).length / D.length).toFixed(0)}%, vingança ${med(L.map(x => x.vinga))}` : ''));
  if (pensa[0] === 2000 && h) ok(rel < 5 && !emp && m > (q === 2 ? 100 : 120) && m <= (q === 2 ? 170 : modo === 'robo' || modo === 'gente' ? 180 : 190) && e <= 20 && a > 0.55 / q && Math.max(...lugar) / NG < 1.35 / q, 'no tempo certo, sem o relógio, espera curta, ninguém condenado');
}
for (const [a, b] of [[1, 0.45], [1, 0], [0.45, 0]]) { let v = 0; for (let g = 0; g < 600; g++) v += partida(2, [a, b], rng(g + 5000), [2000, 6000]).ganhou === 0; console.log(`       nível ${a} contra ${b}: ganha ${(v / 6).toFixed(0)}%`); ok(v / 600 > 0.6, 'o nível do computador muda o resultado'); }
// with one target per shot, my hits help everybody but the target: surviving is mostly in the hands of the others. So hits are points too (an even share is 25%).
for (const [a, b] of [[1, 0.45], [0.45, 0]]) { let v = 0, meus = 0, todos = 0; for (let g = 0; g < 400; g++) { const p = partida(4, [a, b, b, b], rng(g + 9000), [2000, 6000]); v += p.ganhou === 0; meus += p.acertos[0]; todos += p.acertos.reduce((x, y) => x + y, 0); } console.log(`       4 pessoas, nível ${a} contra três de ${b}: ganha ${(v / 4).toFixed(0)}%, dá ${(100 * meus / todos).toFixed(0)}% dos acertos`); ok(meus / todos > 0.27 && v / 400 > 0.29, 'com 4, o melhor acerta mais e vence mais'); }
console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
