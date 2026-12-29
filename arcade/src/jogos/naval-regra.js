// naval-regra.js: rules of the naval battle, without screen, clock or network. Everything is computed from facts:
// the start (time and the fleets) plus the numbered list of shots. Test: testes/naval.test.mjs.
export const N = 6, CASAS = N * N, FROTA = [3, 2, 2], TOTAL = 7;
export const VOO = 950, SEGUIDAS = 3; // ms a bomb flies; shots in a row at most
export const NADA = 0, AGUA = 1, ACERTO = 2, FUNDO = 3; // what is known about a cell
const PAUSA = { [NADA]: 350, [AGUA]: 350, [ACERTO]: 550, [FUNDO]: 1150 }; // ms to enjoy the result before the next turn opens
const FOLGA = 600; // ms two clocks may disagree

export const VEZ = 8000; // ms to shoot
export const DOBRO = { 2: 12, 3: 10, 4: 6 }; // from this shot on every shot drops two bombs, side by side
export const SAIU = 100, VOLTOU = 200; // entries of the log that are not shots
export const esconderMs = (dur) => Math.min(12000, Math.max(2500, dur * 0.12)); // short matches (tests) hide faster

// ---------------------------------------------------------------- fleets. A ship is [x, y, d]: first cell and d = 1 when it lies along y.
export const casasDe = ([x, y, d], tam) => Array.from({ length: tam }, (_, i) => (d ? (y + i) * N + x : y * N + x + i));
const VIZ = Array.from({ length: CASAS }, (_, c) => {
  const L = [], x = c % N, y = (c - x) / N;
  for (let j = Math.max(0, y - 1); j <= Math.min(N - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(N - 1, x + 1); i++) if (i !== x || j !== y) L.push(j * N + i);
  return L;
});
const dentro = ([x, y, d], tam) => [x, y].every(v => Number.isInteger(v) && v >= 0) && (d === 0 || d === 1) && (d ? x < N && y + tam <= N : x + tam <= N && y < N);

/** Can ship i lie at b while the others stay where they are? No overlap, no touching, not even by a corner. */
export function cabe(frota, i, b) {
  if (!dentro(b, FROTA[i])) return false;
  const meu = new Set(casasDe(b, FROTA[i]).flatMap(c => [c, ...VIZ[c]]));
  return frota.every((o, j) => j === i || !o || !casasDe(o, FROTA[j]).some(c => meu.has(c)));
}
export const frotaOk = (f) => Array.isArray(f) && f.length === FROTA.length && f.every((b, i) => Array.isArray(b) && b.length === 3 && dentro(b, FROTA[i])) && f.every((b, i) => cabe(f, i, b));

export function sorteia(R) {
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
export function encaixa(frota, i, x, y, d) {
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
/**
 * ini = { c, f: [fleet per player] }, T = the numbered log. An entry is [cell, ms] = a shot, [SAIU + k, ms] = player k left for good
 * (the fleet goes down and the turn is skipped), [VOLTOU + k, ms] = k is back: plays on like somebody without a fleet.
 * Whoever lost the fleet keeps the turn: cannot win any more, but can still choose who does not.
 * Returns the whole state; ok = false when some entry breaks the rules.
 */
export function apura(q, primeiro, ini, T) {
  const mar = Array.from({ length: q }, () => new Uint8Array(CASAS)), barcos = ini.f.map(f => f.map((b, i) => casasDe(b, FROTA[i])));
  const E = { q, mar, afundou: ini.f.map(() => FROTA.map(() => false)), inteiras: Array(q).fill(TOTAL), acertos: Array(q).fill(0), acertou: Array(q).fill(0), caiu: Array(q).fill(0), fora: Array(q).fill(false), vez: primeiro, seg: 0, abre: ini.c, n: 0, tiros: 0, ultimo: null, fim: false, ok: true };
  const passa = () => { E.seg = 0; for (let i = 0; i < q; i++) { E.vez = (E.vez + 1) % q; if (!E.fora[E.vez]) return; } };
  for (const [casa, c] of T) {
    E.n++;
    if (casa >= SAIU) {
      const volta = casa >= VOLTOU, k = casa - (volta ? VOLTOU : SAIU); if (E.fim || !(k < q) || E.fora[k] !== volta || !(c >= (E.ultimo ? E.ultimo.c : ini.c) - FOLGA)) { E.ok = false; return E; }
      E.fora[k] = !volta; E.ultimo = { quem: k, casa: -1, casas: [], c, res: [], maior: NADA, saiu: !volta, voltou: volta }; if (volta) continue;
      if (E.inteiras[k]) { E.inteiras[k] = 0; E.caiu[k] = E.n; mar[k].fill(AGUA); barcos[k].forEach((b, i) => { E.afundou[k][i] = true; for (const x of b) mar[k][x] = FUNDO; }); }
      E.abre = Math.max(E.abre, c + 1100); E.fim = vivos(E) < 2; if (E.vez === k) passa(); continue;
    }
    if (E.fim || !(c >= E.abre - FOLGA) || !aberta(E, E.vez, casa)) { E.ok = false; return E; }
    const quem = E.vez, casas = alcance(E, casa), res = []; let maior = NADA, novo = false; E.tiros++;
    for (const alvo of casas) for (let o = 0; o < q; o++) {
      if (o === quem || E.caiu[o] || mar[o][alvo]) continue;
      const i = barcos[o].findIndex(b => b.includes(alvo));
      if (i < 0) { mar[o][alvo] = AGUA; res.push({ o, c: alvo, r: AGUA }); maior = Math.max(maior, AGUA); continue; }
      novo = true; mar[o][alvo] = ACERTO; E.inteiras[o]--; E.acertos[quem]++; E.acertou[quem] = E.n;
      const foi = barcos[o][i].every(x => mar[o][x] === ACERTO);
      if (foi) { // the whole ship shows up, and everybody knows the water around it is empty
        E.afundou[o][i] = true;
        for (const x of barcos[o][i]) mar[o][x] = FUNDO;
        for (const x of barcos[o][i]) for (const v of VIZ[x]) if (!mar[o][v]) mar[o][v] = AGUA;
      }
      if (!E.inteiras[o]) E.caiu[o] = E.n;
      res.push({ o, c: alvo, r: foi ? FUNDO : ACERTO, i, fora: !E.inteiras[o] }); maior = Math.max(maior, foi ? FUNDO : ACERTO);
    }
    E.ultimo = { quem, casa, casas, c, res, maior }; E.abre = c + VOO + PAUSA[maior]; E.fim = vivos(E) < 2;
    E.seg = novo ? E.seg + 1 : 0; if (!novo || E.seg >= SEGUIDAS) passa();
  }
  return E;
}
export const vivos = (E) => E.inteiras.filter(v => v > 0).length;
/** Cells a shot at `casa` covers: one, or two side by side once the match reached the double bombs. */
export const alcance = (E, casa) => (E.tiros < DOBRO[E.q] ? [casa] : casa % N === N - 1 ? [casa - 1, casa] : [casa, casa + 1]);
const tem = (E, quem, c) => { for (let o = 0; o < E.q; o++) if (o !== quem && E.inteiras[o] && !E.mar[o][c]) return true; return false; };
/** A cell is open for a shooter while some living opponent has an unknown there (or beside it, with double bombs). */
export const aberta = (E, quem, casa) => Number.isInteger(casa) && casa >= 0 && casa < CASAS && alcance(E, casa).some(c => tem(E, quem, c));
export const abertas = (E, quem) => Array.from({ length: CASAS }, (_, c) => c).filter(c => aberta(E, quem, c));

/** Final order. Cells afloat, whole ships, who fell later, more hits given, who gave them first. Negative: a comes before b. */
const inteiros = (E, k, f) => f[k].filter((b, i) => casasDe(b, FROTA[i]).every(c => E.mar[k][c] < ACERTO)).length;
export function compara(E, f, a, b) { return E.inteiras[b] - E.inteiras[a] || inteiros(E, b, f) - inteiros(E, a, f) || E.caiu[b] - E.caiu[a] || E.fora[a] - E.fora[b] || E.acertos[b] - E.acertos[a] || E.acertou[a] - E.acertou[b]; }
/** Score of player k: cells afloat. Tied at the top, the better one gets one more, so there is one winner. */
export function nota(E, f, k) {
  const topo = Math.max(...E.inteiras), L = E.inteiras.map((_, o) => o).filter(o => E.inteiras[o] === topo);
  return E.inteiras[k] + (L.length > 1 && L.includes(k) && L.every(o => o === k || compara(E, f, k, o) < 0) ? 1 : 0);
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

// ---------------------------------------------------------------- the computer: uses only what everybody can see
/** Chance map: in how many ways can the ships still afloat cover each cell. */
export function mapa(E, quem) {
  const P = new Float64Array(CASAS);
  for (let o = 0; o < E.q; o++) {
    if (o === quem || !E.inteiras[o]) continue; const M = E.mar[o];
    FROTA.forEach((tam, i) => {
      if (E.afundou[o][i]) return;
      for (let d = 0; d < 2; d++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        if (!dentro([x, y, d], tam)) continue; const L = casasDe([x, y, d], tam); if (L.some(c => M[c] === AGUA || M[c] === FUNDO)) continue;
        const h = L.filter(c => M[c] === ACERTO).length, w = h ? 25 * h : 1; for (const c of L) if (!M[c]) P[c] += w;
      }
    });
  }
  return P;
}
export function escolhe(E, quem, h, R) {
  const L = abertas(E, quem); if (!L.length) return -1;
  if (R() < 0.75 * (1 - h) ** 1.3) return L[Math.floor(R() * L.length)]; // forgets what it knew and shoots anywhere
  const P = mapa(E, quem), ruido = 1.6 * (1 - h); let m = -1, v = -1;
  for (const c of L) { const n = alcance(E, c).reduce((s, x) => s + P[x], 0) * (1 + ruido * (R() - 0.5)) + R() * 0.01; if (n > v) { v = n; m = c; } }
  return m;
}
