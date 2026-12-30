// naval-regra.js: rules of the naval battle, without screen, clock or network. Everything is computed from facts:
// the start (time and the fleets) plus the numbered list of shots. Test: testes/naval.test.mjs.
// One attack has one target: a shot says who fired, at whom, and at which cell.
export const NADA = 0, AGUA = 1, ACERTO = 2, FUNDO = 3; // what is known about a cell
export const SAIU = 10000, VOLTOU = 20000; // entries of the log that are not shots
const FOLGA = 600; // ms two clocks may disagree
export const esconderMs = (dur) => Math.min(12000, Math.max(2500, dur * 0.12)); // short matches (tests) hide faster

/**
 * The numbers of each party size. N: side of the sea; frota: ship lengths; dobro/triplo: from this shot on every shot drops two/three bombs in a row;
 * seguidas: shots in a row for whoever keeps hitting; vez: ms to shoot; voo: ms a bomb flies; pausa: ms to enjoy the result, by result.
 * With one target per shot a big party would take three times as long, so it plays on a smaller sea with a smaller fleet and gets more bombs sooner.
 */
export const MESAS = {
  2: { N: 6, frota: [3, 2, 2], dobro: 12, triplo: 1e9, seguidas: 3, vez: 8000, voo: 950, pausa: [350, 350, 550, 1150] },
  3: { N: 5, frota: [3, 2], dobro: 6, triplo: 1e9, seguidas: 2, vez: 8000, voo: 1150, pausa: [350, 350, 550, 1150] },
  4: { N: 5, frota: [3, 2], dobro: 4, triplo: 10, seguidas: 1, vez: 8000, voo: 1100, pausa: [300, 300, 500, 1000] },
};

export function regras(q, mesa = MESAS[q]) {
  const { N, frota: FROTA, dobro: DOBRO, triplo: TRIPLO, seguidas: SEGUIDAS, vez: VEZ, voo: VOO, pausa: PAUSA } = mesa, CASAS = N * N, TOTAL = FROTA.reduce((a, b) => a + b, 0);

  // ---------------------------------------------------------------- fleets. A ship is [x, y, d]: first cell and d = 1 when it lies along y.
  const casasDe = ([x, y, d], tam) => Array.from({ length: tam }, (_, i) => (d ? (y + i) * N + x : y * N + x + i));
  const VIZ = Array.from({ length: CASAS }, (_, c) => {
    const L = [], x = c % N, y = (c - x) / N;
    for (let j = Math.max(0, y - 1); j <= Math.min(N - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(N - 1, x + 1); i++) if (i !== x || j !== y) L.push(j * N + i);
    return L;
  });
  const dentro = ([x, y, d], tam) => [x, y].every(v => Number.isInteger(v) && v >= 0) && (d === 0 || d === 1) && (d ? x < N && y + tam <= N : x + tam <= N && y < N);
  /** Can ship i lie at b while the others stay where they are? No overlap, no touching, not even by a corner. */
  function cabe(frota, i, b) {
    if (!dentro(b, FROTA[i])) return false;
    const meu = new Set(casasDe(b, FROTA[i]).flatMap(c => [c, ...VIZ[c]]));
    return frota.every((o, j) => j === i || !o || !casasDe(o, FROTA[j]).some(c => meu.has(c)));
  }
  const frotaOk = (f) => Array.isArray(f) && f.length === FROTA.length && f.every((b, i) => Array.isArray(b) && b.length === 3 && dentro(b, FROTA[i])) && f.every((b, i) => cabe(f, i, b));
  function sorteia(R) {
    for (;;) {
      const f = [];
      for (let i = 0; i < FROTA.length; i++) for (let k = 0; k < 40 && !f[i]; k++) {
        const d = R() < 0.5 ? 1 : 0, m = N - FROTA[i] + 1, a = Math.floor(R() * m), b = Math.floor(R() * N), p = d ? [b, a, 1] : [a, b, 0];
        if (cabe(f, i, p)) f[i] = p;
      }
      if (frotaOk(f)) return f;
    }
  }
  /** Nearest valid place for ship i. (x, y) is where its middle is wanted, in cells; keeps the direction if it can. */
  function encaixa(frota, i, x, y, d) {
    const tam = FROTA[i], m = (tam - 1) / 2; let melhor = null, dist = 1e9;
    for (const dd of [d, 1 - d]) {
      for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
        const b = [k, j, dd], e = Math.hypot(k + (dd ? 0 : m) - x, j + (dd ? m : 0) - y);
        if (e < dist - 1e-9 && cabe(frota, i, b)) { dist = e; melhor = b; }
      }
      if (melhor) return melhor;
    }
    return frota[i];
  }

  // ---------------------------------------------------------------- the match
  const tiro = (quem, alvo, casa) => quem * 1000 + alvo * 100 + casa, le = (x) => ({ quem: Math.floor(x / 1000), alvo: Math.floor(x / 100) % 10, casa: x % 100 });
  /**
   * ini = { c, f: [fleet per player] }, T = the numbered log. An entry is [tiro(who, target, cell), ms], [SAIU + k, ms] = player k left for good
   * (the fleet goes down and the turn is skipped), [VOLTOU + k, ms] = k is back: plays on like somebody without a fleet.
   * Whoever lost the fleet keeps the turn: cannot win any more, but can still choose who does not.
   * Returns the whole state; ok = false when some entry breaks the rules.
   */
  function apura(primeiro, ini, T) {
    const mar = Array.from({ length: q }, () => new Uint8Array(CASAS)), barcos = ini.f.map(f => f.map((b, i) => casasDe(b, FROTA[i])));
    const E = { q, mar, afundou: ini.f.map(() => FROTA.map(() => false)), inteiras: Array(q).fill(TOTAL), acertos: Array(q).fill(0), acertou: Array(q).fill(0), caiu: Array(q).fill(0), fora: Array(q).fill(false), mirou: Array(q).fill(-1), levou: Array(q).fill(-1), vez: primeiro, seg: 0, abre: ini.c, n: 0, tiros: 0, ultimo: null, fim: false, ok: true };
    const passa = () => { E.seg = 0; for (let i = 0; i < q; i++) { E.vez = (E.vez + 1) % q; if (!E.fora[E.vez]) return; } };
    for (const [x, c] of T) {
      E.n++;
      if (x >= SAIU) {
        const volta = x >= VOLTOU, k = x - (volta ? VOLTOU : SAIU); if (E.fim || !(k < q) || E.fora[k] !== volta || !(c >= (E.ultimo ? E.ultimo.c : ini.c) - FOLGA)) { E.ok = false; return E; }
        E.fora[k] = !volta; E.ultimo = { quem: k, alvo: k, casa: -1, casas: [], c, res: [], maior: NADA, saiu: !volta, voltou: volta }; if (volta) continue;
        if (E.inteiras[k]) { E.inteiras[k] = 0; E.caiu[k] = E.n; mar[k].fill(AGUA); barcos[k].forEach((b, i) => { E.afundou[k][i] = true; for (const y of b) mar[k][y] = FUNDO; }); }
        E.abre = Math.max(E.abre, c + 1100); E.fim = vivos(E) < 2; if (E.vez === k) passa(); continue;
      }
      const { quem, alvo: o, casa } = le(x);
      if (E.fim || quem !== E.vez || !(c >= E.abre - FOLGA) || !aberta(E, quem, o, casa)) { E.ok = false; return E; }
      const casas = alcance(E, casa), res = []; let maior = NADA, novo = false; E.tiros++; E.mirou[quem] = o; E.levou[o] = quem;
      for (const a of casas) {
        if (E.caiu[o] || mar[o][a]) continue;
        const i = barcos[o].findIndex(b => b.includes(a));
        if (i < 0) { mar[o][a] = AGUA; res.push({ o, c: a, r: AGUA }); maior = Math.max(maior, AGUA); continue; }
        novo = true; mar[o][a] = ACERTO; E.inteiras[o]--; E.acertos[quem]++; E.acertou[quem] = E.n;
        const foi = barcos[o][i].every(y => mar[o][y] === ACERTO);
        if (foi) { // the whole ship shows up, and everybody knows the water around it is empty
          E.afundou[o][i] = true;
          for (const y of barcos[o][i]) mar[o][y] = FUNDO;
          for (const y of barcos[o][i]) for (const v of VIZ[y]) if (!mar[o][v]) mar[o][v] = AGUA;
        }
        if (!E.inteiras[o]) E.caiu[o] = E.n;
        res.push({ o, c: a, r: foi ? FUNDO : ACERTO, i, fora: !E.inteiras[o] }); maior = Math.max(maior, foi ? FUNDO : ACERTO);
      }
      E.ultimo = { quem, alvo: o, casa, casas, c, res, maior }; E.abre = c + VOO + PAUSA[maior]; E.fim = vivos(E) < 2;
      E.seg = novo ? E.seg + 1 : 0; if (!novo || E.seg >= SEGUIDAS) passa();
    }
    return E;
  }
  const vivos = (E) => E.inteiras.filter(v => v > 0).length;
  const bombas = (E) => 1 + (E.tiros >= DOBRO) + (E.tiros >= TRIPLO);
  /** Cells a shot at `casa` covers: one, two or three in a row, pushed back inside when they would leave the sea. */
  const alcance = (E, casa) => { const n = bombas(E), x = casa % N, a = casa - x + Math.min(N - n, n > 2 ? Math.max(0, x - 1) : x); return Array.from({ length: n }, (_, i) => a + i); };
  /** Whom may `quem` attack? Everybody afloat but himself. */
  const podeMirar = (E, quem, o) => Number.isInteger(o) && o >= 0 && o < q && o !== quem && E.inteiras[o] > 0;
  /** A cell is open while the target has something unknown under the bombs. */
  const aberta = (E, quem, o, casa) => podeMirar(E, quem, o) && Number.isInteger(casa) && casa >= 0 && casa < CASAS && alcance(E, casa).some(c => !E.mar[o][c]);
  const abertas = (E, quem, o) => Array.from({ length: CASAS }, (_, c) => c).filter(c => aberta(E, quem, o, c));
  /** Whose sea opens on a turn: the last one attacked, or the next in line, so nobody's laziness gangs up on one player. Same answer on every phone. */
  const abreEm = (E, quem) => { if (podeMirar(E, quem, E.mirou[quem])) return E.mirou[quem]; for (let i = 1; i < q; i++) if (podeMirar(E, quem, (quem + i) % q)) return (quem + i) % q; return -1; };
  const alvos = (E, quem) => Array.from({ length: q }, (_, o) => o).filter(o => podeMirar(E, quem, o));

  /** Points of player k: cells afloat and, with 3 or 4, also the hits given. With one target per shot, surviving alone would be in the hands of the others. */
  const total = (E, k) => (q > 2 && E.fora[k] ? 0 : E.inteiras[k] + (q > 2 ? E.acertos[k] : 0));
  /** Final order. Points, cells afloat, whole ships, who fell later, more hits given, who gave them first. Negative: a comes before b. */
  const inteiros = (E, k, f) => f[k].filter((b, i) => casasDe(b, FROTA[i]).every(c => E.mar[k][c] < ACERTO)).length;
  const compara = (E, f, a, b) => total(E, b) - total(E, a) || E.inteiras[b] - E.inteiras[a] || inteiros(E, b, f) - inteiros(E, a, f) || E.caiu[b] - E.caiu[a] || E.fora[a] - E.fora[b] || E.acertos[b] - E.acertos[a] || E.acertou[a] - E.acertou[b];
  /** Final score of player k. Tied at the top, the better one gets one more, so there is one winner. */
  function nota(E, f, k) {
    const topo = Math.max(...E.inteiras.map((_, o) => total(E, o))), L = E.inteiras.map((_, o) => o).filter(o => total(E, o) === topo);
    return total(E, k) + (L.length > 1 && L.includes(k) && L.every(o => o === k || compara(E, f, k, o) < 0) ? 1 : 0);
  }

  // ---------------------------------------------------------------- the computer: uses only what everybody can see
  /** Chance map of one sea: in how many ways can the ships still afloat cover each cell. */
  function mapa(E, o) {
    const P = new Float64Array(CASAS), M = E.mar[o];
    FROTA.forEach((tam, i) => {
      if (E.afundou[o][i]) return;
      for (let d = 0; d < 2; d++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        if (!dentro([x, y, d], tam)) continue; const L = casasDe([x, y, d], tam); if (L.some(c => M[c] === AGUA || M[c] === FUNDO)) continue;
        const h = L.filter(c => M[c] === ACERTO).length, w = h ? 25 * h : 1; for (const c of L) if (!M[c]) P[c] += w;
      }
    });
    return P;
  }
  const ferido = (E, o) => E.mar[o].includes(ACERTO);
  /**
   * Whom to attack. The good one finishes a ship that is already hit, and otherwise goes for whoever is winning; the weak one follows its temper:
   * the same as before, whoever hit it last, or anybody.
   */
  function escolheAlvo(E, quem, h, R) {
    const L = alvos(E, quem); if (L.length < 2) return L.length ? L[0] : -1;
    if (R() > 0.25 + 0.65 * h) { const r = R(), a = r < 0.4 ? E.mirou[quem] : r < 0.75 ? E.levou[quem] : -1; return L.includes(a) ? a : L[Math.floor(R() * L.length)]; }
    let m = L[0], v = -1e9; for (const o of L) { const n = E.inteiras[o] + (ferido(E, o) ? 2.2 : 0) + (E.levou[quem] === o ? 0.6 : 0) + R(); if (n > v) { v = n; m = o; } } return m;
  }
  function escolhe(E, quem, h, R, o = escolheAlvo(E, quem, h, R)) {
    const L = o < 0 ? [] : abertas(E, quem, o); if (!L.length) return null;
    if (R() < 0.75 * (1 - h) ** 1.3) return { o, casa: L[Math.floor(R() * L.length)] }; // forgets what it knew and shoots anywhere
    const P = mapa(E, o), ruido = 1.6 * (1 - h); let m = -1, v = -1;
    for (const c of L) { const n = alcance(E, c).reduce((s, x) => s + P[x], 0) * (1 + ruido * (R() - 0.5)) + R() * 0.01; if (n > v) { v = n; m = c; } }
    return { o, casa: m };
  }
  return { q, N, FROTA, CASAS, TOTAL, DOBRO, TRIPLO, SEGUIDAS, VEZ, VOO, casasDe, cabe, frotaOk, sorteia, encaixa, tiro, le, apura, vivos, bombas, alcance, podeMirar, aberta, abertas, abreEm, alvos, compara, total, nota, mapa, escolheAlvo, escolhe };
}

/** Which of two logs stands: the longer one; same length, at the first difference a shot beats an absence, then the earliest. Same answer on every phone. */
export function vence(A, B) {
  if (A.length !== B.length) return A.length > B.length;
  for (let i = 0; i < A.length; i++) {
    const [a, ta] = A[i], [b, tb] = B[i]; if (a === b && ta === tb) continue;
    if (a >= SAIU !== b >= SAIU) return a < SAIU; return ta !== tb ? ta < tb : a < b;
  }
  return true;
}
