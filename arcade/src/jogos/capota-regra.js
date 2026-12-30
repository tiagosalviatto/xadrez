// capota-regra.js: track, car physics, score and computer player of Capotagem. Pure: no screen, no clock, no network.
// Only + - * / and Math.sqrt touch the motion, and the state is rounded after every step, so every phone gets the same numbers.
export const DT = 1 / 60, SUB = 2;
export const ALVO = { 2: 8, 3: 10, 4: 12 };         // points that end the match
export const ANDA = 0, INCHA = 1, FORA = 2;       // a car: driving, its driver swelling like a balloon, gone for a moment
export const JOGO = 0, FIM = 1;                   // the match
// swelling before the bang (long enough for the host's word to arrive), away, coming back untouchable, how long a hit counts as the cause of a crash
export const TICKS = { incha: 32, fora: 66, protege: 60, culpa: 110, tonto: 34 };
const G = 19, MOLA = 105, AMORT = 8.5, CURSO = 0.3; // gravity; spring and damper of a wheel, how far it gives
const FORCA = 25, VOLTA = 1.9, VMAX = 10.5, ROLA = 1.5; // engine, bonus when turning back, top speed, rolling drag with no thumb
const GIRO = 6.4, PEGA = 7.5, PLANA = 7, NIVEL = 26;    // spin in the air: speed, how fast it obeys, sideways push, return to level with no thumb
const PULO = 9.8, PISA = 2, INERCIA = 1.05;
/** Circles of a car in its own axes: x, y, radius. Wheels, hoods, belly; the head is apart. Wheel, hood and head touch one line: whoever lies on its side lies on its head. */
export const RODA = 0.56, EIXO = 0.92, CUBO = -0.42, CABECA = [0, 1.22, 0.55];
export const PARTES = [[-EIXO, CUBO, RODA], [EIXO, CUBO, RODA], [-0.92, 0.02, 0.4], [0.92, 0.02, 0.4], [0, 0.02, 0.5]];

// ---------------------------------------------------------------- track: arcs and lines that share their tangents, so a wheel never feels a corner
const r6 = (v) => Math.round(v * 1e6) / 1e6;
/** Right half, from the middle outwards: [radius, degrees] turns up (+) or down (-); the left half mirrors it. */
export const FORMA = {
  2: [[-2.7, 46], [2.7, 46], [3.3, 76]],
  3: [[-3, 46], [3, 46], [3.3, 76]],
  4: [[2.1, 42], [-2.1, 84], [2.1, 42], [2.7, 76]],
};
function traca(q) {
  let x = 0, y = 0, a = 0; const E = [];
  for (const [R, graus] of FORMA[q]) { // R > 0: valley, the centre is above; R < 0: hill, the centre is below
    const d = graus * Math.PI / 180 * Math.sign(R), cx = x - Math.sin(a) * R, cy = y + Math.cos(a) * R, b = a + d;
    const nx = cx + Math.sin(b) * R, ny = cy - Math.cos(b) * R, ar = Math.abs(R), s = R > 0 ? 1 : -1;
    E.push({ cx: r6(cx), cy: r6(cy), r: ar, s, ax: r6(Math.sin(a) * s), ay: r6(-Math.cos(a) * s), bx: r6(Math.sin(b) * s), by: r6(-Math.cos(b) * s), x0: r6(x - 2.6), x1: r6(nx + 2.6) }); x = nx; y = ny; a = b;
  }
  const muro = { px: r6(x), py: r6(y), tx: r6(Math.cos(a)), ty: r6(Math.sin(a)) }; let baixo = 0;
  for (const e of E) if (e.s > 0) baixo = Math.min(baixo, e.cy - e.r);
  return { E, muro, baixo: r6(baixo), larg: r6(x) };
}
export const PISTA = { 2: traca(2), 3: traca(3), 4: traca(4) };
const T = { d: 0, nx: 0, ny: 1 }; // answer of `chao`: height over the skin (negative = inside), normal
/** Distance from a point to the track. The middle of the first arc is on the axis, so one half is enough. */
export function chao(q, x, y, o = T) {
  const p = PISTA[q], m = x < 0 ? -1 : 1, X = x * m; let melhor = 1e9; o.d = 1e9; o.nx = 0; o.ny = 1;
  for (const e of p.E) {
    if (X < e.x0 || X > e.x1) continue; const dx = X - e.cx, dy = y - e.cy, l = Math.sqrt(dx * dx + dy * dy) || 1e-6; // far from this piece: skipped
    // inside the sector: to the right of its first ray and to the left of the last (each arc turns less than 90 degrees)
    const a = (e.ax * dy - e.ay * dx) * e.s, b = (dx * e.by - dy * e.bx) * e.s; if (a < 0 && e !== p.E[0]) continue; if (b < 0 || e.ax * dx + e.ay * dy < 0) continue;
    const d = e.s > 0 ? e.r - l : l - e.r, k = d < 0 ? -d : d; if (k < melhor) { melhor = k; o.d = d; o.nx = -dx / l * e.s; o.ny = -dy / l * e.s; }
  }
  const w = p.muro, dx = X - w.px, dy = y - w.py, along = dx * w.tx + dy * w.ty; if (along >= 0) { const d = dy * w.tx - dx * w.ty, k = d < 0 ? -d : d; if (k < melhor) { o.d = d; o.nx = -w.ty; o.ny = w.tx; } }
  o.nx *= m; return o;
}

// ---------------------------------------------------------------- state: one flat Float64Array
// Per car: place, direction (cosine, sine), speed, spin; mode, since when; who hit it last and when; jumps seen; jump still wanted; last step on the ground; untouchable until; who gets the point; steps without control; jumps done; the thumb it left the ground with (2 = moved since); step it landed
export const P = 20, X = 0, Y = 1, C = 2, S = 3, VX = 4, VY = 5, W = 6, MODO = 7, DESDE = 8, POR = 9, EM = 10, PULOS = 11, QUER = 12, SOLO = 13, ATE = 14, AUTOR = 15, TONTO = 16, VEZES = 17, GAS = 18, POUSO = 19;
export const L = 4 * P, PARTIDA = L, FIMEM = L + 1, ESTOUROS = L + 2, PTS = L + 3, FATOS = PTS + 4, F = 7, TAM = FATOS + 6 * F + 8; // then points; last hit of each pair and squash of each wheel, only for the eye
const MOLAS = FATOS + 6 * F, PAR = [[-1, 0, 1, 2], [0, -1, 3, 4], [1, 3, -1, 5], [2, 4, 5, -1]];
export const mola = (s, k, i) => s[MOLAS + k * 2 + i];
/** Starting places: evenly spread, with 3 whoever starts on the hill wins 40%: the outer two start higher up, and the bubble of the middle one (harmless while it lasts) takes longer to pop. */
export const VAGAS = { 2: [-3.6, 3.6], 3: [-5.7, 0, 5.7], 4: [-6.0, -1.7, 1.7, 6.0] };
export function altura(q, x) { let y = 9; for (let i = 0; i < 40; i++) { const d = chao(q, x, y).d; if (d < 1e-4) break; y -= d; } return y; }
const COMECO = 100; // everybody starts inside the bubble: nothing decisive while "Já!" is on the screen, and no seat is worth more
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const LARGADA = {}, nasceY = {}; // place and lean of each car at the start, wheels on the skin; height of the skin for those who come back
for (const q of [2, 3, 4]) { nasceY[q] = VAGAS[q].map(x => r4(altura(q, x) + 1.05)); LARGADA[q] = VAGAS[q].map(x => { const y = altura(q, x), n = chao(q, x, y + 0.5, { d: 0, nx: 0, ny: 1 }); return [r4(x + n.nx * 0.9), r4(y + n.ny * 0.9), Math.round(n.ny * 1e5) / 1e5, Math.round(-n.nx * 1e5) / 1e5]; }); }

export function inicio(q) {
  const s = new Float64Array(TAM); for (let i = 0; i < 6; i++) s[FATOS + i * F] = -1e6;
  for (let k = 0; k < 4; k++) { const b = k * P; s[b + C] = 1; s[b + POR] = s[b + AUTOR] = -1; s[b + EM] = s[b + SOLO] = s[b + ATE] = s[b + POUSO] = -1e6; if (k < q) { const g = LARGADA[q][k]; s[b] = g[0]; s[b + 1] = g[1]; s[b + C] = g[2]; s[b + S] = g[3]; s[b + ATE] = COMECO + (q === 3 && k === 1 ? 100 : 0); } }
  return s;
}
/** The place farthest from everybody else, high above the track. */
function volta(s, q, k, n) {
  let bom = 0, m = -1; const V = VAGAS[q]; for (let i = 0; i < V.length; i++) { let d = 99; for (let j = 0; j < q; j++) if (j !== k && s[j * P + MODO] !== FORA) { const e = s[j * P] - V[i], a = e < 0 ? -e : e; if (a < d) d = a; } if (d > m + 0.01) { m = d; bom = i; } }
  const b = k * P; s[b] = V[bom]; s[b + 1] = nasceY[q][bom] + 5; s[b + C] = 1; s[b + S] = s[b + VX] = s[b + W] = 0; s[b + VY] = -3; s[b + MODO] = ANDA; s[b + DESDE] = n; s[b + POR] = s[b + AUTOR] = -1; s[b + EM] = -1e6; s[b + QUER] = s[b + TONTO] = 0; s[b + ATE] = n + TICKS.protege;
}

export const GUARDA = 12;   // steps a jump asked too early is kept (0.2 s): later than that the thumb has changed its mind
export const DESCANSA = 45; // steps the springs need after a landing before the next jump
/** For the celebration: back on the track at once. */
export const traz = (s, q, k, n) => { volta(s, q, k, n); s[k * P + 1] -= 3; s[k * P + ATE] = n - 1; };
const H = DT / SUB, O = { d: 0, nx: 0, ny: 1 };
/** One step. cmds[k] = [direction -1 0 1, jumps so far (0 to 63)]; a third number = 1: this player left. */
export function passo(s, q, cmds, n) {
  const fim = s[PARTIDA] === FIM;
  for (let k = 0; k < q; k++) {
    const b = k * P, m = s[b + MODO], c = cmds[k];
    if (c[1] !== s[b + PULOS]) { s[b + PULOS] = c[1]; if (m === ANDA && !fim) s[b + QUER] = GUARDA; }
    if (m === INCHA && n - s[b + DESDE] >= TICKS.incha) estoura(s, q, k, n, cmds); else if (m === FORA && n - s[b + DESDE] >= TICKS.fora && !fim) volta(s, q, k, n); // everybody, always: a phone the room lost sight of for a second must not vanish. Its car just stands still
    if (s[b + TONTO] > 0) s[b + TONTO]--;
  }
  for (let u = 0; u < SUB; u++) {
    for (let k = 0; k < q; k++) if (s[k * P + MODO] === ANDA) carro(s, q, k, cmds[k][2] ? 0 : cmds[k][0], n, fim); else if (s[k * P + MODO] === INCHA) balao(s, k);
    for (let i = 0; i < q; i++) for (let j = i + 1; j < q; j++) if (s[i * P + MODO] === ANDA && s[j * P + MODO] === ANDA) bate(s, i, j, n, fim);
  }
  for (let k = 0; k < q; k++) { // rounded here: the state on the network is exactly the state in memory
    const b = k * P; let c = s[b + C], t = s[b + S]; const l = Math.sqrt(c * c + t * t) || 1; s[b + C] = Math.round(c / l * 1e5) / 1e5; s[b + S] = Math.round(t / l * 1e5) / 1e5;
    s[b] = Math.round(s[b] * 1e4) / 1e4; s[b + 1] = Math.round(s[b + 1] * 1e4) / 1e4; for (let i = VX; i <= W; i++) s[b + i] = Math.round(s[b + i] * 1e4) / 1e4;
    if (s[b + QUER] > 0) s[b + QUER]--;
  }
}

function empurrao(s, b, rx, ry, ix, iy) { s[b + VX] += ix; s[b + VY] += iy; s[b + W] += (rx * iy - ry * ix) / INERCIA; }
function vira(s, b, a) { const c = s[b + C], t = s[b + S], k = 1 / Math.sqrt(1 + a * a); s[b + C] = (c - t * a) * k; s[b + S] = (t + c * a) * k; }

function carro(s, q, k, dir, n, fim) {
  const b = k * P, protegido = s[b + ATE] > n; let chaoN = 0; s[b + VY] -= (s[b + 1] > 6.5 && s[b + VY] > 0 ? G * 2.6 : G) * H; // nobody leaves by the top of the screen
  const c = s[b + C], t = s[b + S], perto = chao(q, s[b], s[b + 1], O).d < 2.1;
  if (!perto) s[MOLAS + k * 2] = s[MOLAS + k * 2 + 1] = 0; else for (let i = 0; i < 5; i++) {
    const p = PARTES[i], rx = p[0] * c - p[1] * t, ry = p[0] * t + p[1] * c, o = chao(q, s[b] + rx, s[b + 1] + ry, O), pen = p[2] - o.d; if (i < 2) s[MOLAS + k * 2 + i] = pen > 0 ? pen : 0; if (pen <= 0) continue;
    const nx = o.nx, ny = o.ny, px = rx - nx * o.d, py = ry - ny * o.d, vx = s[b + VX] - s[b + W] * py, vy = s[b + VY] + s[b + W] * px, vn = vx * nx + vy * ny;
    if (i < 2) { // wheel: a spring, and the engine along the skin
      chaoN++; let f = (MOLA * pen - AMORT * vn) * H; if (f < 0) f = 0; if (pen > CURSO) { const cn = px * ny - py * nx, me = 1 / (1 + cn * cn / INERCIA); if (vn < 0 && -vn * me > f) f = -vn * me; s[b] += nx * (pen - CURSO) * 0.6; s[b + 1] += ny * (pen - CURSO) * 0.6; }
      empurrao(s, b, px, py, nx * f, ny * f);
      const tx = ny, ty = -nx, vt = s[b + VX] * tx + s[b + VY] * ty; let a = dir ? (vt * dir < 0 ? dir * FORCA * VOLTA : vt * dir < VMAX ? dir * FORCA : 0) : -vt * ROLA; if (a * ty > 0) { const g = (ny - 0.5) * 3; a *= g > 1 ? 1 : g > 0 ? g : 0; } a *= H * 0.5; // walls are climbed with speed, not with the engine
     
      s[b + VX] += tx * a; s[b + VY] += ty * a; s[b + W] += (rx * ty - ry * tx) * a * 0.12 / INERCIA; s[b + W] *= 1 - 1.6 * H;
    } else { // body: hard and slippery
      const cn = px * ny - py * nx, me = 1 / (1 + cn * cn / INERCIA); if (vn < 0) { const j = -vn * me * 1.15; empurrao(s, b, px, py, nx * j, ny * j); } s[b] += nx * pen * 0.5; s[b + 1] += ny * pen * 0.5;
    }
  }
  if (chaoN) { if (n - s[b + SOLO] > 8) s[b + POUSO] = n; s[b + SOLO] = n; }
  // jump: straight up; from a wall, away from it. The springs need a moment after a landing (they show it): who only hops is an easy target
  if (s[b + QUER] > 0 && n - s[b + SOLO] <= 6 && n - s[b + POUSO] >= DESCANSA && !fim) { s[b + QUER] = 0; s[b + SOLO] = -1e6; const g0 = chao(q, s[b], s[b + 1], O), ux = g0.nx * (1 - g0.ny) * 0.5, uy = 0.35 + 0.65 * g0.ny, d = s[b + VX] * ux + s[b + VY] * uy; const g = PULO - (d < 0 ? d * 0.8 : d * 0.25); s[b + VX] += ux * g; s[b + VY] += uy * g; s[b + W] *= 0.4; s[b + VEZES] = (s[b + VEZES] + 1) % 64; }
  if (!chaoN) { // in the air a new press leans the car to that side; left alone, or still on the gas since the ground, it lines up with the track below
    const tonto = s[b + TONTO] > 0 ? 0.25 : 1, w = s[b + W];
    if (dir !== s[b + GAS]) s[b + GAS] = 2; if (dir) s[b + VX] += dir * PLANA * tonto * H;
    if (dir && s[b + GAS] === 2) s[b + W] += (-dir * GIRO - w) * PEGA * tonto * H;
    else { const g = chao(q, s[b], s[b + 1], O), sen = t * g.ny + c * g.nx, cos = c * g.ny - t * g.nx, k1 = cos < 0 ? (sen < 0 ? -1 : 1) : sen; s[b + W] += (-k1 * NIVEL - w * 8) * tonto * H; }
  } else s[b + GAS] = dir;
  const wm = 11; if (s[b + W] > wm) s[b + W] = wm; if (s[b + W] < -wm) s[b + W] = -wm;
  const v = Math.sqrt(s[b + VX] * s[b + VX] + s[b + VY] * s[b + VY]); if (v > 17) { s[b + VX] *= 17 / v; s[b + VY] *= 17 / v; }
  s[b] += s[b + VX] * H; s[b + 1] += s[b + VY] * H; vira(s, b, s[b + W] * H);
  // the head
  const hx = s[b] + CABECA[0] * s[b + C] - CABECA[1] * s[b + S], hy = s[b + 1] + CABECA[1] * s[b + C]; if (!perto) return; const o = chao(q, hx, hy, O), pen = CABECA[2] - o.d; if (pen <= 0) return;
  if (protegido || fim) { s[b] += o.nx * pen; s[b + 1] += o.ny * pen; const vn = s[b + VX] * o.nx + s[b + VY] * o.ny; if (vn < 3) { s[b + VX] += o.nx * (3 - vn); s[b + VY] += o.ny * (3 - vn); } s[b + W] = s[b + S] > 0 ? -6 : 6; return; }
  morre(s, k, n - s[b + EM] <= TICKS.culpa ? s[b + POR] : -1, n);
}
function morre(s, k, autor, n) { const b = k * P; if (s[b + MODO] !== ANDA) return; s[b + MODO] = INCHA; s[b + DESDE] = n; s[b + AUTOR] = autor; s[b + QUER] = 0; }
/** Swelling: it floats up, turning its head to the sky. */
function balao(s, k) { const b = k * P; s[b + VX] *= 1 - 3 * H; s[b + VY] += (2.6 - s[b + VY]) * 5 * H; s[b + W] += (-s[b + S] * 30 * (s[b + C] > -0.2 ? 1 : 2) - s[b + W] * 7) * H; s[b] += s[b + VX] * H; s[b + 1] += s[b + VY] * H; vira(s, b, s[b + W] * H); }
function estoura(s, q, k, n, cmds) {
  const b = k * P, a = s[b + AUTOR]; s[b + MODO] = FORA; s[b + DESDE] = n; s[ESTOUROS]++; if (a < 0 || (s[PARTIDA] === FIM && s[FIMEM] !== n) || cmds[a][2]) return; // alone: nobody gains. Whoever left scores nothing. Two at the very same step both count
  s[PTS + a]++; if (s[PTS + a] >= ALVO[q]) { s[PARTIDA] = FIM; s[FIMEM] = n; }
}

function bate(s, i, j, n, fim) {
  const a = i * P, b = j * P, ex = s[b] - s[a], ey = s[b + 1] - s[a + 1]; if (ex * ex + ey * ey > 14) return; const livre = s[a + ATE] <= n && s[b + ATE] <= n && !fim;
  const ac = s[a + C], as = s[a + S], bc = s[b + C], bs = s[b + S];
  // heads first: a head that touches any part of the other car
  const ax = s[a] - CABECA[1] * as, ay = s[a + 1] + CABECA[1] * ac, bx = s[b] - CABECA[1] * bs, by = s[b + 1] + CABECA[1] * bc; const avx = s[a + VX], avy = s[a + VY], bvx = s[b + VX], bvy = s[b + VY]; let ma = false, mb = false, fundo = 0, nx = 0, ny = 0, cx = 0, cy = 0;
  { const dx = bx - ax, dy = by - ay, D = CABECA[2] * 2; if (dx * dx + dy * dy < D * D) { if (pisa(ax - bx, ay - by, D, bc, avx, avy)) mb = true; if (pisa(dx, dy, D, ac, bvx, bvy)) ma = true; } } // head against head: the lower one
  for (let u = 0; u < 5; u++) {
    const p = PARTES[u], px = s[a] + p[0] * ac - p[1] * as, py = s[a + 1] + p[0] * as + p[1] * ac, qx = s[b] + p[0] * bc - p[1] * bs, qy = s[b + 1] + p[0] * bs + p[1] * bc, D = p[2] + CABECA[2];
    if (pisa(px - bx, py - by, D, bc, avx, avy)) mb = true; if (pisa(qx - ax, qy - ay, D, ac, bvx, bvy)) ma = true;
    for (let v = 0; v < 5; v++) {
      const r = PARTES[v], tx = s[b] + r[0] * bc - r[1] * bs - px, ty = s[b + 1] + r[0] * bs + r[1] * bc - py, R = p[2] + r[2], d2 = tx * tx + ty * ty; if (d2 >= R * R) continue;
      const d = Math.sqrt(d2) || 1e-6, pen = R - d; if (pen > fundo) { fundo = pen; nx = tx / d; ny = ty / d; cx = px + nx * (p[2] - pen / 2); cy = py + ny * (p[2] - pen / 2); }
    }
  }
  if (livre && (ma || mb)) {
    if (ma && mb) { if (s[a + 1] > s[b + 1] + 0.05) ma = false; else if (s[b + 1] > s[a + 1] + 0.05) mb = false; } // both at once: whoever is on top wins
    if (ma) { morre(s, i, j, n); if (s[b + VY] < 7.5) s[b + VY] = 7.5; s[b + W] *= 0.4; } if (mb) { morre(s, j, i, n); if (s[a + VY] < 7.5) s[a + VY] = 7.5; s[a + W] *= 0.4; } fato(s, i, j, n, 9, (ax + bx) / 2, (ay + by) / 2, mb ? 1 : 0); return;
  }
  if (ma || mb) { const l = Math.sqrt(ex * ex + ey * ey) || 1; nx = l > 1e-3 ? ex / l : 1; ny = ey / l; cx = (s[a] + s[b]) / 2; cy = (s[a + 1] + s[b + 1]) / 2; if (fundo < 0.1) fundo = 0.1; } // one of them is untouchable: they only push
  if (!fundo) return;
  s[a] -= nx * fundo * 0.4; s[a + 1] -= ny * fundo * 0.4; s[b] += nx * fundo * 0.4; s[b + 1] += ny * fundo * 0.4;
  const rax = cx - s[a], ray = cy - s[a + 1], rbx = cx - s[b], rby = cy - s[b + 1], va = (s[a + VX] - s[a + W] * ray) * nx + (s[a + VY] + s[a + W] * rax) * ny, vb = (s[b + VX] - s[b + W] * rby) * nx + (s[b + VY] + s[b + W] * rbx) * ny, c = va - vb; if (c <= 0) return;
  const ca = (rax * ny - ray * nx) * 0.5, cb = (rbx * ny - rby * nx) * 0.5, J = (c * 1.25 + (s[a + GAS] || s[b + GAS] ? 2.6 : 0)) / (2 + (ca * ca + cb * cb) / INERCIA); // half the lever: a touch does not tumble by luck. While somebody is on the gas there is always some bounce: nobody stays locked nose to nose
  s[a + VX] -= nx * J; s[a + VY] -= ny * J; s[a + W] -= ca * J / INERCIA; s[b + VX] += nx * J; s[b + VY] += ny * J; s[b + W] += cb * J / INERCIA;
  if (!livre && !fim) { afasta(s, a, -nx, -ny, s[b + ATE] > n); afasta(s, b, nx, ny, s[a + ATE] > n); }
  const f = FATOS + PAR[i][j] * F; if (c < 3.2 || n - s[f] < 14) { if (c > 1.2) marca(s, i, j, va, -vb, n); return; }
  // ram: whoever brings the speed tips the other over, away from the hit
  const pa = va > 0 ? va * va : 0, pb = vb < 0 ? vb * vb : 0, w = pa / (pa + pb + 1e-9); marca(s, i, j, va, -vb, n); fato(s, i, j, n, c, cx, cy, w); if (!livre) return; tomba(s, b, nx, c, w); tomba(s, a, -nx, c, 1 - w);
}
/** A part of a car at (x, y) from the head of another: it bursts when it comes from above, or when that head is already upside down. From the side it only pushes, and whoever stands still bursts nobody. */
const pisa = (x, y, D, reto, vx, vy) => { const d2 = x * x + y * y; if (d2 >= D * D) return false; const v = -(x * vx + y * vy); return reto < 0.25 || (y > 0 && y * y > d2 * 0.25 && v > 0 && v * v > PISA * PISA * d2); };
/** Who has just come back is a rubber ball: whoever touches it is thrown off. */
function afasta(s, b, x, y, sim) { if (!sim) return; const v = s[b + VX] * x + s[b + VY] * y; if (v < 6.5) { s[b + VX] += x * (6.5 - v); s[b + VY] += y * (6.5 - v) + 1.5; } }
function marca(s, i, j, va, vb, n) { if (va >= vb) { s[j * P + POR] = i; s[j * P + EM] = n; } if (vb >= va) { s[i * P + POR] = j; s[i * P + EM] = n; } } // the faster one is the cause
function tomba(s, b, lado, c, w) {
  const f = (c - 3.2) * (w > 0.5 ? (w - 0.5) * 2 : 0); if (f <= 0.2) return; const u = f > 6 ? 6 : f; s[b + VY] += 1.4 + u * 0.75; s[b + VX] += lado * u * 0.35; s[b + W] += -lado * (0.8 + u * 1.15); const t = Math.round(8 + u * 5); if (t > s[b + TONTO]) s[b + TONTO] = t;
}
function fato(s, i, j, n, c, x, y, w) { const f = FATOS + PAR[i][j] * F; s[f] = n; s[f + 1] = i; s[f + 2] = j; s[f + 3] = c; s[f + 4] = x; s[f + 5] = y; s[f + 6] = w; }

// ---------------------------------------------------------------- network form: whole numbers. The hits and the springs stay out: they only matter to the eye
const INT = [1e4, 1e4, 1e5, 1e5, 1e4, 1e4, 1e4];
export function fecha(s, q) { const O = [s[PARTIDA], s[FIMEM], s[ESTOUROS]]; for (let k = 0; k < q; k++) O.push(s[PTS + k]); for (let k = 0; k < q; k++) for (let i = 0; i < P; i++) O.push(i < 7 ? Math.round(s[k * P + i] * INT[i]) : s[k * P + i]); return O; }
/** n = step it belongs to. Every number has its range: a broken or false state is refused whole. */
export function abre(v, q, base, n = 1e6) {
  if (!Array.isArray(v) || v.length !== 3 + q + q * P || !v.every(Number.isInteger)) return null; const e = (x, a, b) => x >= a && x <= b;
  if (!e(v[0], 0, 1) || !e(v[1], 0, n) || !e(v[2], 0, 9999)) return null; const s = Float64Array.from(base); s[PARTIDA] = v[0]; s[FIMEM] = v[1]; s[ESTOUROS] = v[2];
  for (let k = 0; k < q; k++) { if (!e(v[3 + k], 0, ALVO[q])) return null; s[PTS + k] = v[3 + k]; }
  const LIM = [[-2e5, 2e5], [-2e5, 4e5], [-1e5, 1e5], [-1e5, 1e5], [-4e5, 4e5], [-4e5, 4e5], [-4e5, 4e5], [0, 2], [0, n], [-1, q - 1], [-1e6, n], [0, 63], [0, 34], [-1e6, n], [-1e6, n + 120], [-1, q - 1], [0, 60], [0, 63], [-1, 2], [-1e6, n]];
  for (let k = 0; k < q; k++) for (let i = 0; i < P; i++) { const x = v[3 + q + k * P + i]; if (!e(x, ...LIM[i])) return null; s[k * P + i] = i < 7 ? x / INT[i] : x; }
  return s;
}
/** Changes when somebody is caught and when somebody bursts (for `marco` of compasso.js). */
export function marco(s) { let m = s[ESTOUROS] * 100 + s[PARTIDA] * 50; for (let k = 0; k < 4; k++) if (s[k * P + MODO] === INCHA) m += 1 << k; return m; }
export const NADA = [0, 0], SAIU = [0, 0, 1];
export function limpa(v) { if (!Array.isArray(v) || !Number.isFinite(v[0]) || !Number.isInteger(v[1]) || v[1] < 0 || v[1] > 63) return null; const d = Math.sign(v[0]); return v[2] === 1 ? [0, v[1], 1] : [d, v[1]]; }
export const muda = (a, b) => (a[0] !== b[0] || a[1] !== b[1] || !a[2] !== !b[2] ? 1 : 0);

const SONHO = new Float64Array(TAM), PASSOS = 54;
/** How good the state looks for k: heads burst, then place: above somebody, near somebody, wheels down. */
function valor(s, q, k, antes) {
  const b = k * P; let v = 0;
  for (let j = 0; j < q; j++) { const c = j * P; if (s[c + MODO] !== ANDA && antes[c + MODO] === ANDA) v += j === k ? -10 : s[c + AUTOR] === k ? 9 : 0; }
  if (s[b + MODO] !== ANDA) return v; let perto = 99, alto = 0;
  for (let j = 0; j < q; j++) { const c = j * P; if (j === k || s[c + MODO] !== ANDA) continue; const d = Math.abs(s[c] - s[b]); if (d < perto) perto = d; const e = (s[b + 1] - s[c + 1]) * (d < 2.2 ? 1 : 0.15); alto += e > 2 ? 2 : e < -2 ? -2 : e; }
  return v + alto * 0.5 - (perto < 99 ? perto * 0.22 : 0) - (s[b + C] < 0.4 ? 1 : 0);
}
/**
 * Computer player: [direction, jumps so far], called about 8 times a second. h 0..1: how late it sees and how well it chooses. m = its memory between calls ({} at the start).
 */
export function pensa(s, q, k, n, nivel, m, rnd) {
  const L = m.visto ||= [], v = L.length < 4 ? new Float64Array(TAM) : L.pop(); v.set(s); v.n = n; if (L[0] && (L[0].n > n || L[0].n < n - 60)) L.length = 0; L.unshift(v);
  const tarde = 2.2 - 0.75 * nivel, i = Math.min(L.length - 1, Math.floor(tarde) + (rnd() < tarde % 1 ? 1 : 0)); return planeja(L[i], q, k, L[i].n, 0.2 + 0.34 * nivel, m, rnd);
}
/**
 * One decision. It imagines a few ways to go on, plays each one ahead in its head and takes the best.
 * h 0..1: how many ways, how true the picture, how quick the thumb.
 */
export function planeja(s, q, k, n, nivel, m, rnd) {
  const b = k * P; if (m.j === undefined) { m.j = s[b + PULOS]; m.dir = 0; m.muda = 0; }
  if (n >= m.muda) { m.muda = n + 200 + Math.floor(rnd() * 260); m.h = Math.min(1, Math.max(0, nivel + (rnd() - 0.5) * 0.3)); } const h = m.h; // good moments and bad ones, like people
  if (s[b + MODO] !== ANDA || s[PARTIDA] === FIM) { m.dir = 0; return [0, m.j]; }
  if (rnd() < (1 - h) * 0.55) return [m.dir, m.j]; // slow to change its mind
  const N = 3 + Math.round(9 * h), erro = (1 - h) * 1.1, c = SONHO.cmds ||= [0, 1, 2, 3].map(() => [0, 0]); let bom = -1e9, dir = m.dir, pula = false;
  const ox = [0, 1, 2, 3].map(() => (rnd() - 0.5) * erro * 1.6), ov = ox.map(() => (rnd() - 0.5) * erro * 4);
  for (let i = 0; i < N; i++) {
    const d1 = i < 3 ? i - 1 : Math.floor(rnd() * 3) - 1, d2 = i < 3 ? d1 : Math.floor(rnd() * 3) - 1, pulo = i < 3 ? 99 : rnd() < 0.4 ? 0 : rnd() < 0.5 ? 7 : 99, troca = 10 + Math.floor(rnd() * 24);
    SONHO.set(s); for (let j = 0; j < q; j++) { const e = j * P; c[j][1] = s[e + PULOS]; if (j === k) continue; SONHO[e] += ox[j]; SONHO[e + VX] += ov[j]; c[j][0] = Math.abs(s[e + VX]) > 2 ? Math.sign(s[e + VX]) : 0; }
    for (let u = 0; u < PASSOS; u++) { c[k][0] = u < troca ? d1 : d2; if (u === pulo) c[k][1] = (c[k][1] + 1) % 64; passo(SONHO, q, c, n + u); if (SONHO[b + MODO] !== ANDA) break; }
    const v = valor(SONHO, q, k, s) + rnd() * (0.15 + 1.6 * (1 - h)); if (v > bom) { bom = v; dir = d1; pula = pulo === 0; }
  }
  m.dir = dir; if (pula) m.j = (m.j + 1) % 64; return [dir, m.j];
}
/** The bang may be shown: the touch that caused it is already settled by the host, so nothing can take it back. */
export const podeMostrar = (s, k, firmeEm) => s[k * P + MODO] === FORA && firmeEm > s[k * P + DESDE] - TICKS.incha;
/** What compasso.js needs to know about this game. Drawn per car: place, angle, and the moment it came back (no smoothing across that). */
export const compasso = (q) => ({
  q, inicio: () => inicio(q), passo: (s, c, n) => passo(s, q, c, n), copia: (a, b) => b.set(a), fecha: (s) => fecha(s, q), abre: (x, b, n) => abre(x, q, b, n), limpa, muda, marco, parado: NADA, saiu: SAIU,
  corpos: q, dim: 4, voltas: [2], onde(s, i, o) { const b = i * P; o[0] = s[b]; o[1] = s[b + 1]; o[2] = Math.atan2(s[b + S], s[b + C]); o[3] = s[b + ATE]; }, salto: (a, b) => a[3] !== b[3],
});
