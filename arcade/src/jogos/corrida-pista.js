// corrida-pista.js: the circuits and the driving, numbers only (no three.js), so node can test them.
// Every circuit is a figure eight: it turns as much to one side as to the other, so parallel lanes have the same length.
// The race itself runs on the centre line (distance `S`), the lane is only a sideways shift: nobody is favoured, not even in one curve.
export const VOLTAS = 3, LARGADA = -3.2, FIS = { vm: 17, ac: 15, freio: 22, ader: 15, perde: 4, g: 20, turbo: 20, volta: 1400 };
// Corners [x, z, radius]. `pulo`: the straight (corner index -> next) that jumps over the other one. `reta`: straight with the gate.
export const CIRCUITOS = [
  { nome: 'oito', p: [[15, -12, 15], [15, -33, 6.2], [-14, -33, 9.5], [-14, -12, 13], [14, 12, 15], [14, 32, 9.5], [-15, 32, 6.2], [-15, 12, 13]], pulo: 3, reta: 7 },
  { nome: 'rim', p: [[14, -11, 11], [15, -34, 5.4], [0, -23, 8], [-15, -34, 5.4], [-14, -11, 11], [15, 12, 13], [15, 33, 8.5], [-14, 33, 8.5], [-14, 12, 13]], pulo: 8, reta: 4 },
  { nome: 'cruz', p: [[23, 0, 9], [23, -30, 11.4], [0, -30, 11.4], [0, 30, 6], [-22, 30, 7.5], [-22, 0, 12]], pulo: 2, reta: 5 },
];
const mod = (a, n) => ((a % n) + n) % n, lim = (v, a, b) => Math.max(a, Math.min(b, v)), suave = (t) => { t = lim(t, 0, 1); return t * t * (3 - 2 * t); };
function borra(a, n, sig, ds) { // circular gaussian
  const r = Math.ceil(sig * 3 / ds), w = []; let t = 0; for (let i = -r; i <= r; i++) { const g = Math.exp(-0.5 * (i * ds / sig) ** 2); w.push(g); t += g; }
  const o = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let k = -r; k <= r; k++) s += a[mod(i + k, n)] * w[k + r]; o[i] = s / t; } return o;
}
export function criarPista(id, q) {
  const c = CIRCUITOS[id], n = c.p.length, P = c.p.map(([x, z, r]) => ({ x, z, r })), pts = [], ini = [];
  for (let i = 0; i < n; i++) { // round every corner with a real arc
    const a = P[mod(i - 1, n)], b = P[i], d = P[(i + 1) % n], u = [a.x - b.x, a.z - b.z], v = [d.x - b.x, d.z - b.z], lu = Math.hypot(...u), lv = Math.hypot(...v); u[0] /= lu; u[1] /= lu; v[0] /= lv; v[1] /= lv;
    const an = Math.acos(lim(u[0] * v[0] + u[1] * v[1], -1, 1)), t = b.r / Math.tan(an / 2), bi = [u[0] + v[0], u[1] + v[1]], lb = Math.hypot(...bi), h = b.r / Math.sin(an / 2), C = [b.x + bi[0] / lb * h, b.z + bi[1] / lb * h], A0 = Math.atan2(b.z + u[1] * t - C[1], b.x + u[0] * t - C[0]), A1 = Math.atan2(b.z + v[1] * t - C[1], b.x + v[0] * t - C[0]), da = Math.atan2(Math.sin(A1 - A0), Math.cos(A1 - A0)), m = Math.ceil(Math.abs(da) * b.r / 0.1); b.t = t; b.lv = lv;
    for (let k = 0; k <= m; k++) { const g = A0 + da * k / m; pts.push([C[0] + Math.cos(g) * b.r, C[1] + Math.sin(g) * b.r]); } ini.push(pts.length - 1);
  }
  for (let i = 0; i < n; i++) { const f = P[i].lv - P[i].t - P[(i + 1) % n].t; if (f < 0) throw new Error(`${c.nome}: canto ${i} não cabe (${f.toFixed(1)})`); }
  // even steps from the middle of the gate straight
  const g0 = ini[c.reta], prox = pts[(g0 + 1) % pts.length], largo = Math.hypot(prox[0] - pts[g0][0], prox[1] - pts[g0][1]), fx = lim(5 / largo, 0, 0.4), S0 = [pts[g0][0] + (prox[0] - pts[g0][0]) * fx, pts[g0][1] + (prox[1] - pts[g0][1]) * fx], roda = [S0, ...pts.slice(g0 + 1), ...pts.slice(0, g0 + 1), S0], ac = [0]; for (let i = 1; i < roda.length; i++) ac.push(ac[i - 1] + Math.hypot(roda[i][0] - roda[i - 1][0], roda[i][1] - roda[i - 1][1]));
  const T = ac.at(-1), N = Math.round(T / 0.4), ds0 = T / N; let X = new Float64Array(N), Z = new Float64Array(N); for (let i = 0, j = 0; i < N; i++) { const s = i * ds0; while (ac[j + 1] < s) j++; const u = (s - ac[j]) / (ac[j + 1] - ac[j] || 1); X[i] = roda[j][0] + (roda[j + 1][0] - roda[j][0]) * u; Z[i] = roda[j][1] + (roda[j + 1][1] - roda[j][1]) * u; }
  X = borra(X, N, 1.1, ds0); Z = borra(Z, N, 1.1, ds0); let L = 0; for (let i = 0; i < N; i++) L += Math.hypot(X[(i + 1) % N] - X[i], Z[(i + 1) % N] - Z[i]); const ds = L / N;
  const A = new Float64Array(N); let ant = null; for (let i = 0; i < N; i++) { let a = Math.atan2(X[(i + 1) % N] - X[mod(i - 1, N)], Z[(i + 1) % N] - Z[mod(i - 1, N)]); if (ant != null) a = ant + Math.atan2(Math.sin(a - ant), Math.cos(a - ant)); A[i] = ant = a; }
  let K = new Float64Array(N); for (let i = 0; i < N; i++) { const d = A[(i + 1) % N] - A[mod(i - 1, N)]; K[i] = Math.atan2(Math.sin(d), Math.cos(d)) / (2 * ds); } K = borra(K, N, 0.7, ds); // > 0 turns to the left
  // the jump: where the straight `pulo` meets the other branch
  const perto = (x, z, a) => { let m = 0, b = 1e9; for (let i = 0; i < N; i++) { if (Math.cos(A[i] - a) < 0.9) continue; const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < b) { b = d; m = i; } } return m; }, mid = (i) => { const a = P[i], b = P[(i + 1) % n]; return perto((a.x + b.x) / 2, (a.z + b.z) / 2, Math.atan2(b.x - a.x, b.z - a.z)); };
  let m = mid(c.pulo), cr = m, best = 1e9; for (let e = -60; e <= 60; e++) { const i = mod(m + e, N); for (let j = 0; j < N; j++) { const dd = Math.min(mod(i - j, N), mod(j - i, N)); if (dd < 40) continue; const d = Math.hypot(X[i] - X[j], Z[i] - Z[j]); if (d < best) { best = d; cr = i; } } }
  const meio = cr * ds, vao = 3.4 + q * 0.62, lipe = meio - vao, pouso = meio + vao * 0.92, ALT = 2.7, RAMPA = 13, DESCE = 17, zona = [lipe, pouso];
  const rel = (s, a) => { let d = mod(s - a, L); return d > L / 2 ? d - L : d; };
  const Y = new Float64Array(N); for (let i = 0; i < N; i++) { const s = i * ds, r = rel(s, lipe), p = rel(s, pouso); let y = 0; if (r <= 0 && r > -RAMPA) y = ALT * ((r + RAMPA) / RAMPA) ** 2; else if (r > 0 && p < 0) y = ALT * 0.8; else if (p >= 0 && p < DESCE) y = ALT * 0.8 * (1 - suave(p / DESCE)); Y[i] = y; }
  // gentle hills everywhere else, zero at the gate and at the jump
  const onda = new Float64Array(N); for (let i = 0; i < N; i++) { const s = i * ds, livre = Math.min(suave((Math.abs(rel(s, 0)) - 9) / 9), suave((Math.abs(rel(s, meio)) - 24) / 8)); onda[i] = 0.75 * (0.5 - 0.5 * Math.cos(s / L * 6.2832 * 6)) * livre; } for (let i = 0; i < N; i++) Y[i] += onda[i];
  const B = borra(K.map(k => lim(k * 1.5, -0.2, 0.2)), N, 2.4, ds), LIMV = K.map(k => Math.sqrt(FIS.ader / Math.max(1e-4, Math.abs(k)))), AC = (() => { const u = new Float64Array(N); let e = 0; for (let i = 0; i < N; i++) e += Math.atan2(Math.sin(A[(i + 1) % N] - A[i]), Math.cos(A[(i + 1) % N] - A[i])); if (Math.abs(e) > 0.05) throw new Error(c.nome + ': não é um oito'); for (let i = 0; i < N; i++) u[i] = A[i]; return borra(u, N, 8.5, ds); })();
  const arr = (V) => (s) => { const f = mod(s, L) / ds, i = Math.floor(f) % N, u = f - Math.floor(f); return V[i] + (V[(i + 1) % N] - V[i]) * u; };
  const x = arr(X), z = arr(Z), alt = arr(Y), ang = arr(A), curva = arr(K), inclina = arr(B), limite = arr(LIMV), camA = arr(AC), camX = arr(borra(X, N, 1.6, ds)), camZ = arr(borra(Z, N, 1.6, ds)), camY = arr(borra(Y, N, 5, ds));
  const noVao = (s) => rel(s, lipe) > 0 && rel(s, pouso) < 0, passou = (a, b, p) => { const u = rel(b, p), v = rel(a, p); return v < 0 && u >= 0 && u < 5; };
  // curves worth a colour: grau 1 = ease off a little, 2 = brake
  const curvas = []; for (let i = 0; i < N; i++) if (LIMV[i] < 15.6) { const o = curvas.at(-1); if (o && i - o.b < 5 / ds && Math.sign(K[o.b]) === Math.sign(K[i])) { o.b = i; o.min = Math.min(o.min, LIMV[i]); } else curvas.push({ a: i, b: i, min: LIMV[i] }); }
  for (const o of curvas) { o.lado = Math.sign(K[o.a]); o.a *= ds; o.b *= ds; o.grau = o.min < 11.2 ? 2 : 1; } 
  const curvasOk = curvas.filter(o => o.b - o.a > 2);
  return { id, nome: c.nome, q, L, N, ds, X, Z, Y, x, z, alt, ang, curva, inclina, limite, camA, camX, camZ, camY, lipe, pouso, meio, zona, pad: lipe - 7.5, padF: lipe - 3.3, noVao, passou, rel, curvas: curvasOk, ALT, cruza: best, mod: (s) => mod(s, L), total: L * VOLTAS };
}

// One step of driving. o = { S, v, y, vy, ar, calor, ev } ; ev collects 'turbo' 'pulo' 'pouso' 'volta' 'fora' for sound and effects.
export function anda(o, segura, h, P, solto = false) {
  const F = FIS, ult = o.S >= P.L * (VOLTAS - 1), vm = F.vm * (ult ? 1.08 : 1), s0 = P.mod(o.S);
  if (!o.ar) { if (segura) o.v = o.v > vm ? Math.max(vm, o.v - 5 * h) : Math.min(vm, o.v + F.ac * (1 - 0.8 * o.v / vm) * h); else o.v = Math.max(0, o.v - (o.v > vm ? 1.3 : 1) * F.freio * h); }
  const S0 = o.S; o.S += o.v * h; const s = P.mod(o.S), chao = P.alt(s);
  if (S0 > 0 && Math.floor(o.S / P.L) > Math.floor(S0 / P.L)) o.ev.push('volta');
  if (!o.ar && P.passou(s0, s, P.pad) && o.v > 0) { o.v = Math.max(o.v, F.turbo * (ult ? 1.05 : 1)); o.ev.push('turbo'); }
  if (o.ar) { if (o.v > vm) o.v = Math.max(vm, o.v - 5 * h); o.vy -= F.g * h; o.y += o.vy * h; if (!P.noVao(s) && o.y <= chao && o.vy < 0) { o.ar = false; o.y = chao; o.ev.push('pouso'); o.queda = -o.vy; } else if (P.noVao(s)) o.y = Math.max(o.y, P.ALT * 0.8 + 0.05); }
  else if (P.passou(s0, s, P.lipe)) { o.ar = true; o.y = P.ALT; o.vy = Math.max(o.v * 0.36, F.g * (P.pouso - P.lipe + 1.2) / Math.max(4, o.v) / 2); if (o.v < 6) o.v = 6; o.ev.push('pulo'); } else o.y = chao;
  const r = o.ar ? 0 : (o.v / P.limite(s)) ** 2; o.r = r; o.calor = Math.max(0, o.calor + (r > 1 ? (r - 1) * F.perde : -2.4) * h); if (o.calor >= 1 && !solto) { o.ev.push('fora'); } else if (o.calor > 0.95) o.calor = 0.95;
}
// Fastest safe speed right now so that every curve ahead can still be taken (margin 1 = the exact limit).
export function podeIr(o, P, margem = 1, reacao = 0) { let v = 99, d = -reacao * o.v; for (let e = 0; e < 26; e += 0.7) { const l = P.limite(o.S + e) * margem; v = Math.min(v, Math.sqrt(l * l + 2 * FIS.freio * Math.max(0, d))); if (!P.noVao(o.S + e)) d += 0.7; } return v; }
