// basquete-regra.js: hoop, throw, flight, score and computer of the basketball game. Pure: no screen, no clock, no network.
// A throw is three whole numbers [ms, aim, strength]. The flight, the bounces and the points are worked out from them, the same on every phone.
// Everybody throws from the same spot in here (0, MAO, 0); the scene moves the start of the others' balls to where they stand.
const cl = (v, a, b) => Math.min(b, Math.max(a, v)), quase = (v) => Math.round(v * 1e6) / 1e6; // sin and log may differ in the last digit between browsers

export const BOLA = 0.46, ARO = 0.925, TUBO = 0.13;          // radius of the ball; of the hoop, up to the middle of its tube; of the tube
export const MAO = 2.45, ARO_Y = 5.1, ARO_Z = -7;        // where the ball leaves; middle of the hoop at rest
export const TAB = { z: ARO_Z - 1.35, larg: 1.75, baixo: -0.42, alto: 2.15, r: 0.17 }; // board: middle of its thickness, half width, bottom and top measured from the hoop
export const PASSO = 1 / 120, VOO = 0.86;                // seconds: one step of a stored flight; from the hand to the hoop
export const RECARGA = 250, QUENTE = 3;                  // ms until the next ball; baskets in a row that light the ball
const G = 33, REDE = 1.5, MAXIMO = 3.4;                  // gravity; length of the net; longest flight, s

// ---------------------------------------------------------------- hoop
/** Moments of the match, ms: the hoop starts to walk, starts to dash from place to place, everything counts double. */
export const marcos = (D) => ({ anda: D / 3, sobe: D * 2 / 3, dobro: Math.max(D * 0.5, D - 10000) });
const LADO = 1.65, W1 = 2 * Math.PI / 5.2;
const PONTOS = [[0.95, 0.5], [-0.85, 0.85], [0.75, 0.05], [1.6, 0.75], [-0.3, 0.35], [-1.6, 0.8], [0.5, 0]]; // last third: it stands still at each of these, then dashes to the next. x, height
export const PARA = 1650, CORRE = 430, AVISA = 260; // ms standing, dashing, and crouching before the dash
const passeio = (a) => LADO * Math.min(1, a / 1800) * Math.sin(a / 1000 * W1);
/** Middle of the hoop at `t` ms of a match of D ms: writes x, y in o; o[2] = 0..1 how much it crouches for the next dash. */
export function cesta(t, D, o = [0, 0]) {
  const m = marcos(D), a = Math.min(t, D) - m.anda, b = Math.min(t, D) - m.sobe; o[0] = 0; o[1] = ARO_Y; o[2] = 0; // it stops with the clock
  if (b <= 0) { if (a > 0) o[0] = quase(passeio(a)); return o; }
  const ciclo = PARA + CORRE, n = Math.floor(b / ciclo), r = b - n * ciclo, de = n ? PONTOS[(n - 1) % PONTOS.length] : [passeio(m.sobe - m.anda), 0], ate = PONTOS[n % PONTOS.length], u = cl(r / CORRE, 0, 1), k = u * u * (3 - 2 * u);
  o[0] = quase(de[0] + (ate[0] - de[0]) * k); o[1] = ARO_Y + quase(de[1] + (ate[1] - de[1]) * k); o[2] = t < D ? cl((r - ciclo + AVISA) / AVISA, 0, 1) : 0; return o;
}

// ---------------------------------------------------------------- gesture
const FRACO = 0.16, JANELA = 80; // px per ms on a screen 852 high; ms of movement that count
export const RITMO = 1.5;         // a comfortable flick, same unit
/** pts = [[ms, x, y]...] of one finger, the last one is the release. Returns {dir: angle from straight up, v: speed} or null when it was not a throw. */
export function gesto(pts, altura = 852) {
  let n = pts.length; if (n < 2) return null; const esc = 852 / altura, [, x1, y1] = pts[n - 1], [, , y0] = pts[0], sobe = (y0 - y1) * esc;
  while (n > 2 && Math.hypot(pts[n - 2][1] - x1, pts[n - 2][2] - y1) * esc < 5) n--; const t1 = pts[n - 1][0]; // a finger that stops before leaving: the movement ended when it stopped
  // Speed: the best stretch of the last moments of movement, so a finger that brakes does not lose the throw.
  let v = 0, dx = 0, dy = 0; for (let i = n - 1; i >= 0 && t1 - pts[i][0] <= JANELA + 90; i--) for (let j = i - 1; j >= 0 && pts[i][0] - pts[j][0] <= JANELA; j--) {
    const dt = pts[i][0] - pts[j][0]; if (dt < 12) continue; const a = (pts[i][1] - pts[j][1]) * esc, b = (pts[j][2] - pts[i][2]) * esc, q = Math.hypot(a, b) / Math.max(dt, 24) * (b > 0 ? 1 : 0); if (q > v) { v = q; dx = a / dt; dy = b / dt; }
  }
  if (sobe < 22 && (v < 0.5 || sobe < 8)) return null; if (v < FRACO) { if (sobe < 45) return null; v = FRACO; }
  // Direction: a third the end of the movement, the rest the line of the last quarter of a second, which forgives a thumb that draws a curve.
  let c = 0; while (c < n - 2 && t1 - pts[c][0] > 260) c++; const ax = (x1 - pts[c][1]) * esc, ay = Math.max(1, (pts[c][2] - y1) * esc), l = Math.hypot(ax, ay) || 1, m = Math.hypot(dx, dy); if (!m) { dx = ax; dy = ay; } const w = m || l, ux = dx / w * 0.3 + ax / l * 0.7, uy = dy / w * 0.3 + ay / l * 0.7;
  return { dir: Math.atan2(ux, Math.max(0.05, uy)), v };
}
/** What each thumb means. A flick that starts beside the ball may point at the hoop from where the finger is, or run beside the line from the ball to the hoop.
 *  Both are honest; the habit of the person decides, and either way a degree of error costs the same from any starting point.
 *  g = { dir, sx, sy } start of the finger; t = { bx, by, hx, hy, ppu, cx } ball, hoop, pixels per unit at the hoop, middle of the screen. Returns the aim, world x. */
export const criarHabito = () => { let s = 0; return (g, t) => {
  const e = (x, y) => cl(g.dir - Math.atan2(t.hx - x, Math.max(80, y - t.hy)), -1.2, 1.2), dedo = e(g.sx, Math.max(g.sy, t.by)), bola = e(t.bx, t.by); s = s * 0.85 + Math.abs(bola) - Math.abs(dedo);
  return (t.hx - t.cx + Math.tan(s >= 0 ? dedo : bola) * (t.by - t.hy)) / t.ppu;
}; };
/** The pace each person finds natural: starts at RITMO (or at what it was in the last match) and follows the first throws, slower and slower. Dragging teaches nothing. */
export const criarPulso = (de = RITMO) => { let c = Math.log(cl(de, 0.6, 3.5)), n = 0; return { get v() { return Math.exp(c); }, ouve(v) { if (v < 0.5) return; n++; c = cl(c + (Math.log(v) - c) * Math.max(0.05, 0.6 / (n + 1)), Math.log(0.6), Math.log(3.5)); } }; };
/** Aim in thousandths. */
export const mira = (x) => Math.round(cl(x, -6, 6) * 1000);
/** Speed against the natural pace -> how far beyond (+) or short of (-) the hoop, in thousandths. The slowest drag still reaches the front of the hoop. */
export const forca = (v, pulso) => { const e = Math.log(v / pulso), d = Math.max(0, Math.abs(e) - 0.05); return Math.round((e < 0 ? -Math.min(0.85, 1.2 * d / (1 + 0.6 * d)) : Math.min(2.6, 1.5 * d)) * 1000); };

// ---------------------------------------------------------------- flight
// Help, the same for everybody at every moment: an error up to PERTO is left alone, the rest is pulled back to the edge of the hoop, where the bounce decides.
const PERTO = 0.55, LONGE = 1.4, RESTO = 0.15, BALANCO = 3.6;
const ajuda = (e) => { const a = Math.abs(e); return Math.sign(e) * (a < PERTO ? a : a < LONGE ? PERTO + (a - PERTO) * RESTO : a - (LONGE - PERTO) * (1 - RESTO)); };
export const FIRME = 650; // ms after a throw until the next ball is steady
/** Swing of a new ball, `pausa` ms after the throw before (made at ms `tq`): -1..1, to the side, dying away. The scene draws exactly this and the ball leaves with it. */
export const balanco = (pausa, tq) => (pausa >= FIRME ? 0 : (tq & 1 ? 1 : -1) * (1 - pausa / FIRME) ** 0.8 * Math.cos((pausa - 270) / 320 * Math.PI) * cl((pausa - 60) / 40, 0, 1));
const CARONA = 0.4; // share of the hoop's walk during the flight that the throw follows by itself
const TIPOS = { aro: 1, tabela: 2, cesta: 3, chao: 4 };
export { TIPOS };
/** Flies one throw. Returns { n, p: xyz per PASSO, ev: [[ms after the throw, kind, strength, x, y, z]], caiu: ms or 0, limpo, fim: ms when it was decided, morre: ms of the last sample } */
export function voa([t0, mx, mf], D, sai = 0) { // sai: swing of the ball when it left, -1..1
  const c0 = cesta(t0, D), c1 = cesta(t0 + VOO * 1000, D), T = VOO;
  let ex = mx / 1000 + CARONA * (c1[0] - c0[0]) - c1[0], ez = mf / 1000, ey = (c0[1] - c1[1]) * (1 - CARONA) * 0.6;
 ex = ajuda(ex) + quase(sai) * BALANCO; ez = ajuda(ez);
  const X = c1[0] + ex, Y = c1[1] + ey, Z = ARO_Z - ez; let x = 0, y = MAO, z = 0, vx = X / T, vy = (Y - MAO) / T + G * T / 2, vz = Z / T;
  const p = [x, y, z], ev = [], SUB = 2, h = PASSO / SUB, c = [0, 0], d = [0, 0]; let caiu = 0, limpo = true, fim = 0, n = 1, mudoAro = -1, mudoTab = -1, quiques = 0; cesta(t0, D, c);
  for (let s = 0; n * PASSO < MAXIMO; n++) {
    for (let q = 0; q < SUB; q++) {
      s += h; const ms = t0 + s * 1000; cesta(ms, D, d); const cvx = (d[0] - c[0]) / h, cvy = (d[1] - c[1]) / h, antes = y - c[1]; c[0] = d[0]; c[1] = d[1];
      vy -= G * h; x += vx * h; y += vy * h; z += vz * h; let rx = x - c[0], ry = y - c[1], rz = z - ARO_Z, r = Math.hypot(rx, rz);
      if (caiu) {
        if (ry < 0.05 && ry > -REDE - 0.2) { // inside the net: it slows the ball and brings it to the middle
          const f = Math.exp(-7 * h); vx = cvx + (vx - cvx) * f; vz *= f; if (vy < -5) vy += (-5 - vy) * Math.min(1, 16 * h);
          const max = Math.max(0.04, (ARO - TUBO - BOLA) * (1 + ry / REDE)); if (r > max) { x = c[0] + rx / r * max; z = ARO_Z + rz / r * max; const vr = ((vx - cvx) * rx + vz * rz) / r; if (vr > 0) { vx -= rx / r * vr * 1.3; vz -= rz / r * vr * 1.3; } }
        }
      } else if (!fim || ry > -1.2) {
        // hoop: nearest point of the ring
        if (r > 1e-6) { let nx = rx - rx / r * ARO, ny = ry, nz = rz - rz / r * ARO; const l = Math.hypot(nx, ny, nz); if (l < BOLA + TUBO) { nx /= l; ny /= l; nz /= l; const o = BOLA + TUBO - l, ux = vx - cvx, uy = vy - cvy, vn = ux * nx + uy * ny + vz * nz; x += nx * o; y += ny * o; z += nz * o; limpo = false;
          if (vn < 0) { const e = 1 + 0.52; vx -= vn * nx * e; vy -= vn * ny * e; vz -= vn * nz * e; vx = cvx + (vx - cvx) * 0.97; vz *= 0.97; if (vn < -0.8 && s > mudoAro) { ev.push([Math.round(s * 1000), TIPOS.aro, -vn, x - nx * BOLA, y - ny * BOLA, z - nz * BOLA]); mudoAro = s + 0.05; } } rx = x - c[0]; ry = y - c[1]; rz = z - ARO_Z; r = Math.hypot(rx, rz); } }
        // board: a box with round edges that walks with the hoop
        { const bx = cl(rx, -TAB.larg + TAB.r, TAB.larg - TAB.r), by = cl(ry, TAB.baixo + TAB.r, TAB.alto - TAB.r), bz = TAB.z; let nx = rx - bx, ny = ry - by, nz = z - bz; const l = Math.hypot(nx, ny, nz); if (l < BOLA + TAB.r && l > 1e-6) { nx /= l; ny /= l; nz /= l; const o = BOLA + TAB.r - l, vn = (vx - cvx) * nx + (vy - cvy) * ny + vz * nz; x += nx * o; y += ny * o; z += nz * o; limpo = false;
          if (vn < 0) { const e = 1 + 0.5; vx -= vn * nx * e; vy -= vn * ny * e; vz -= vn * nz * e; if (nz > 0.5) vz = Math.max(vz, 1.1); if (vn < -0.8 && s > mudoTab) { ev.push([Math.round(s * 1000), TIPOS.tabela, -vn, x - nx * BOLA, y - ny * BOLA, z - nz * BOLA]); mudoTab = s + 0.05; } } rx = x - c[0]; ry = y - c[1]; rz = z - ARO_Z; r = Math.hypot(rx, rz); } }
        if (antes > 0 && ry <= 0 && r < ARO - 0.02 && !fim) { caiu = fim = Math.round(s * 1000); ev.push([caiu, TIPOS.cesta, -vy, x, y, z]); }
        else if (!fim && ry < -0.75 && vy < 0) fim = Math.round(s * 1000);
      }
      if (y < BOLA && vy < 0 && Math.abs(x) < 3.5 && z > -10.4 && z < 2.4 && y > -0.2) { y = BOLA; if (-vy > 1.5) { ev.push([Math.round(s * 1000), TIPOS.chao, -vy, x, 0, z]); quiques++; } vy *= -0.62; vx *= 0.9; vz *= 0.9; }
    }
    p.push(x, y, z); if (fim && (s * 1000 > fim + 1500 || y < -4 || quiques > 2)) { n++; break; }
  }
  if (!fim) fim = Math.round((n - 1) * PASSO * 1000);
  return { t0, n: p.length / 3, p: Float32Array.from(p), ev, caiu, limpo: !!caiu && limpo, fim, morre: Math.round((p.length / 3 - 1) * PASSO * 1000) };
}

// ---------------------------------------------------------------- score
/** All the throws of one person, in order of time. The time is the name of a throw: the same set gives the same points, in any order of arrival. */
export function criarJogador(D) {
  const L = [], voos = new Map(), m = marcos(D); let feitos = [], sujo = false; // voos: flights already worked out, by time
  function conta() { // plays the throws again in order
    sujo = false; feitos = []; let seq = 0; const espera = [], fecha = (ate) => { espera.sort((a, b) => a.em - b.em || a.t - b.t); while (espera.length && espera[0].em <= ate) { const e = espera.shift(); seq = e.v.caiu ? seq + 1 : 0; e.seq = seq; } };
    L.forEach((a, i) => {
      fecha(a[0]); const tq = i ? L[i - 1][0] : -1e5, sai = balanco(a[0] - tq, tq); let v = voos.get(a[0]); if (!v || v.sai !== sai) { v = voa(a, D, sai); v.sai = sai; voos.set(a[0], v); }
      const quente = seq >= QUENTE, dobro = a[0] + v.caiu >= m.dobro, e = { i, t: a[0], v, em: a[0] + v.fim, quente, dobro, pts: v.caiu ? ((v.limpo ? 3 : 2) + (quente ? 1 : 0)) * (dobro ? 2 : 1) : 0, extra: 0, seq: 0 }; feitos.push(e); espera.push(e);
    }); fecha(Infinity);
  }
  const J = {
    lista: L, get feitos() { if (sujo) conta(); return feitos; }, get ultimo() { return L.length ? L.at(-1)[0] : -1e9; },
    /** Takes a throw if it is well formed, in time and not on top of another one. */
    poe(a) {
      if (!Array.isArray(a) || a.length !== 3 || !a.every(Number.isInteger) || a[0] < 0 || a[0] > D || Math.abs(a[1]) > 6000 || Math.abs(a[2]) > 2600) return false; let i = L.length; while (i && L[i - 1][0] > a[0]) i--;
      if ((i && a[0] - L[i - 1][0] < RECARGA - 10) || (i < L.length && L[i][0] - a[0] < RECARGA - 10)) return false; L.splice(i, 0, a.slice()); sujo = true; return true;
    },
    /** Points of what has already fallen at `t`. */
    pontos(t = Infinity) { let s = 0; for (const e of J.feitos) if (e.em <= t) s += e.pts + e.extra; return s; },
    /** Baskets in a row at `t`. */
    sequencia(t) { let q = 0, em = -1; for (const e of J.feitos) if (e.em <= t && e.em >= em) { em = e.em; q = e.seq; } return q; },
  };
  return J;
}

/** The last seconds are the comeback: a basket of somebody who is behind at that moment is worth more, the further behind the more. It fades as they catch up, so nobody gains by waiting behind.
 *  Js = the throws of everybody, in the same order on every phone. Writes `extra` in each basket. */
export const ganho = (atras) => (atras > 0 ? Math.min(9, Math.ceil(atras / 3.5)) : 0);
export function virada(Js) {
  const T = Js.map(() => 0), todos = Js.flatMap((J, k) => J.feitos.filter(e => e.pts).map(e => [e, k])).sort((a, b) => a[0].em - b[0].em || a[1] - b[1]);
  for (const [e, k] of todos) { e.extra = e.dobro ? ganho(Math.max(...T) - T[k]) : 0; T[k] += e.pts + e.extra; } return T;
}

// ---------------------------------------------------------------- computer
const gauss = (R) => { let s = 0; for (let i = 0; i < 6; i++) s += R(); return (s - 3) * 1.41; };
/** One decision, called about 8 times a second. mem = its own memory. Returns null or { x: world aim, v: speed } in the units of a finger. */
export function pensa(t, D, h, mem, R = Math.random) {
  mem.em ??= 500 + R() * 500; if (t < mem.em) return null; const c = [0, 0], atras = 300 - 140 * h; cesta(t - atras, D, c); const d = cesta(t, D), rumo = (d[0] - c[0]) / atras * 1000;
  mem.dia ??= gauss(R); const e = cl(1.25 - 0.4 * h - mem.dia * 0.3, 0.45, 2); mem.em = t + (1200 - 230 * h - mem.dia * 70) * (0.8 + R() * 0.45); // dia: some days everything goes in, others nothing
  mem.vies = (mem.vies ?? gauss(R)) * 0.8 + gauss(R) * 0.5; // errors come in waves, like a person's
  return { x: c[0] + rumo * (0.05 + 0.2 * h) + (gauss(R) * 0.6 + mem.vies * 0.35) * e, v: RITMO * Math.exp((gauss(R) * 0.3 + mem.vies * 0.05) * e) };
}
