// sinuca-fisica.js: table, physics and rules of the pool game. Pure: no three.js, no clock, no network (sinuca-teste.mjs runs it in node).
// Only + - * / and Math.sqrt touch the motion: IEEE fixes their result, so every phone gets the same numbers from the same shot.
export const RB = 0.36, CAN = 0.37, PASSO = 1 / 240, GRAVA = 4, VMAX = 25, VMIN = 2.2; // ball, half thickness of a rail, step, steps per recorded frame, speeds
const ATRITO = 1.9, ARRASTO = 0.5, REST_B = 0.94, REST_T = 0.84;
export const mil = (x) => Math.round(x * 1000), de1000 = (x) => x / 1000;

// One table per group size: a duel plays close, four people need room around the rack.
export function mesa(q) {
  const [w, h] = { 2: [5.6, 10.6], 3: [6, 11.3], 4: [6.3, 11.8] }[q] || [6.3, 11.8], X = w / 2, Z = h / 2, gc = 0.7, gm = 0.78, tabelas = [], furos = [];
  for (const x of [-1, 1]) for (const z of [-1, 0, 1]) furos.push({ x: x * (X + (z ? 0.12 : 0.34)), z: z * (Z + 0.12), r: 0.63 });
  for (const s of [-1, 1]) {
    tabelas.push({ ax: -(X - gc - CAN), az: s * (Z + CAN), bx: X - gc - CAN, bz: s * (Z + CAN) });
    for (const t of [-1, 1]) { const p = t * (gm + CAN), u = t * (Z - gc - CAN); tabelas.push({ ax: s * (X + CAN), az: Math.min(p, u), bx: s * (X + CAN), bz: Math.max(p, u) }); }
  }
  return { q, w, h, X, Z, furos, tabelas, cozinha: Z * 0.5 };
}
// Racks. 2: triangle of ten, colours interleaved. 3: triangle without corners, each owner is the same shape turned 120 degrees. 4: long diamond, everybody has one ball in front, one in the middle, one at the back.
const MONTES = {
  2: { fila: [1, 2, 3, 4], dono: [0, 1, 0, 0, 1, 1, 1, 0, 1, 0] },
  3: { fila: [2, 3, 4, 3], dono: null },
  4: { fila: [1, 2, 3, 3, 2, 1], dono: [0, 1, 2, 2, 3, 0, 3, 2, 1, 0, 3, 1] },
};
// State: n = number of the last shot, b = [[x, z] in thousandths | null when potted], v = whose turn (index), m = white in hand, c = room time the turn starts.
export function comeco(q, R) {
  const M = mesa(q), m = MONTES[q] || MONTES[4], p = [], passo = RB * 2 + 0.012, alt = passo * Math.sqrt(3) / 2; m.fila.forEach((k, l) => { for (let i = 0; i < k; i++) p.push([(i - (k - 1) / 2 + (q === 4 && l > 2 ? 0.5 : 0)) * passo, -l * alt]); }); // 4: the back half leans half a ball so the rows lock together
  const cz = p.reduce((s, a) => s + a[1], 0) / p.length, cx = p.reduce((s, a) => s + a[0], 0) / p.length;
  let dono = m.dono; if (!dono) { // the ring of nine and the three inside, by angle: a third of a turn moves every ball to the next owner, and no neighbours match on the ring
    dono = []; const ang = (i) => (Math.atan2(p[i][1] - cz, p[i][0] - cx) + Math.PI * 2) % (Math.PI * 2), dentro = (i) => Math.hypot(p[i][0] - cx, p[i][1] - cz) < 0.75, L = p.map((_, i) => i).sort((a, b) => ang(a) - ang(b)); L.filter(i => !dentro(i)).forEach((i, k) => { dono[i] = (Math.floor(k / 3) + k) % 3; }); L.filter(dentro).forEach((i, k) => { dono[i] = k; });
  }
  const ordem = [...Array(q).keys()]; for (let i = q - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [ordem[i], ordem[j]] = [ordem[j], ordem[i]]; }
  const centro = -M.Z * 0.42, b = [[0, mil(M.Z * 0.62)], ...p.map(([x, z]) => [mil(x - cx + (R() - 0.5) * 0.006), mil(z - cz + centro + (R() - 0.5) * 0.006)])];
  return { M, dono: [-1, ...dono.map(d => ordem[d])], est: { n: 0, b, v: Math.floor(R() * q), m: 1, c: 700 } };
}
// Nearest free place for the white around (x, z), inside the kitchen.
export function lugarLivre(M, b, x, z) {
  const lx = M.X - RB - 0.05, z0 = M.cozinha, z1 = M.Z - RB - 0.05, livre = (x, z) => b.every((p, i) => !i || !p || (p[0] / 1000 - x) ** 2 + (p[1] / 1000 - z) ** 2 > (2 * RB + 0.03) ** 2) && M.furos.every(f => (f.x - x) ** 2 + (f.z - z) ** 2 > 1), pr = (v, a, c) => Math.min(c, Math.max(a, v)); x = pr(x, -lx, lx); z = pr(z, z0, z1);
  for (let k = 0; k < 400; k++) { const r = 0.09 * Math.sqrt(k), a = k * 2.39996, u = pr(x + Math.cos(a) * r, -lx, lx), v = pr(z + Math.sin(a) * r, z0, z1); if (livre(u, v)) return [mil(u), mil(v)]; } return [mil(x), mil(z)];
}

// Whole shot at once. Returns the recorded motion (GRAVA steps per frame), the events and where everything stopped.
export function simular(M, b0, vx0, vz0, gravar = true) {
  const n = b0.length, x = new Float64Array(n), z = new Float64Array(n), vx = new Float64Array(n), vz = new Float64Array(n), on = new Uint8Array(n), Q = [], ev = [], D = 2 * RB, D2 = D * D, T = RB + CAN, T2 = T * T; let energia = vx0 * vx0 + vz0 * vz0, cresceu = 0, k = 0;
  for (let i = 0; i < n; i++) if (b0[i]) { x[i] = b0[i][0] / 1000; z[i] = b0[i][1] / 1000; on[i] = 1; } vx[0] = vx0; vz[0] = vz0;
  const foto = () => { for (let i = 0; i < n; i++) Q.push(x[i], z[i]); }; if (gravar) foto();
  for (; k < 240 * 12; k++) {
    let anda = 0; const t = (k + 1) * PASSO;
    for (let i = 0; i < n; i++) { if (!on[i]) continue; const v = Math.sqrt(vx[i] * vx[i] + vz[i] * vz[i]); if (v === 0) continue; const nv = v - (ATRITO + ARRASTO * v) * PASSO; if (nv <= 0.05) { vx[i] = vz[i] = 0; continue; } const f = nv / v; vx[i] *= f; vz[i] *= f; x[i] += vx[i] * PASSO; z[i] += vz[i] * PASSO; anda = 1; }
    if (!anda) break;
    for (let i = 0; i < n; i++) if (on[i]) for (let j = i + 1; j < n; j++) if (on[j]) {
      const dx = x[j] - x[i], dz = z[j] - z[i], d2 = dx * dx + dz * dz; if (d2 >= D2 || d2 === 0) continue; const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, o = (D - d) / 2; x[i] -= nx * o; z[i] -= nz * o; x[j] += nx * o; z[j] += nz * o;
      const r = (vx[i] - vx[j]) * nx + (vz[i] - vz[j]) * nz; if (r <= 0) continue; const p = r * (1 + REST_B) / 2; vx[i] -= nx * p; vz[i] -= nz * p; vx[j] += nx * p; vz[j] += nz * p; if (r > 0.35) ev.push({ t, k: 'b', i, j, v: r, nx, nz });
    }
    for (let i = 0; i < n; i++) {
      if (!on[i]) continue;
      for (let s = 0; s < 6; s++) { const f = M.furos[s], dx = f.x - x[i], dz = f.z - z[i]; if (dx * dx + dz * dz < f.r * f.r) { on[i] = 0; ev.push({ t, k: 'c', i, f: s, x: x[i], z: z[i], vx: vx[i], vz: vz[i] }); vx[i] = vz[i] = 0; break; } }
      if (!on[i]) continue;
      for (let s = 0; s < 6; s++) { const a = M.tabelas[s], ho = a.az === a.bz, px = ho ? Math.min(a.bx, Math.max(a.ax, x[i])) : a.ax, pz = ho ? a.az : Math.min(a.bz, Math.max(a.az, z[i])), dx = x[i] - px, dz = z[i] - pz, d2 = dx * dx + dz * dz; if (d2 >= T2 || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, r = vx[i] * nx + vz[i] * nz; x[i] = px + nx * T; z[i] = pz + nz * T; if (r >= 0) continue; vx[i] -= nx * r * (1 + REST_T); vz[i] -= nz * r * (1 + REST_T); if (r < -0.35) ev.push({ t, k: 't', i, s, v: -r, x: px, z: pz, nx, nz }); }
    }
    let e = 0; for (let i = 0; i < n; i++) e += vx[i] * vx[i] + vz[i] * vz[i]; if (e > energia + 1e-9) cresceu++; energia = e;
    if (gravar && k % GRAVA === GRAVA - 1) foto();
  }
  if (gravar) foto(); const b = []; for (let i = 0; i < n; i++) b.push(on[i] ? [mil(x[i]), mil(z[i])] : null);
  return { dur: k * PASSO, Q, n, ev, b, cresceu };
}
// Position of ball i at simulation time s, into out[0..1].
export function noTempo(S, i, s, out) { const u = Math.max(0, s / PASSO / GRAVA), m = S.Q.length / S.n / 2 - 1, a = Math.min(m, Math.floor(u)), c = Math.min(m, a + 1), f = u - a > 1 ? 1 : u - a, p = (a * S.n + i) * 2, q = (c * S.n + i) * 2; out[0] = S.Q[p] + (S.Q[q] - S.Q[p]) * f; out[1] = S.Q[p + 1] + (S.Q[q + 1] - S.Q[p + 1]) * f; return out; }

// Rules. A pass is a shot with no speed. Returns the next state without its start time, plus who cleared the table and when.
export const feitas = (dono, b, k) => { let n = 0; for (let i = 1; i < b.length; i++) if (dono[i] === k && !b[i]) n++; return n; };
export const total = (dono, k) => { let n = 0; for (const d of dono) if (d === k) n++; return n; };
export function regra(M, dono, est, S, passou) {
  const b = S.b.map(p => p && [...p]), minha = S.ev.some(e => e.k === 'c' && dono[e.i] === est.v), branca = !b[0]; let venceu = null, quando = 0; const cont = {};
  for (let i = 1; i < b.length; i++) if (!est.b[i]) cont[dono[i]] = (cont[dono[i]] || 0) + 1;
  for (const e of S.ev) if (e.k === 'c' && e.i) { const d = dono[e.i]; cont[d] = (cont[d] || 0) + 1; if (venceu == null && cont[d] === total(dono, d)) { venceu = d; quando = e.t; } }
  if (branca) b[0] = lugarLivre(M, b, 0, M.Z * 0.62);
  return { est: { n: est.n + 1, b, v: minha && !branca && !passou ? est.v : (est.v + 1) % M.q, m: branca || (passou && est.m) ? 1 : 0, c: 0 }, venceu, quando, branca, minha };
}
// Aim: first thing the white meets along (dx, dz).
export function mirar(M, b, x, z, dx, dz) {
  let melhor = 60, bola = 0; for (let i = 1; i < b.length; i++) if (b[i]) { const px = b[i][0] / 1000 - x, pz = b[i][1] / 1000 - z, a = px * dx + pz * dz, c = px * px + pz * pz - a * a; if (a <= 0 || c >= 4 * RB * RB) continue; const d = a - Math.sqrt(4 * RB * RB - c); if (d < melhor) { melhor = Math.max(0, d); bola = i; } }
  const T2 = (RB + CAN) ** 2; for (let d = 0.02; d < melhor; d += 0.03) { const u = x + dx * d, v = z + dz * d; let bate = false; for (const f of M.furos) if ((f.x - u) ** 2 + (f.z - v) ** 2 < 0.2) bate = true; for (const a of M.tabelas) { const px = Math.min(a.bx, Math.max(a.ax, u)), pz = Math.min(a.bz, Math.max(a.az, v)); if ((u - px) ** 2 + (v - pz) ** 2 < T2) bate = true; } if (bate) { melhor = d; bola = 0; break; } }
  const g = { d: melhor, bola, x: x + dx * melhor, z: z + dz * melhor }; if (bola) { const nx = b[bola][0] / 1000 - g.x, nz = b[bola][1] / 1000 - g.z, l = Math.sqrt(nx * nx + nz * nz) || 1; g.nx = nx / l; g.nz = nz / l; g.cheio = g.nx * dx + g.nz * dz; } return g;
}
export const veloc = (f) => VMIN + (VMAX - VMIN) * f * (0.45 + 0.55 * f);
// Shots worth trying for player k, best first: [dx, dz, power]. The test robot simulates a few and keeps the best.
export function ideias(M, dono, est) {
  const L = [], [wx, wz] = est.b[0].map(de1000), k = est.v;
  for (let i = 1; i < est.b.length; i++) if (est.b[i] && dono[i] === k) { const x = est.b[i][0] / 1000, z = est.b[i][1] / 1000; for (const f of M.furos) {
    const ax = f.x - x, az = f.z - z, al = Math.hypot(ax, az), gx = x - ax / al * 2 * RB, gz = z - az / al * 2 * RB, dx = gx - wx, dz = gz - wz, dl = Math.hypot(dx, dz) || 1, corte = (dx * ax + dz * az) / dl / al; if (corte < 0.2) continue; const m = mirar(M, est.b, wx, wz, dx / dl, dz / dl);
    L.push([(m.bola === i ? 0 : 6) + (al + dl * 0.5) / corte / corte * 0.2, dx / dl, dz / dl, Math.min(1, 0.32 + (al + dl) * 0.035 / corte)]);
  } }
  L.sort((a, b) => a[0] - b[0]); if (!L.length) { const i = est.b.findIndex((p, i) => i && p && dono[i] === k), p = est.b[i] || [0, 0], x = p[0] / 1000 - wx, z = p[1] / 1000 - wz, l = Math.hypot(x, z) || 1; L.push([9, x / l, z / l, 0.7]); } return L.map(l => l.slice(1));
}
