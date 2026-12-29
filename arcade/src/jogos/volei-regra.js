// volei-regra.js: beach volleyball. Island, slices, flights, aim, score and the ledger of facts. Pure: no screen, no clock, no network.
// Angles are measured from +z towards +x. Slice k is centred at k * 2pi / q. For every point there is one owner: the player of that slice.
const cl = (v, a, b) => Math.min(b, Math.max(a, v)), int = Number.isInteger;

export const CRESCE = 0.5;                                    // who is behind swells up: at most this much bigger body and reach
export const BOLA = 0.74, ALTO = 2.5, G = 11;               // radius of the ball; height of its middle when it is hit; gravity (light ball)
export const VEL = { 2: 4.3, 3: 3.55, 4: 3.1 }, FIRME = 11;                          // running speed; how fast it answers the thumb, per second
export const ALCANCE = { 2: 1.27, 3: 0.94, 4: 0.87 }, MERGULHO = { 2: 1.75, 3: 1.21, 4: 1 }; // reach standing; reach of a dive
export const TOMBO = 500;                                    // ms on the belly after a dive: the price of diving
export const PULO = 600, PRESO = 0.2;                        // ms in the air after a spike, and how much the legs help meanwhile: the price of attacking
export const PAUSA = 1100, SAQUE = { 2: 1650, 3: 1450, 4: 1350 }, PRIMEIRO = 700;     // ms from a fall to the next ball; flight of a serve; first ball of the match
export const JUIZ = 1700, ATRASO = 400, VENCE = 1200;                      // ms without news before the host decides; how late a flight may start for the one who receives it; after this the receiver may no longer answer
export const ALVO = { 2: 5, 3: 4, 4: 3 };                    // points that end the match
export const DURA = { 2: 110000, 3: 120000, 4: 120000 };       // longest match, ms (src/catalogo.js has the same numbers)
/** Half axes of the sand. A duel gets a longer island: it fills an upright screen. */
export const CAMPO = { 2: { rx: 4.6, rz: 6 }, 3: { rx: 5, rz: 5 }, 4: { rx: 5.4, rz: 5.4 } };
export const LOBE = 0, CORTE = 1, SALVA = 2, RASO = 3;       // kinds of hit: lob, spike, dive that pops the ball over my own sand (never twice in a row), dive that sends a slow ball away (four players)

export const rumo = (k, q) => k * 2 * Math.PI / q;
/** World <-> the frame of slice k, where its middle points to +z. */
export const local = (x, z, k, q) => { const a = rumo(k, q), c = Math.cos(a), s = Math.sin(a); return [x * c - z * s, x * s + z * c]; };
export const mundo = (x, z, k, q) => { const a = rumo(k, q), c = Math.cos(a), s = Math.sin(a); return [x * c + z * s, -x * s + z * c]; };
/** Which slice a point belongs to. */
export const fatia = (x, z, q) => { const a = Math.atan2(x, z) / (2 * Math.PI) * q; return ((Math.round(a) % q) + q) % q; };
export const dentro = (x, z, q, m = 0) => { const { rx, rz } = CAMPO[q]; return (x / (rx - m)) ** 2 + (z / (rz - m)) ** 2 <= 1; };
/** Nearest point of slice k at least `mb` from the edge and `md` from the nets. Returns [x, z]. */
export function prende(x, z, k, q, mb, md) {
  const { rx, rz } = CAMPO[q], f = Math.PI / q, sn = Math.sin(f), cs = Math.cos(f);
  for (let i = 0; i < 6; i++) {
    let [lx, lz] = local(x, z, k, q); const s = lx < 0 ? -1 : 1; let ax = Math.abs(lx); const d = lz * sn - ax * cs; if (d < md) { ax -= (md - d) * cs; lz += (md - d) * sn; if (ax < 0) { ax = 0; lz = Math.max(lz, md / sn); } }
    [x, z] = mundo(ax * s, lz, k, q); const e = Math.hypot(x / (rx - mb), z / (rz - mb)); if (e > 1) { x /= e; z /= e; } else if (d >= md) break;
  } return [x, z];
}
/** The best place to wait: a little behind the middle of the slice. */
export const base = (k, q) => mundo(0, q === 2 ? CAMPO[2].rz * 0.5 : CAMPO[q].rz * 0.6, k, q);

// ---------------------------------------------------------------- aim
const LIVRES = 7; // spots a lob chooses from
const EB = 0.75, ED = 0.8; // a ball never falls closer than this to the edge or to a net: there is no doubt whose it is
/** Where a spike in direction (dx, dz) falls. peso(k) = 0 for who is out of the game. The finger chooses the side; short or deep is whatever is further from the defender (onde(k)). Without an opponent in that direction it turns to the nearest one. */
export function mira(k, q, x, z, dx, dz, peso = () => 1, onde = null) {
  const a0 = Math.atan2(dx, dz); let melhor = null;
  for (let g = 0; g <= 36 && !melhor; g++) for (const s of g ? [1, -1] : [1]) {
    const a = a0 + s * g * Math.PI / 36, ux = Math.sin(a), uz = Math.cos(a), corridas = {}; // stretch of the line over each opponent's sand
    for (let r = 0.8; r < 14; r += 0.2) { const px = x + ux * r, pz = z + uz * r; if (!dentro(px, pz, q)) { if (r > 3) break; continue; } const f = fatia(px, pz, q); if (f === k || !peso(f)) continue; (corridas[f] ||= [r, r])[1] = r; }
    for (const f in corridas) { const [i, e] = corridas[f], l = e - i, n = l; if (l > 1.5 && (!melhor || n > melhor.n)) {
      let p = null, pd = -1; for (const c of onde ? [0.92, 0.65, 0.35, 0.1] : [0.8]) { const r = i + l * c, o = prende(x + ux * r, z + uz * r, Number(f), q, EB, ED), w = onde ? onde(Number(f)) : null, d = w ? Math.hypot(o[0] - w.x, o[1] - w.z) : 0; if (d > pd + 0.01) { pd = d; p = o; } }
      melhor = { n, k: Number(f), p }; } }
  } return melhor && { k: melhor.k, x: melhor.p[0], z: melhor.p[1] };
}
/** A calm ball for player f: near the middle of the slice, never on the edge. */
export function facil(f, q, R) { const [x, z] = base(f, q), a = R() * 6.283, r = Math.sqrt(R()) * (q === 2 ? 2.4 : 1.8); const [px, pz] = prende(x + Math.cos(a) * r, z + Math.sin(a) * r, f, q, EB, ED); return { k: f, x: px, z: pz }; }
/** Where a dive throws the ball: up and away over my own sand, FUGA from the body, on a side with room. */
export function escapa(k, q, x, z, R) { const [bx, bz] = base(k, q); let m = null, md = 1e9; for (let i = 0; i < 10; i++) { const a = Math.atan2(bx - x, bz - z) + (R() - 0.5) * 2.6, [px, pz] = prende(x + Math.sin(a) * FUGA[q], z + Math.cos(a) * FUGA[q], k, q, EB, ED), d = Math.abs(Math.hypot(px - x, pz - z) - FUGA[q]) + R() * 0.2; if (d < md) { md = d; m = { k, x: px, z: pz }; } } return m; }
/** A lob without aim: high, to a free spot of player f. The best of a few spots, seen from where the defender (w) stands. */
export function livre(f, q, R, w) { let m = null, md = -1; for (let i = 0; i < LIVRES; i++) { const a = rumo(f, q) + (R() - 0.5) * 2 * Math.PI / q, r = Math.sqrt(0.06 + 0.94 * R()), [x, z] = prende(Math.sin(a) * r * CAMPO[q].rx, Math.cos(a) * r * CAMPO[q].rz, f, q, EB, ED), d = w ? Math.hypot(x - w.x, z - w.z) : 0; if (d > md) { md = d; m = { k: f, x, z }; } } return m; }

// ---------------------------------------------------------------- speed of the ball
/** ms in the air. C = hits so far. centro 0..1: how centred the hitter was. Spikes in a row make the ball hotter: attacking somebody who is ready gives them a faster ball. */
export const calor = (C) => { let c = 0; for (const h of C) c = h[7] === CORTE ? c + 1 : 0; return Math.min(c, 5); };
const QUENTE = 0.92, PASSE = 0.85, ESPERA = 1.5; // spikes in a row; how much faster a plain hit is when the player was waiting under the ball; what each second of waiting is worth, in units of sand
const ALTA = 1350; // ms of the ball a dive sends away
const FUGA = { 2: 3.9, 3: 3.05 };
const SOBE = { 2: 1110, 3: 1030 }; // ms in the air of the ball a dive throws up
const RITMO = { 2: { levanta: 1280, corta: 880, freia: 0.88 }, 3: { levanta: 1200, corta: 785, freia: 0.895 }, 4: { levanta: 1270, corta: 950, freia: 0.84 } }; // ms of a lob and of a spike at the start of a rally; every hit shortens both, so no rally lasts for ever
export function tempo(q, tipo, C, dist, centro = 1) {
  const o = RITMO[q], ritmo = o.freia ** C.length;
  if (tipo === SALVA) return Math.round(Math.max(700, SOBE[q] * o.freia ** (C.length / 2)));
  if (tipo === RASO) return Math.round(Math.max(750, ALTA * o.freia ** (C.length / 2)));
  if (tipo === LOBE) return Math.round(cl((o.levanta - (o.levanta - o.corta) * PASSE * centro) * ritmo * (0.86 + dist * 0.022), 430, 1750));
  return Math.round(cl((o.corta - 90 * centro) * ritmo * QUENTE ** calor(C) * (0.82 + dist * 0.03), 320, 1200));
}
/** Height at u = 0..1 of a flight of T seconds that starts at y0 and is hit at ALTO. */
export const altura = (u, T, y0) => y0 + (ALTO - y0) * u + G * T * T / 2 * u * (1 - u);
export const queda = (T, y0) => (ALTO - y0) / T - G * T / 2; // vertical speed when it reaches ALTO

// ---------------------------------------------------------------- ledger: the facts of the match, the same on every phone
// Closed rally: [hits, t, who lost, who scored (-1 = everybody else), who gets the next ball, judged by the host 0/1].
// Hit: [who, t, x0, z0, x1, z1, T, kind], places in hundredths. The number of a hit is its place in the list.
// Each fact has one author: the owner of the sand where the ball falls. So two facts with the same number only exist when the host
// gave up waiting; then the host's word wins on every phone.
export function criarLivro(q, semente) {
  const R = [], C = []; let saques = [];
  /** The ball that opens rally r. Not a message: every phone works it out from the fall before. */
  function saque(r = R.length) {
    if (saques[r] && saques[r].de === R[r - 1]) return saques[r].v; const S = semente('s' + r); let k, t; if (!r) { k = Math.floor(S() * q); t = PRIMEIRO; } else { k = R[r - 1][4]; t = R[r - 1][1] + PAUSA; }
    const p = facil(k, q, S), v = { n: -1, r, de: -1, t0: t, T: r ? SAQUE[q] : 1750, x0: 0, z0: 0, y0: 1.75, x1: Math.round(p.x * 100) / 100, z1: Math.round(p.z * 100) / 100, k, tipo: LOBE }; saques[r] = { de: R[r - 1], v }; return v;
  }
  const voos = new WeakMap(), vooDe = (h, n) => { let v = voos.get(h); if (!v) { v = { n, r: R.length, de: h[0], t0: h[1], x0: h[2] / 100, z0: h[3] / 100, y0: h[7] >= SALVA ? 1.1 : ALTO, x1: h[4] / 100, z1: h[5] / 100, T: h[6], tipo: h[7] }; v.k = fatia(v.x1, v.z1, q); voos.set(h, v); } return v; };
  /** The flight in the air now. k = whose sand it falls on. */
  const voo = () => (C.length ? vooDe(C.at(-1), C.length - 1) : saque());
  const seguidos = (k) => { let n = 0; for (let i = C.length - 1; i >= 0 && C[i][0] === k; i--) n++; return n; };
  const jog = (k) => int(k) && k >= 0 && k < q;
  function valeToque(h, agora) {
    if (!Array.isArray(h) || h.length !== 8 || !h.every(int)) return false; const [k, t, x0, z0, x1, z1, T, tipo] = h, v = voo();
    return jog(k) && k === v.k && t > v.t0 && t <= agora + 1500 && t < v.t0 + v.T + 4000 && C.length < 120 && tipo >= 0 && tipo <= 3 && T >= 300 && T <= 2500 && dentro(x0 / 100, z0 / 100, q, -0.5) && dentro(x1 / 100, z1 / 100, q, 0.4)
      && (fatia(x1 / 100, z1 / 100, q) === k) === (tipo === SALVA) && !(tipo === SALVA && seguidos(k));
  }
  const valeFim = (e, i, agora) => Array.isArray(e) && e.length === 6 && e.every(int) && e[0] >= 0 && e[0] <= 120 && e[1] <= agora + 1500 && e[1] > (i ? R[i - 1][1] + PAUSA : 0) && jog(e[2]) && e[3] >= -1 && e[3] < q && e[3] !== e[2] && jog(e[4]) && (e[5] === 0 || e[5] === 1);
  const igual = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const melhorFim = (a, b) => (a[5] !== b[5] ? a[5] > b[5] : a[0] !== b[0] ? (a[5] ? a[0] < b[0] : a[0] > b[0]) : a[1] !== b[1] ? a[1] < b[1] : a[2] !== b[2] ? a[2] < b[2] : a[3] !== b[3] ? a[3] < b[3] : a[4] < b[4]);
  const ultimoOutro = (k) => { for (let i = C.length - 1; i >= 0; i--) if (C[i][0] !== k) return C[i][0]; return -1; };
  const L = {
    q, R, C, voo, saque, seguidos,
    toca(h, agora) { if (!valeToque(h, agora)) return false; C.push(h); return true; },
    /** The ball in the air fell. quem = who gets the next one (nobody = who lost it). pode(k) = still playing: the next ball never goes to somebody who left. */
    cai(t, juiz = 0, pode = () => true, quem = -1) { const { k } = voo(); let p = quem >= 0 ? quem : k; for (let i = 0; i < q && !pode(p); i++) p = (p + 1) % q; const e = [C.length, Math.round(t), k, ultimoOutro(k), p, juiz]; if (!valeFim(e, R.length, t)) return false; R.push(e); C.length = 0; return true; },
    /** Joins what another phone knows: closed rallies from number b on, and the hits of the open one. Returns true when something changed. */
    junta(b, r, c, agora) {
      if (!int(b) || b < 0 || b > R.length || !Array.isArray(r) || r.length > 90) return false; let mudou = false; const longe = b + r.length - R.length; if (longe <= -2) return false; // two rallies behind: old news, whoever says it
      for (let i = 0; i < r.length; i++) { const e = r[i], n = b + i; if (!valeFim(e, n, agora)) return mudou; if (n < R.length) { if (igual(e, R[n])) continue; if (longe < 2 && !melhorFim(e, R[n])) return mudou; R.length = n; } R.push(e.slice()); C.length = 0; mudou = true; }
      if (b + r.length !== R.length || !Array.isArray(c) || c.length > 120) return mudou;
      for (let j = 0; j < c.length; j++) { const h = c[j]; if (j < C.length) { if (Array.isArray(h) && igual(h, C[j])) continue; if (!Array.isArray(h) || !int(h[1]) || h[1] >= C[j][1]) return mudou; const velho = C.splice(j); if (!valeToque(h, agora)) { C.push(...velho); return mudou; } C.push(h.slice()); mudou = true; } else { if (!valeToque(h, agora)) return mudou; C.push(h.slice()); mudou = true; } }
      return mudou;
    },
    /** Last `n` closed rallies and the open one, for the wire. */
    pacote(n = 99) { const b = Math.max(0, R.length - n); return { b, r: R.slice(b), c: C.slice() }; },
    pontos() { const p = Array(q).fill(0); for (const e of R) for (let k = 0; k < q; k++) if (e[3] === k || (e[3] < 0 && k !== e[2])) p[k]++; return p; },
    /** 1 for the leader, bigger for who is behind: the comeback everybody can see. */
    porte(k) { const p = L.pontos(); return 1 + CRESCE * cl((Math.max(...p) - p[k]) / ALVO[q], 0, 1); },
    /** When the match was decided, or 0. */
    fim() { const p = Array(q).fill(0); for (const e of R) { for (let k = 0; k < q; k++) if (e[3] === k || (e[3] < 0 && k !== e[2])) p[k]++; if (Math.max(...p) >= ALVO[q]) return e[1]; } return 0; },
    /** Where a hit without aim goes: a free spot, rather to somebody who is far from it or has waited long. onde(k) = where they stand, espera(k) = seconds since their last ball. */
    passe(k, pode, onde, S, espera) { let m = null, mv = -1; for (let i = 0; i < q; i++) { if (i === k || !pode(i)) continue; const w = onde(i), p = livre(i, q, S, w), v = Math.hypot(p.x - w.x, p.z - w.z) + ESPERA * espera(i) + S() * 0.5; if (v > mv) { mv = v; m = p; } } return m; },
  };
  return L;
}
