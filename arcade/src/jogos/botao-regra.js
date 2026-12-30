// botao-regra.js: field, physics, rules and computer of button football. Pure: no screen, no clock, no network (testes/botao.test.mjs runs it in node).
// Live: anybody kicks at any moment, then waits RECARGA. It runs on ../compasso.js, one step of 1/60 s at a time, the same on every phone.
// Only + - * / and Math.sqrt touch the motion, so every phone gets the same numbers from the same commands.
// Sides are numbered 0..q-1 around the field. Each side has a goal, a keeper that slides on its line (coordinate `along`) and its own buttons.
export const RBOLA = 0.34, SUB = 4, H = 1 / 60 / SUB, VMAX = 17, VMIN = 7; // ball; small steps inside a step; speed of a kick
export const N = { gols: 5, recarga: 180, abre: 30, festa: 80, voo: 32, parada: 360, area: 24, ausente: 720, ouro: { 2: 3600, 3: 4500, 4: 4500 } }; // everything in steps, but the goals that win
export const GOL = { m: 1.9, poste: 0.17, area: 1.0, linha: 0.4, meio: 0.04, r: 0.31, vel: 4.2, ac: 24 }; // half mouth, post, depth of the mat; keeper: distance in front of the line, half length, radius, speed, push
export const LIMITE = GOL.m - GOL.r - GOL.meio + 0.04; // how far a keeper goes from the middle
export const F = { MBOLA: 0.4, REST: 0.86, PAREDE_B: 0.6, PAREDE: 0.86, DEFESA: 0.5, ATR_B: 10, ARR_B: 1.2, ATR: 4.5, ARR: 0.15 }; // the ball weighs MBOLA of a button; bounces; drags
export const prende = (v, a, b) => Math.min(b, Math.max(a, v));
const S3 = Math.sqrt(3) / 2, NORMAIS = { 2: [[0, 1], [0, -1]], 3: [[0, 1], [S3, -0.5], [-S3, -0.5]], 4: [[0, 1], [1, 0], [0, -1], [-1, 0]] };
// Where the buttons of a side start: [along, distance from the middle towards its own goal].
const TIME = { 2: [[-1.5, 1.2], [1.1, 1.5], [0.2, 2.5]], 3: [[-0.25, 1.75], [2.05, 1.18]], 4: [[-0.3, 1.8], [2.1, 2.1]] };

/** Field of q players: a convex polygon with round corners (inner polygon + radius R), and where things are in the state. */
export function campo(q) {
  const { A, R, X, r } = { 2: { A: 4.5, R: 1, X: 3.3, r: 0.56 }, 3: { A: 3.35, R: 2, r: 0.53 }, 4: { A: 4, R: 1.65, r: 0.52 } }[q], n3 = NORMAIS[q], a = A - R, x = q === 2 ? X - R : a;
  const P = q === 3 ? [0, 2, 1].map(k => [-2 * a * n3[k][0], -2 * a * n3[k][1]]) : [[-x, -a], [x, -a], [x, a], [-x, a]]; // always turning the same way: perto() needs it
  const lados = n3.map(([nx, nz]) => ({ nx, nz, tx: nz, tz: -nx, gx: nx * A, gz: nz * A })), nb = TIME[q].length, nc = 1 + q * nb;
  return { q, A, R, X: q === 2 ? X : A, r, P, lados, nb, nc, K: nc * 4, G: nc * 4 + q * PK, E: nc * 4 + q * PK + NG + q, tam: nc * 4 + q * PK + NG + q + FATOS * CF };
}
// State: one flat Float64Array. Per body (0 = ball) x z vx vz. Then per side:
export const PK = 7, GX = 0, GV = 1, PRONTO = 2, ULT = 3, TOQUE = 4, SUMIU = 5, FORA = 6; // keeper place and speed; step it may kick again; number of its last kick; step it last touched the ball; steps without a word; 1 = left for good
// then the match: mode, step it began, ball (0 loose, 1 in a net, 2 flying to the middle), step of that, from where, golden, place and step of the last time it really moved, step it last was reachable, births of the ball, winner of the last goal, then the goals of each
export const NG = 14, MODO = 0, DESDE = 1, BOLA = 2, BDESDE = 3, BX = 4, BZ = 5, OURO = 6, PX = 7, PZ = 8, PDESDE = 9, ALCANCE = 10, NASCEU = 11, QUEM = 12, REDE = 13, PTS = 14;
export const JOGO = 0, FESTA = 1, FIM = 2;
// then what the eye and the ear want to know, newest of each kind: step, a, b, strength, x, z, nx, nz. It stays out of the network.
export const FATOS = 9, CF = 8, F_CHUTE = 0, F_BOLA = 4, F_BOTAO = 5, F_PAREDE = 6, F_TRAVE = 7, F_DEFESA = 8;

export const donoDe = (M, i) => (i ? Math.floor((i - 1) / M.nb) : -1);
export const ponto = (M, k, u, d) => { const l = M.lados[k]; return [l.nx * d + l.tx * u, l.nz * d + l.tz * u]; };
const redondo = (x) => Math.round(x * 1e4) / 1e4;
const poe = (M, s, i) => { const k = donoDe(M, i), [u, d] = TIME[M.q][(i - 1) % M.nb], [x, z] = ponto(M, k, u, d); s[i * 4] = redondo(x); s[i * 4 + 1] = redondo(z); s[i * 4 + 2] = s[i * 4 + 3] = 0; };
export function inicio(M) {
  const s = new Float64Array(M.tam); for (let i = 1; i < M.nc; i++) poe(M, s, i); for (let k = 0; k < M.q; k++) { s[M.K + k * PK + PRONTO] = N.abre; s[M.K + k * PK + TOQUE] = -1; } s[M.G + QUEM] = s[M.G + REDE] = -1; for (let i = 0; i < FATOS; i++) s[M.E + i * CF] = -1e6; return s;
}
/** Is the point closer than r to the goal line of side l? The mat in front of a goal is that shape. */
const noTapete = (l, x, z, r) => { const u = prende((x - l.gx) * l.tx + (z - l.gz) * l.tz, -GOL.m, GOL.m), a = x - l.gx - l.tx * u, b = z - l.gz - l.tz * u; return a * a + b * b < r * r; };
/** Closest point of the inner polygon into out; false when inside it. */
function perto(P, x, z, out) {
  let fora = false, m = 1e9; const n = P.length;
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1], px = x - a[0], pz = z - a[1]; if (ex * pz - ez * px < 0) fora = true; const t = prende((px * ex + pz * ez) / (ex * ex + ez * ez), 0, 1), cx = a[0] + ex * t, cz = a[1] + ez * t, d = (x - cx) * (x - cx) + (z - cz) * (z - cz); if (d < m) { m = d; out[0] = cx; out[1] = cz; } }
  if (!fora) return false; out[2] = Math.sqrt(m); return true;
}
/** One step of a keeper that wants to be at `alvo`. */
function desliza(s, b, alvo) { for (let i = 0; i < 2; i++) { const dt = 1 / 120, d = alvo - s[b], v = s[b + 1], quer = prende(d * 14, -GOL.vel, GOL.vel), freia = quer * v < 0 || Math.abs(quer) < Math.abs(v), a = (freia ? 60 : GOL.ac) * dt; s[b + 1] = v + prende(quer - v, -a, a); s[b] += s[b + 1] * dt; } }
function fato(M, s, qual, n, a, b, v, x, z, nx, nz) { const e = M.E + qual * CF; if (s[e] === n && s[e + 3] >= v) return; s[e] = n; s[e + 1] = a; s[e + 2] = b; s[e + 3] = v; s[e + 4] = x; s[e + 5] = z; s[e + 6] = nx; s[e + 7] = nz; }

/** One step, in place. cmds[k] = [keeper target in hundredths, number of the kick, button, speed x, speed z (hundredths), 1 = not here]. A kick with a new number goes as soon as its owner has recharged; button 0 takes back one that is waiting. */
export function passo(M, s, cmds, n) {
  const { q, K, G } = M, g = GOL;
  for (let k = 0; k < q; k++) {
    const b = K + k * PK, c = cmds[k];
    if (c[5]) { if (!s[b + FORA] && ++s[b + SUMIU] >= N.ausente) { s[b + FORA] = 1; for (let i = 1 + k * M.nb; i <= (k + 1) * M.nb; i++) s[i * 4 + 2] = s[i * 4 + 3] = 0; } s[b + GV] = 0; continue; } // a moment without a word: everything of his stands still. Only after 12 s he is gone
    if (s[b + SUMIU]) { s[b + SUMIU] = 0; if (s[b + FORA]) { s[b + FORA] = 0; for (let i = 1 + k * M.nb; i <= (k + 1) * M.nb; i++) poe(M, s, i); } }
    desliza(s, b, prende(c[0] / 100, -LIMITE, LIMITE)); if (c[1] <= s[b + ULT] || s[G + MODO] === FIM) continue;
    if (!c[2] || donoDe(M, c[2]) !== k) { s[b + ULT] = c[1]; continue; } if (n < s[b + PRONTO]) continue;
    const i = c[2] * 4, vx = c[3] / 100, vz = c[4] / 100, v = Math.sqrt(vx * vx + vz * vz) || 1; s[i + 2] = vx; s[i + 3] = vz; s[b + ULT] = c[1]; s[b + PRONTO] = n + N.recarga; fato(M, s, F_CHUTE + k, n, c[2], 0, v, s[i], s[i + 1], vx / v, vz / v);
  }
  for (let t = 0; t < SUB; t++) corre(M, s, n);
  // the ball: a net, the way back to the middle, a place nobody reaches, too long in the same place
  const m = s[G + MODO];
  if (s[G + BOLA] === 1) { if (m !== FIM && n - s[G + DESDE] >= N.festa) { s[G + MODO] = JOGO; s[G + DESDE] = n; volta(M, s, n, 0, 0); s[G + NASCEU]++; } }
  else if (s[G + BOLA] === 2) { const u = (n - s[G + BDESDE]) / N.voo; if (u >= 1) nasce(M, s, n); else { s[0] = s[G + BX] * (1 - u); s[1] = s[G + BZ] * (1 - u); } }
  else {
    const dx = s[0] - s[G + PX], dz = s[1] - s[G + PZ], v2 = s[2] * s[2] + s[3] * s[3]; if (dx * dx + dz * dz > 0.09) { s[G + PX] = s[0]; s[G + PZ] = s[1]; s[G + PDESDE] = n; }
    let preso = false; if (v2 < 0.5) for (const l of M.lados) if (noTapete(l, s[0], s[1], g.area + 0.12)) preso = true; if (!preso) s[G + ALCANCE] = n;
    if (n - s[G + PDESDE] >= N.parada || n - s[G + ALCANCE] >= N.area) volta(M, s, n, s[0], s[1]);
  }
}
function volta(M, s, n, x, z) { const { G } = M; s[G + BOLA] = 2; s[G + BDESDE] = n; s[0] = s[G + BX] = x; s[1] = s[G + BZ] = z; s[2] = s[3] = 0; if (n >= N.ouro[M.q]) s[G + OURO] = 1; for (let k = 0; k < M.q; k++) s[M.K + k * PK + TOQUE] = -1; }
/** The ball lands in the middle; whoever stands there is pushed aside. */
function nasce(M, s, n) {
  const { G } = M; s[0] = s[1] = s[2] = s[3] = s[G + PX] = s[G + PZ] = 0; s[G + BOLA] = 0; s[G + BDESDE] = s[G + PDESDE] = s[G + ALCANCE] = n; const D = RBOLA + M.r + 0.3;
  for (let i = 1; i < M.nc; i++) { const b = i * 4; let x = s[b], z = s[b + 1], d = Math.sqrt(x * x + z * z); if (d >= D) continue; if (d < 0.05) { const l = M.lados[donoDe(M, i)]; x = l.nx; z = l.nz; d = 1; } s[b] = x / d * D; s[b + 1] = z / d * D; } // two pushed into each other come apart in the next steps
}
const c3 = [0, 0, 0];
function corre(M, s, n) { // a quarter of a step
  const { nc, K, G, r: rr, nb } = M, f = F, g = GOL, ra = g.area + rr, solta = s[G + BOLA] === 0;
  for (let i = solta ? 0 : 1; i < nc; i++) { const b = i * 4, vx = s[b + 2], vz = s[b + 3]; if (!vx && !vz) continue; const v = Math.sqrt(vx * vx + vz * vz), nv = v - (i ? f.ATR_B + f.ARR_B * v : f.ATR + f.ARR * v) * H; if (nv <= 0.05) { s[b + 2] = s[b + 3] = 0; continue; } const e = nv / v; s[b + 2] = vx * e; s[b + 3] = vz * e; s[b] += vx * e * H; s[b + 1] += vz * e * H; }
  for (let i = solta ? 0 : 1; i < nc; i++) { if (i && s[K + Math.floor((i - 1) / nb) * PK + FORA]) continue; const a = i * 4, D = i ? 2 * rr : RBOLA + rr;
    for (let j = i + 1; j < nc; j++) { const b = j * 4, dx = s[b] - s[a], dz = s[b + 1] - s[a + 1]; if (dx > D || dx < -D || dz > D || dz < -D) continue; const d2 = dx * dx + dz * dz, dono = Math.floor((j - 1) / nb); if (d2 >= D * D || s[K + dono * PK + FORA]) continue;
      const d = Math.sqrt(d2) || 1e-6, nx = d2 ? dx / d : 1, nz = d2 ? dz / d : 0, mi = i ? 1 : f.MBOLA, t = mi + 1, o = (D - d) / t; s[a] -= nx * o; s[a + 1] -= nz * o; s[b] += nx * o * mi; s[b + 1] += nz * o * mi; if (!i) s[K + dono * PK + TOQUE] = n;
      const v = (s[a + 2] - s[b + 2]) * nx + (s[a + 3] - s[b + 3]) * nz; if (v <= 0) continue; const p = v * (1 + f.REST) / t; s[a + 2] -= nx * p; s[a + 3] -= nz * p; s[b + 2] += nx * p * mi; s[b + 3] += nz * p * mi; if (v > 0.3) fato(M, s, i ? F_BOTAO : F_BOLA, n, i, j, v, s[a], s[a + 1], nx, nz); } }
  for (let i = 1; i < nc; i++) { // buttons: the wall has no gaps for them, and the mats in front of the goals push them out
    const b = i * 4;
    for (let k = 0; k < M.q; k++) { const l = M.lados[k], x = s[b] - l.gx, z = s[b + 1] - l.gz, u = prende(x * l.tx + z * l.tz, -g.m, g.m), dx = x - l.tx * u, dz = z - l.tz * u, d2 = dx * dx + dz * dz; if (d2 >= ra * ra || d2 === 0) continue; const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, v = s[b + 2] * nx + s[b + 3] * nz; s[b] = l.gx + l.tx * u + nx * ra; s[b + 1] = l.gz + l.tz * u + nz * ra; if (v < 0) { s[b + 2] -= nx * v * (1 + f.PAREDE_B); s[b + 3] -= nz * v * (1 + f.PAREDE_B); if (v < -0.8) fato(M, s, F_PAREDE, n, i, k, -v, s[b], s[b + 1], nx, nz); } }
    if (perto(M.P, s[b], s[b + 1], c3) && c3[2] > M.R - rr) { const nx = (s[b] - c3[0]) / c3[2], nz = (s[b + 1] - c3[1]) / c3[2], v = s[b + 2] * nx + s[b + 3] * nz, L = M.R - rr; s[b] = c3[0] + nx * L; s[b + 1] = c3[1] + nz * L; if (v > 0) { s[b + 2] -= nx * v * (1 + f.PAREDE_B); s[b + 3] -= nz * v * (1 + f.PAREDE_B); if (v > 0.8) fato(M, s, F_PAREDE, n, i, -1, v, s[b], s[b + 1], -nx, -nz); } }
  }
  if (!solta) return; let boca = -1;
  for (let k = 0; k < M.q; k++) {
    const l = M.lados[k], dn = s[0] * l.nx + s[1] * l.nz; if (dn < M.A - 1.6) continue; const u = s[0] * l.tx + s[1] * l.tz, au = u < 0 ? -u : u, e = K + k * PK; if (s[e + FORA] || au > g.m + 0.8) continue; // a goal without an owner is shut
    const px = prende(u, s[e] - g.meio, s[e] + g.meio), pd = M.A - g.linha, dx = u - px, dz = dn - pd, D = g.r + RBOLA, d2 = dx * dx + dz * dz;
    if (d2 < D * D && d2 > 0) { const d = Math.sqrt(d2), nu = dx / d, nd = dz / d, vu = s[2] * l.tx + s[3] * l.tz - s[e + GV], vd = s[2] * l.nx + s[3] * l.nz, v = vu * nu + vd * nd, su = px + nu * D - u, sd = pd + nd * D - dn; s[0] += l.tx * su + l.nx * sd; s[1] += l.tz * su + l.nz * sd; if (v < 0) { const p = v * (1 + f.DEFESA); s[2] -= (l.tx * nu + l.nx * nd) * p; s[3] -= (l.tz * nu + l.nz * nd) * p; if (v < -1) fato(M, s, F_DEFESA, n, k, nu, -v, s[0], s[1], l.nx, l.nz); } }
    if (dn > M.A - 0.35 && au < g.m) boca = k;
    if (dn > M.A - RBOLA && au < g.m + 2 * g.poste) for (let q = -1; q < 2; q += 2) { const du = u - q * (g.m + g.poste), dd = dn - (M.A + g.poste), D = g.poste + RBOLA, d2 = du * du + dd * dd; if (d2 >= D * D || d2 === 0) continue; const d = Math.sqrt(d2), nu = du / d, nd = dd / d, v = (s[2] * l.tx + s[3] * l.tz) * nu + (s[2] * l.nx + s[3] * l.nz) * nd, o = D - d; s[0] += (l.tx * nu + l.nx * nd) * o; s[1] += (l.tz * nu + l.nz * nd) * o; if (v < 0) { const p = v * (1 + f.PAREDE); s[2] -= (l.tx * nu + l.nx * nd) * p; s[3] -= (l.tz * nu + l.nz * nd) * p; if (v < -0.8) fato(M, s, F_TRAVE, n, k, q, -v, s[0], s[1], nu, nd); } }
    if (boca === k && dn > M.A + RBOLA * 0.6) return gol(M, s, n, k);
  }
  if (boca < 0 && perto(M.P, s[0], s[1], c3) && c3[2] > M.R - RBOLA) { const nx = (s[0] - c3[0]) / c3[2], nz = (s[1] - c3[1]) / c3[2], v = s[2] * nx + s[3] * nz, L = M.R - RBOLA; s[0] = c3[0] + nx * L; s[1] = c3[1] + nz * L; if (v > 0) { s[2] -= nx * v * (1 + f.PAREDE); s[3] -= nz * v * (1 + f.PAREDE); if (v > 0.8) fato(M, s, F_PAREDE, n, 0, -1, v, s[0], s[1], -nx, -nz); } }
}
/** A goal belongs to the last one who touched the ball, other than the owner of that goal. Nobody else did: the owner loses one. The speed stays in the state: the net wants it. */
function gol(M, s, n, k) {
  const { G, K } = M; let quem = -1, t = -1; for (let j = 0; j < M.q; j++) if (j !== k && s[K + j * PK + TOQUE] > t) { t = s[K + j * PK + TOQUE]; quem = j; }
  if (quem >= 0) s[G + PTS + quem] += s[G + OURO] ? 2 : 1; else if (s[G + PTS + k] > 0) s[G + PTS + k]--; s[G + QUEM] = quem; s[G + REDE] = k; s[G + BOLA] = 1; s[G + BDESDE] = s[G + DESDE] = n; s[G + BX] = s[2]; s[G + BZ] = s[3]; s[2] = s[3] = 0; s[G + MODO] = quem >= 0 && s[G + PTS + quem] >= N.gols ? FIM : FESTA;
}

// ---- network form: whole numbers, places and speeds in 1/10000. The facts stay out: they only matter to the eye.
const FINO = new Set([BX, BZ, PX, PZ]);
export function fecha(M, s) { const L = []; for (let i = 0; i < M.nc * 4; i++) L.push(Math.round(s[i] * 1e4)); for (let i = 0; i < M.q * PK; i++) L.push(i % PK < 2 ? Math.round(s[M.K + i] * 1e4) : s[M.K + i]); for (let i = 0; i < NG + M.q; i++) L.push(FINO.has(i) ? Math.round(s[M.G + i] * 1e4) : s[M.G + i]); return L; }
/** n = step it belongs to. Every number has its range: a broken or false state is refused whole. */
export function abre(M, L, base, n = 1e6) {
  if (!Array.isArray(L) || L.length !== M.E || !L.every(Number.isInteger)) return null; const s = Float64Array.from(base), e = (v, a, b) => v >= a && v <= b;
  for (let i = 0; i < M.nc * 4; i++) { if (!e(L[i], i % 4 < 2 ? -7e4 : -5e5, i % 4 < 2 ? 7e4 : 5e5)) return null; s[i] = L[i] / 1e4; }
  for (let k = 0; k < M.q; k++) { const v = L.slice(M.K + k * PK, M.K + k * PK + PK); if (!e(v[GX], -2e4, 2e4) || !e(v[GV], -1e5, 1e5) || !e(v[PRONTO], 0, n + N.recarga + N.abre) || !e(v[ULT], 0, 1e6) || !e(v[TOQUE], -1, n) || !e(v[SUMIU], 0, N.ausente) || !e(v[FORA], 0, 1)) return null; for (let i = 0; i < PK; i++) s[M.K + k * PK + i] = i < 2 ? v[i] / 1e4 : v[i]; }
  const g = L.slice(M.G); if (!e(g[MODO], 0, 2) || !e(g[DESDE], 0, n) || !e(g[BOLA], 0, 2) || !e(g[BDESDE], 0, n) || !e(g[OURO], 0, 1) || !e(g[PDESDE], 0, n) || !e(g[ALCANCE], 0, n) || !e(g[NASCEU], 0, 999) || !e(g[QUEM], -1, M.q - 1) || !e(g[REDE], -1, M.q - 1)) return null;
  for (let i = 0; i < NG + M.q; i++) { if (FINO.has(i) ? !e(g[i], -5e5, 5e5) : i >= PTS && !e(g[i], 0, N.gols + 1)) return null; s[M.G + i] = FINO.has(i) ? g[i] / 1e4 : g[i]; } return s;
}
/** Changes at every goal and every new ball (for `marco` of compasso.js). */
export const marco = (M, s) => s[M.G + MODO] + 4 * s[M.G + DESDE];
export const NADA = [0, 0, 0, 0, 0], SAIU = [0, 0, 0, 0, 0, 1];
export function limpa(v) { if (!Array.isArray(v) || v.length < 5 || !v.slice(0, 5).every(Number.isFinite)) return null; if (v[5] === 1) return SAIU; const w = v.slice(0, 5).map(Math.round); return Math.abs(w[0]) <= 200 && w[1] >= 0 && w[1] < 1e6 && w[2] >= 0 && w[2] < 32 && Math.sqrt(w[3] * w[3] + w[4] * w[4]) <= VMAX * 101 ? w : null; }
export const muda = (a, b) => (a[5] !== b[5] || a[1] !== b[1] ? 2 : 0) + Math.abs(a[0] - b[0]) / 45;
export const veloc = (f) => VMIN + (VMAX - VMIN) * Math.sqrt(Math.max(0, f)); // half a pull is already a strong kick
/** How compasso.js runs it. */
export const ligacao = (M) => ({ q: M.q, inicio: () => inicio(M), passo: (s, c, n) => passo(M, s, c, n), copia: (a, b) => b.set(a), fecha: (s) => fecha(M, s), abre: (x, b, n) => abre(M, x, b, n), marco: (s) => marco(M, s), limpa, muda, parado: NADA, saiu: SAIU, corpos: M.nc + M.q, dim: 3, teto: 22,
  onde(s, i, o) { if (i < M.nc) { o[0] = s[i * 4]; o[1] = s[i * 4 + 1]; o[2] = i ? 0 : s[M.G + NASCEU]; } else { o[0] = s[M.K + (i - M.nc) * PK]; o[1] = 0; o[2] = 0; } }, salto: (a, b) => a[2] !== b[2] });

/**
 * What a kick of side k would do if nobody else touched anything: runs the real physics from state s at step n. The kick counts `espera` steps from now, as compasso.js will do it.
 * Returns where the button is when it meets the ball (or stops), toca, and the ball there with its new speed. `ate` steps later it goes on, for the computer.
 */
const T = {};
export function preve(M, s, k, i, vx, vz, n, alvos, { espera = 5, ate = 0, limite = 70 } = {}) {
  const c = (T[M.q] ??= new Float64Array(M.tam)); c.set(s); const b = i * 4, cm = alvos.map(a => [a, 0, 0, 0, 0]), nada = n + 1; for (let j = 0; j < M.q; j++) c[M.K + j * PK + ULT] = 0; const falta = Math.max(espera, s[M.K + k * PK + PRONTO] - n); c[M.K + k * PK + PRONTO] = n + falta;
  for (let t = 0; t < falta; t++) passo(M, c, cm, n + t); const x0 = c[b], z0 = c[b + 1]; cm[k] = [alvos[k], 1, i, vx * 100, vz * 100]; const o = { x0, z0, toca: false }; let t = falta;
  for (; t < falta + limite; t++) { passo(M, c, cm, n + t); const e = M.E + F_BOLA * CF; if (c[e] === n + t && c[e + 2] === i) { o.toca = true; o.v = [c[2], c[3]]; const l = Math.sqrt(c[2] * c[2] + c[3] * c[3]) || 1; o.bx = c[e + 4]; o.bz = c[e + 5]; o.nx = c[2] / l; o.nz = c[3] / l; o.x = o.bx + c[e + 6] * (M.r + RBOLA); o.z = o.bz + c[e + 7] * (M.r + RBOLA); break; } if (c[M.K + k * PK + ULT] && !c[b + 2] && !c[b + 3]) break; if (c[M.G + BOLA] === 1) break; }
  if (!o.toca) { o.x = c[b]; o.z = c[b + 1]; } o.em = t; if (ate) { for (let j = 0; j < ate && c[M.G + BOLA] === 0; j++) passo(M, c, cm, n + ++t); o.fim = c; } return o;
}

/** Shots worth trying for side k: [button, dx, dz], best guess first. Straight at the goals through the ball, off one wall, or just away from my goal. The ball is taken where it will be. */
export function ideias(M, s, k) {
  const L = [], D = M.r + RBOLA, alvos = [], G = M.G;
  for (let g = 0; g < M.q; g++) if (g !== k && !s[M.K + g * PK + FORA]) { const l = M.lados[g]; for (const u of [-1.2, -0.6, 0, 0.6, 1.2]) { alvos.push([l.gx + l.tx * u, l.gz + l.tz * u, 0]); if (M.q === 2 && u) for (const w of [-1, 1]) alvos.push([2 * w * (M.X - RBOLA) - (l.gx + l.tx * u), l.gz + l.tz * u, 2.5]); } }
  alvos.push([-M.lados[k].gx * 0.4, -M.lados[k].gz * 0.4, 5]); if (s[G + BOLA] === 1) return L;
  for (let i = 1 + k * M.nb; i <= (k + 1) * M.nb; i++) { const x = s[i * 4], z = s[i * 4 + 1]; let bx = s[0], bz = s[1]; if (s[G + BOLA] === 2) bx = bz = 0; else { const v = Math.sqrt(s[2] * s[2] + s[3] * s[3]), d = Math.sqrt((bx - x) ** 2 + (bz - z) ** 2), t = Math.min(0.09 + Math.max(0, d - D) / 12, v / 5), e = v ? Math.max(0, v * t - 2.4 * t * t) / v : 0; bx += s[2] * e; bz += s[3] * e; }
    for (const [ax, az, custo] of alvos) { const gx = ax - bx, gz = az - bz, gl = Math.sqrt(gx * gx + gz * gz) || 1, dx = bx - gx / gl * D - x, dz = bz - gz / gl * D - z, dl = Math.sqrt(dx * dx + dz * dz) || 1, corte = (dx * gx + dz * gz) / dl / gl; if (corte < 0.25) continue; L.push([custo + (dl * 0.3 + gl * 0.15) / corte / corte, i, dx / dl, dz / dl]); }
    const dx = bx - x, dz = bz - z, dl = Math.sqrt(dx * dx + dz * dz) || 1; L.push([9 + dl * 0.3, i, dx / dl, dz / dl]); }
  L.sort((a, b) => a[0] - b[0]); return L.map(l => l.slice(1));
}
/** Where the ball will cross my goal line, and in how many seconds; null when it is not coming. */
export function chega(M, s, k) {
  if (s[M.G + BOLA]) return null; const l = M.lados[k], vd = s[2] * l.nx + s[3] * l.nz; if (vd < 1.5) return null; const falta = M.A - GOL.linha - GOL.r - RBOLA - (s[0] * l.nx + s[1] * l.nz), t = Math.max(0, falta / vd); if (t > 0.9) return null; const v = Math.sqrt(s[2] * s[2] + s[3] * s[3]); if (v * v / 9 < falta) return null;
  const u = s[0] * l.tx + s[1] * l.tz + (s[2] * l.tx + s[3] * l.tz) * t; return Math.abs(u) < GOL.m + 0.5 ? { u, t } : null;
}
const cruza = (M, k, x, z, vx, vz) => { const l = M.lados[k], vd = vx * l.nx + vz * l.nz, f = M.A - GOL.linha - GOL.r - RBOLA - (x * l.nx + z * l.nz); if (vd < 1.5) return null; const u = x * l.tx + z * l.tz + (vx * l.tx + vz * l.tz) * f / vd; return Math.abs(u) < GOL.m + 0.4 ? u : null; };
/**
 * A player, for the computer and for the tests: call it often (about 8 times a second), always with what it sees. m = its memory ({} at the start), r = random.
 * p = { mira: error of the angle, olha: ideas it weighs, pensa: [from, to] steps between two kicks, reage: steps to answer a shot, erro: of the keeper, segue: 0..1 how well it stands before the shot, atento: 0..1, le: how often it reads where somebody is about to shoot, tatica }
 * alvos = where every keeper is going; vistas[j] = { i, a, f }, the pull of side j that everybody sees, or nothing.
 * Returns { g: keeper target, mira: { i, a, f } while it pulls, chute: [i, vx, vz] when it lets go }.
 */
export function pensa(M, s, k, n, p, m, r, alvos, vistas = []) {
  const gauss = () => (r() + r() + r() + r() - 2) * 0.87, o = { g: m.g ?? 0 }, b = M.K + k * PK, l = M.lados[k]; if (s[b + FORA]) return o; m.solta ??= n + p.pensa[0] * 0.6 + r() * (p.pensa[1] - p.pensa[0]);
  const puxa = 34, c = chega(M, s, k), puxando = n > m.solta - puxa && s[M.G + BOLA] !== 1;
  // one thumb: while it pulls, the keeper stays
  if (!puxando || p.duas) {
    if (c) { if (!m.viu || n - m.vi > 20) { m.viu = true; m.quando = n + p.reage * (0.8 + r() * 0.5); m.vai = r() < p.atento ? c.u + gauss() * p.erro : null; } m.vi = n; if (n >= m.quando && m.vai != null) m.g = m.vai; }
    else { m.viu = false; if (n > (m.olhei ?? 0)) { m.olhei = n + 12 + r() * 24; const v = r() < p.le ? vistas.findIndex((w, j) => w && j !== k && w.f > 0.15) : -1; if (v >= 0) { const w = vistas[v], e = preve(M, s, v, w.i, Math.cos(w.a) * veloc(w.f), Math.sin(w.a) * veloc(w.f), n, alvos, { limite: 50 }); if (e.toca) { const u = cruza(M, k, e.bx, e.bz, e.v[0], e.v[1]); if (u != null) { m.g = u + gauss() * p.erro; m.olhei = n + 30; return Object.assign(o, { g: m.g }); } } }
      const x = s[0] * l.tx + s[1] * l.tz, d = Math.max(0.6, M.A - (s[0] * l.nx + s[1] * l.nz)); if (r() < p.segue) { const a = Math.sqrt((x - GOL.m) ** 2 + d * d), c = Math.sqrt((x + GOL.m) ** 2 + d * d); m.g = GOL.m - 2 * GOL.m * a / (a + c) + gauss() * p.erro * 0.4; } /* the middle of the open angle */ } }
  }
  o.g = m.g ?? 0; if (n >= m.solta - puxa && s[M.G + BOLA] === 1) { m.solta = n + puxa + r() * 40; m.plano = null; return o; } if (!puxando) return o;
  if (!m.plano || n > m.solta - 14 && !m.certo || (m.plano && r() < 0.12 && n < m.solta - 14)) { // looks again while it pulls; the last look is a quarter of a second before letting go
    if (n > m.solta - 14) m.certo = true; let L = p.tatica ? p.tatica(M, s, k, r) : ideias(M, s, k).slice(0, p.olha), mv = -1e9; for (const [i, dx, dz, f = r() < 0.75 ? 1 : 0.5] of L) { const v = veloc(f), e = preve(M, s, k, i, dx * v, dz * v, n + Math.max(0, Math.round(m.solta - n)), alvos, { ate: 45 }), x = nota(M, k, e, s) + r() * 0.8; if (x > mv) { mv = x; m.plano = [i, Math.atan2(dz, dx), f]; } } m.torto = gauss() * p.mira * 1.4;
  }
  if (!m.plano) return o; const [i, a, f] = m.plano, u = prende((n - m.solta + puxa) / puxa, 0.05, 1); o.mira = { i, a: a + m.torto, f: Math.max(0.03, f * u) };
  if (n >= m.solta) { const v = veloc(f); o.chute = [i, Math.cos(a + m.torto) * v, Math.sin(a + m.torto) * v]; m.solta = n + Math.max(p.pensa[0] + r() * (p.pensa[1] - p.pensa[0]), N.recarga - (r() < 0.3 ? 20 : 0)); m.plano = null; m.certo = false; } return o;
}
/** How good the forecast e of a kick is for side k. */
function nota(M, k, e, s) {
  if (!e.toca) return -3; const c = e.fim, G = M.G; if (c[G + BOLA] === 1) return c[G + REDE] === k ? -9 : c[G + QUEM] === k ? 10 : -2; let v = 0; const l = M.lados[k], d = Math.sqrt((c[0] - l.gx) ** 2 + (c[1] - l.gz) ** 2); for (let g = 0; g < M.q; g++) { const h = M.lados[g], x = Math.sqrt((c[0] - h.gx) ** 2 + (c[1] - h.gz) ** 2); if (g !== k) v = Math.max(v, 3 - x * 0.5); }
  const df = M.E + F_DEFESA * CF; if (c[df] > s[df] && c[df + 1] !== k) v += 2.5; return v + Math.min(4, d) * 0.3;
}
/** The computer. h 0..1 */
export const perfil = (h) => { h = Math.pow(h, 0.7); return { mira: 0.15 - 0.12 * h, olha: Math.round(3 + 9 * h), pensa: [250 - 60 * h, 420 - 130 * h], reage: 26 - 11 * h, erro: 0.9 - 0.6 * h, segue: 0.25 + 0.65 * h, atento: 0.5 + 0.45 * h, le: 0.1 + 0.7 * h }; };
