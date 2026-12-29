// piao-regra.js: physics, rounds and computer player of the spinning tops. Pure: no screen, no clock, no network.
// Only + - * / and Math.sqrt touch the motion, so every phone gets the same numbers from the same commands.
export const RAIO = 1, DT = 1 / 60;           // radius of a top; one step
export const TIGELA = { 2: 4.2, 3: 4.75, 4: 5.15 };  // radius of the bowl by number of players
export const ALVO = { 2: 6, 3: 5, 4: 4 };        // points that end the match
export const JOGO = 0, FESTA = 1, CAINDO = 2, FIM = 3;  // modes: playing, somebody has just won the round, tops coming down, over
export const TICKS = { festa: 68, ninguem: 110, caindo: 34, murcha: 720, depoisDaQueda: 180, encolhe: 400 };
export const BEIRA = 0.36;                       // from the edge to the point of no return
const FORCA = 21, FREIA = 1.75, ARRASTO = 2.5, VOO = 1.0, LADO = 3.2, TETO = 14.5;
const ARRANQUE = 72, DE_DENTRO = 1.4;             // steps to full power at the start of a round; bonus of a hit that pushes outwards
const PUXA = 4.5, TOMBA = 5;                     // slope of the bowl, slope of the rim
const MINIMO = 0.4;                              // radius the bowl shrinks to: no room for two

// State: one flat Float64Array. Per top: x z vx vz, t (steps without control), on, n (step it fell), por (who hit it last), em (when).
export const P = 9, X = 0, Z = 1, VX = 2, VZ = 3, TONTO = 4, VIVO = 5, CAIU = 6, POR = 7, EM = 8;
// Then the round: mode, step it began, round, winner of it (-1), step of the last fall, points[4]; then the last hit of each pair, only for the eye.
export const G = 4 * P, MODO = G, DESDE = G + 1, RODADA = G + 2, VENCEU = G + 3, QUEDA = G + 4, INICIO = G + 5, PTS = G + 6, FATOS = PTS + 4;
export const C = 7, TAM = FATOS + 6 * C;          // hit: step, a, b, strength, x, z, share of a
const PAR = [[-1, 0, 1, 2], [0, -1, 3, 4], [1, 3, -1, 5], [2, 4, 5, -1]];

/** Seats of round r: evenly around the bowl, turned a bit every round. Rounded, so every phone starts from the same numbers. */
export function vaga(q, r, k) {
  const a = k / q * Math.PI * 2 + (q === 2 ? 0.5 : q === 3 ? Math.PI / 2 : Math.PI / 4) + r * 0.7, d = TIGELA[q] * 0.7;
  return [Math.round(Math.cos(a) * d * 1e4) / 1e4, Math.round(Math.sin(a) * d * 1e4) / 1e4];
}
export function inicio(q) {
  const s = new Float64Array(TAM); s[RODADA] = 0; s[VENCEU] = -1; s[QUEDA] = -1;
  for (let k = 0; k < q; k++) poe(s, q, k); for (let i = 0; i < 6; i++) s[FATOS + i * C] = -1e6; return s;
}
function poe(s, q, k) { const b = k * P, [x, z] = vaga(q, s[RODADA], k); s[b] = x; s[b + 1] = z; s[b + VX] = s[b + VZ] = s[b + TONTO] = 0; s[b + VIVO] = 1; s[b + CAIU] = -1; s[b + POR] = -1; s[b + EM] = -1e6; }

/** Radius of the bowl at step n. It lets air out after 12 s, or 3 s after a fall. */
export function raioDe(s, q, n) {
  const R = TIGELA[q]; if (s[MODO] === CAINDO) return R;
  const t = murchaEm(s), ate = s[MODO] === JOGO ? n : s[DESDE], u = Math.min(1, Math.max(0, (ate - t) / TICKS.encolhe)); return R + (MINIMO - R) * u;
}
export const murchaEm = (s) => { const a = s[INICIO] + TICKS.murcha; return s[QUEDA] >= 0 ? Math.min(a, s[QUEDA] + TICKS.depoisDaQueda) : a; };
export const vivos = (s, q) => { let c = 0; for (let k = 0; k < q; k++) c += s[k * P + VIVO]; return c; };

/** One step. cmds[k] = [x, z] in hundredths (length up to 100); a third number = 1: this player left. */
export function passo(s, q, cmds, n) {
  const modo = s[MODO], R = raioDe(s, q, n), preso = modo === CAINDO, gas = modo === JOGO ? Math.min(1, 0.14 + 0.86 * (n - s[INICIO]) / ARRANQUE) : 1;
  for (let k = 0; k < q; k++) {
    const b = k * P; let vx = s[b + VX], vz = s[b + VZ];
    if (!s[b + VIVO]) { s[b + VX] = vx * 0.985; s[b + VZ] = vz * 0.985; s[b] += vx * DT; s[b + 1] += vz * DT; continue; }
    if (preso) continue;
    const c = cmds[k], x = s[b], z = s[b + 1], r = Math.sqrt(x * x + z * z) || 1e-6, tonto = s[b + TONTO] > 0; let ax = 0, az = 0;
    if (c[0] || c[1]) {
      const ix = c[0] / 100, iz = c[1] / 100, m = Math.sqrt(ix * ix + iz * iz), ux = ix / m, uz = iz / m, frente = vx * ux + vz * uz;
      const f = FORCA * gas * (tonto ? 0.12 : r > R ? 0.7 : 1) * (frente < 0 ? FREIA : 1); ax = ix * f; az = iz * f;
      if (!tonto) { const l = LADO * m; ax -= (vx - ux * frente) * l; az -= (vz - uz * frente) * l; } // the rubber foot bites: turns are firm
    }
    const g = r < R ? -PUXA * (r / R) * (r / R) : TOMBA, a = tonto ? VOO : ARRASTO;
    vx += (ax + x / r * g - vx * a) * DT; vz += (az + z / r * g - vz * a) * DT;
    const v = Math.sqrt(vx * vx + vz * vz); if (v > TETO) { vx *= TETO / v; vz *= TETO / v; }
    s[b + VX] = vx; s[b + VZ] = vz; s[b] = x + vx * DT; s[b + 1] = z + vz * DT; if (tonto) s[b + TONTO]--;
  }
  if (preso) { if (n - s[DESDE] >= TICKS.caindo) { s[MODO] = JOGO; s[DESDE] = s[INICIO] = n; s[QUEDA] = -1; } return; }
  for (let i = 0; i < q; i++) for (let j = i + 1; j < q; j++) if (s[i * P + VIVO] && s[j * P + VIVO]) bate(s, i, j, n, R);
  // falls
  for (let k = 0; k < q; k++) {
    const b = k * P; if (!s[b + VIVO]) continue; const r = Math.sqrt(s[b] * s[b] + s[b + 1] * s[b + 1]); if (r <= R + BEIRA) continue;
    const ux = s[b] / r, uz = s[b + 1] / r, fora = s[b + VX] * ux + s[b + VZ] * uz; if (fora < 3.4) { s[b + VX] += ux * (3.4 - fora); s[b + VZ] += uz * (3.4 - fora); } // never lands on the rim
    if (modo !== JOGO) { s[b] = ux * R; s[b + 1] = uz * R; s[b + VX] = -ux; s[b + VZ] = -uz; continue; } // the winner's lap cannot go wrong
    s[b + VIVO] = 0; s[b + CAIU] = n; s[QUEDA] = n; if (n - s[b + EM] > 200) s[b + POR] = -1;
  }
  if (modo === JOGO) {
    const c = vivos(s, q); if (c > 1) return; s[VENCEU] = -1; for (let k = 0; k < q; k++) if (s[k * P + VIVO]) s[VENCEU] = k;
    if (s[VENCEU] >= 0) s[PTS + s[VENCEU]]++; s[MODO] = s[VENCEU] >= 0 && s[PTS + s[VENCEU]] >= ALVO[q] ? FIM : FESTA; s[DESDE] = n;
  } else if (modo === FESTA && n - s[DESDE] >= (s[VENCEU] < 0 ? TICKS.ninguem : TICKS.festa)) {
    s[MODO] = CAINDO; s[DESDE] = n; s[RODADA]++; s[QUEDA] = -1; let aqui = 0; for (let k = 0; k < q; k++) if (!cmds[k][2]) aqui++;
    for (let k = 0; k < q; k++) { poe(s, q, k); if (cmds[k][2] && aqui > 1) { s[k * P + VIVO] = 0; s[k * P + CAIU] = -2; s[k * P] = 40; } } // whoever left sits out
  }
}

/** Two tops touch: whoever comes faster along the line between them pushes much more. */
function bate(s, i, j, n, R) {
  const a = i * P, b = j * P, dx = s[b] - s[a], dz = s[b + 1] - s[a + 1], d2 = dx * dx + dz * dz, D = 2 * RAIO; if (d2 >= D * D) return;
  const d = Math.sqrt(d2) || 1e-6, nx = d2 ? dx / d : 1, nz = d2 ? dz / d : 0, o = (D - d) / 2; s[a] -= nx * o; s[a + 1] -= nz * o; s[b] += nx * o; s[b + 1] += nz * o;
  const va = s[a + VX] * nx + s[a + VZ] * nz, vb = s[b + VX] * nx + s[b + VZ] * nz, c = va - vb; if (c <= 0) return;
  let pa, pb, w = 0.5; // speed along the line after the hit
  if (c < 1.3) { const m = (va + vb) / 2; pa = m - c * 0.15; pb = m + c * 0.15; }
  else {
    const p = va > 0 ? va * va : 0, r = vb < 0 ? vb * vb : 0; w = p / (p + r + 1e-9);
    // from the inside outwards it hurts more: the place counts, not only the speed
    const fb = (s[b] * nx + s[b + 1] * nz) / R, fa = -(s[a] * nx + s[a + 1] * nz) / R, eb = 1 + DE_DENTRO * (fb > 1 ? 1 : fb > 0 ? fb : 0), ea = 1 + DE_DENTRO * (fa > 1 ? 1 : fa > 0 ? fa : 0);
    pb = (vb > 0 ? vb : 0) + (1.2 * w + c * (0.12 + 0.85 * w)) * eb; pa = (va < 0 ? va : 0) - (1.2 * (1 - w) + c * (0.12 + 0.85 * (1 - w))) * ea;
  }
  const giro = c < 1.3 ? 0 : c * 0.09; // both spin the same way: they slide off each other to the side
  s[a + VX] += nx * (pa - va) + nz * giro; s[a + VZ] += nz * (pa - va) - nx * giro; s[b + VX] += nx * (pb - vb) - nz * giro; s[b + VZ] += nz * (pb - vb) + nx * giro;
  if (c < 1.3) return; const t = (v) => (v > 3.5 ? Math.min(13, Math.round(3 + 0.7 * v)) : 0);
  s[a + TONTO] = Math.max(s[a + TONTO], t(-pa)); s[b + TONTO] = Math.max(s[b + TONTO], t(pb));
  if (-pa > 2) { s[a + POR] = j; s[a + EM] = n; } if (pb > 2) { s[b + POR] = i; s[b + EM] = n; }
  const f = FATOS + PAR[i][j] * C; s[f] = n; s[f + 1] = i; s[f + 2] = j; s[f + 3] = c; s[f + 4] = (s[a] + s[b]) / 2; s[f + 5] = (s[a + 1] + s[b + 1]) / 2; s[f + 6] = w;
}

// ---- network form: whole numbers, positions in 1/10000. The hits stay out: they only matter to the eye.
export function fecha(s, q) {
  const L = [s[MODO], s[DESDE], s[RODADA], s[VENCEU], s[QUEDA], s[INICIO]]; for (let k = 0; k < q; k++) L.push(s[PTS + k]);
  for (let k = 0; k < q; k++) { const b = k * P; for (let i = 0; i < P; i++) L.push(i < 4 ? Math.round(s[b + i] * 1e4) : s[b + i]); } return L;
}
/** n = step it belongs to. Every number has its range: a broken or false state is refused whole. */
export function abre(L, q, base, n = 1e6) {
  if (!Array.isArray(L) || L.length !== 6 + q + q * P || !L.every(Number.isInteger)) return null; const entre = (v, a, b) => v >= a && v <= b;
  if (!entre(L[0], 0, 3) || !entre(L[1], 0, n) || !entre(L[2], 0, 200) || !entre(L[3], -1, q - 1) || !entre(L[4], -1, n) || !entre(L[5], 0, n)) return null;
  const s = Float64Array.from(base); for (let i = 0; i < 6; i++) s[G + i] = L[i];
  for (let k = 0; k < q; k++) { if (!entre(L[6 + k], 0, ALVO[q])) return null; s[PTS + k] = L[6 + k]; }
  for (let k = 0; k < q; k++) {
    const v = L.slice(6 + q + k * P, 6 + q + k * P + P); if (!v.slice(0, 2).every(x => entre(x, -1e6, 1e6)) || !v.slice(2, 4).every(x => entre(x, -4e5, 4e5))) return null;
    if (!entre(v[TONTO], 0, 60) || !entre(v[VIVO], 0, 1) || !entre(v[CAIU], -2, n) || !entre(v[POR], -1, q - 1) || !entre(v[EM], -1e6, n)) return null;
    for (let i = 0; i < P; i++) s[k * P + i] = i < 4 ? v[i] / 1e4 : v[i];
  }
  return s;
}
/** Changes at every fall, end of a round and new round (for `marco` of compasso.js). */
export const marco = (s) => s[RODADA] * 4 + s[MODO] + (s[QUEDA] + 2) * 1000;
/** Command from the network or the finger: two whole numbers inside the circle of 100. */
export const NADA = [0, 0], SAIU = [0, 0, 1];
export function limpa(v) { if (!Array.isArray(v) || !Number.isFinite(v[0]) || !Number.isFinite(v[1])) return null; const l = Math.sqrt(v[0] * v[0] + v[1] * v[1]), k = l > 100 ? 100 / l : 1; return v[2] === 1 ? SAIU : [Math.round(v[0] * k), Math.round(v[1] * k)]; }
export function muda(a, b) { const x = a[0] - b[0], z = a[1] - b[1]; return Math.sqrt(x * x + z * z) / 34 + (a[2] === b[2] ? 0 : 1); }

const BASE = 0.1, PASSO = 0.25, HUMOR = 1.2; // skill = base + level * step, and how much it changes from round to round
/**
 * Computer player: [x, z] in hundredths, called about 8 times a second. h 0..1: reads ahead, winds up, dodges, keeps off the edge.
 * m = its memory between calls ({} at the start).
 */
export function pensa(s, q, k, n, nivel, m, rnd) {
  if (m.rodada !== s[RODADA] || m.h === undefined) { m.rodada = s[RODADA]; m.h = Math.min(1, Math.max(0, BASE + PASSO * nivel + (rnd() - 0.5) * HUMOR)); } const h = m.h; // good rounds and bad rounds, like people: nobody wins them all
  if (!s[k * P + VIVO] || s[MODO] === CAINDO) { m.ate = 0; return NADA; }
  const R = raioDe(s, q, n + 12), b = k * P, x = s[b], z = s[b + 1], vx = s[b + VX], vz = s[b + VZ], r = Math.hypot(x, z) || 1e-6, vai = (dx, dz, f = 100) => { const l = Math.hypot(dx, dz) || 1; return [dx / l * f, dz / l * f]; };
  if (rnd() < (1 - h) * 0.42 && m.ult) return m.ult; // slow to change its mind
  const treme = (v) => { const a = (rnd() - 0.5) * (0.24 + (1 - h) * 2.2), c = Math.cos(a), t = Math.sin(a), f = 0.88 + 0.12 * h; return (m.ult = [(v[0] * c - v[1] * t) * f, (v[0] * t + v[1] * c) * f]); };
  const fora = (vx * x + vz * z) / r, para = 0.12 + (1 - h) * 0.1, risco = r + Math.max(0, fora) * (0.16 + 0.12 * h) + para; // where I will be in a moment
  if (risco > R - 0.1 && (fora > 0.4 || r > R - 0.4)) return treme(vai(-x - vx * 0.25, -z - vz * 0.25));
  let alvo = -1, melhor = 1e9; for (let j = 0; j < q; j++) { if (j === k || !s[j * P + VIVO]) continue; const c = j * P, d = Math.hypot(s[c] - x, s[c + 1] - z) - Math.hypot(s[c], s[c + 1]) * 0.5 * h + rnd() * 0.8 + (j === m.alvo ? -0.6 : 0); if (d < melhor) { melhor = d; alvo = j; } } m.alvo = alvo;
  if (alvo < 0) return treme(r > 1 ? vai(-x, -z, 60) : NADA);
  const c = alvo * P, dx = s[c] - x, dz = s[c + 1] - z, d = Math.hypot(dx, dz) || 1e-6, ux = dx / d, uz = dz / d, meu = vx * ux + vz * uz, dele = -(s[c + VX] * ux + s[c + VZ] * uz);
  if (n < (m.ate || 0)) return treme(m.recua);
  if (h > 0.3 && dele > 4 && dele > meu + 2.5 && d < 3.2 && rnd() < h * 0.75) { const l = (x * -uz + z * ux) > 0 ? -1 : 1; m.recua = vai(-uz * l - x / R * 0.5, ux * l - z / R * 0.5); m.ate = n + 14; return treme(m.recua); } // it comes faster than me: step aside
  if (d < 2.1 && meu < 2.4 && rnd() < 0.35 + 0.6 * h) { // too close to hurt: back off, on the side of the centre, and take a run
    const px = -ux * 1.3 - x / R * 1.6, pz = -uz * 1.3 - z / R * 1.6; m.recua = vai(px, pz); m.ate = n + 16 + Math.floor(rnd() * 14); return treme(m.recua);
  }
  const falta = Math.min(0.55, d / 8.5) * h, tx = s[c] + s[c + VX] * falta, tz = s[c + 1] + s[c + VZ] * falta, tr = Math.hypot(tx, tz) || 1, dentro = Math.min(0.5, d * 0.16) * h * Math.min(1, tr / 1.5); // aim at its inner side: the push goes outwards
  return treme(vai(tx - tx / tr * dentro - x, tz - tz / tr * dentro - z));
}
