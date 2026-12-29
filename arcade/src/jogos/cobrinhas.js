// cobrinhas.js: snakes on pillows. Time runs in steps of the room clock: at step n every head stands on one cell.
// Each phone rules its own snake: it fixes ("comete") one move per step and tells the others the cell, the moves behind it and the turns already
// asked for. Others are predicted straight ahead; a late turn bends the drawn body in ~0.1 s instead of jumping.
// Score = fruit owned (earliest step owns it) - fruit lost in crashes. Both are sets that only grow, so every phone ends with the same number.
import { WHO, V } from '../kit.js';
import { campo, corpo, frutas, contas, marcador, CORES, MAXCEL, ANEIS } from './cobrinhas-cena.js';
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0], O = 16, NP = 2048; // directions: up, right, down, left. O: room for steps before 0
const COMETE = 0.4, NASCE = 4, VOLTA = 2000, SONO = 2600; // a turn still counts for the current move until 0.4 of it; body at birth; ms away; ms of silence before a snake dozes off
// Every group has its own field, number of fruit and pace. Starts: [x, z, direction]; negative x or z count from the other side.
const MESA = {
  2: { W: 8, H: 14, passo: 240, fim: 195, frutas: 3, extra: 4, inicio: [[1, -6, 0], [-2, 5, 2]] },
  3: { W: 9, H: 16, passo: 232, fim: 190, frutas: 4, extra: 5, inicio: [[1, -6, 0], [-2, -6, 0], [4, 5, 2]] },
  4: { W: 10, H: 18, passo: 226, fim: 185, frutas: 5, extra: 6, inicio: [[1, -7, 0], [-2, 6, 2], [-5, -2, 3], [4, 1, 1]] },
};
const int = Number.isInteger;

export async function criar(ctx) {
  const { THREE, arena, eu, joga, jogadores, q, som, vibra } = ctx, { W, H, passo: P1, fim: P2, frutas: NF, extra: NE, inicio } = MESA[q] || MESA[4], CEL = W * H, dur = ctx.duracao, reta = dur - Math.min(15000, dur * 0.4);
  const passoEm = (f) => (f < reta ? f / P1 : reta / P1 + (f - reta) / P2), xis = (c) => c % W, ze = (c) => (c / W) | 0, wx = (x) => x - W / 2 + 0.5, wz = (z) => z - H / 2 + 0.5;
  const palco = arena.palcoDeJogo(), G = palco.grupo, chao = campo(THREE, G, W, H), fr = frutas(THREE, G, 30), jelly = contas(THREE, G, W, H), R = Math.random;
  const cantos = []; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const y of [-0.3, 0.5]) cantos.push(V(a * (W / 2 + 0.8), y, b * (H / 2 + 0.8))); palco.camera({ pontos: cantos, el: 64, faixa: [0.14, 0.92], margem: 0.985 });
  // The shadow box follows the field.
  const luz = palco.luz, sc = luz.shadow.camera, antes = [sc.left, sc.right, sc.top, sc.bottom]; { const z = luz.position.clone().normalize(), x = V(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x); let a = 0, b = 0; for (const c of cantos) { a = Math.max(a, Math.abs(c.dot(x))); b = Math.max(b, Math.abs(c.dot(y))); } sc.left = -a; sc.right = a; sc.top = b + 0.5; sc.bottom = -b - 0.5; sc.updateProjectionMatrix(); }

  // ---------------------------------------------------------------- snakes
  const cobras = jogadores.map((c, k) => { const [a, b, d] = inicio[k], x = a < 0 ? W + a : a, z = b < 0 ? H + b : b; const s = { k, i: c.i, w: c.w, X: new Int16Array(NP), Z: new Int16Array(NP), D: new Int8Array(NP), nasc: -NASCE, n: 0, fila: [], morta: false, morreu: 0, seq: -1, visto: 0, comeu: 0, perdeu: 0, tam: NASCE, L: 0.3, esc: 0, ve: 0, dv: d, ang: 0, offX: new Float32Array(MAXCEL * ANEIS + 8), offZ: new Float32Array(MAXCEL * ANEIS + 8), bojo: new Float32Array(10).fill(-99), nb: 0, voo: -1, hx: 0, hz: 0, pop: false, ini: 0.15 * k, corpo: corpo(THREE, G, c.w), b: palco.mascote(c.w, 0.01) }; for (let i = -NASCE - 1; i <= 0; i++) { s.D[i + O] = d; s.X[i + O] = x + DX[d] * i; s.Z[i + O] = z + DZ[d] * i; } return s; });
  const daqui = (i) => cobras.find(s => s.i === i), me = joga ? daqui(eu) : null; let uAgora = 0;
  function prever(s, ate) { ate = Math.min(ate, s.n + 9, NP - O - 2); let d = s.D[s.n - 1 + O]; for (let k = s.n; k < ate; k++) { for (const t of s.fila) if (t[0] === k) d = t[1]; s.D[k + O] = d; s.X[k + 1 + O] = s.X[k + O] + DX[d]; s.Z[k + 1 + O] = s.Z[k + O] + DZ[d]; } }
  // Drawn place at `dist` cells behind the head: a B-spline over the cell centres, so corners are round and the turn starts early.
  let px = 0, pz = 0; const limX = W / 2 - 0.34, limZ = H / 2 - 0.34;
  function lugar(s, u, dist) {
    const v = Math.max(s.nasc, u - dist), k = Math.round(v), t = v - k + 0.5, a = 0.5 * (1 - t) * (1 - t), c = 0.5 * t * t, b = 1 - a - c, m = s.n + 9, i = Math.min(m, Math.max(s.nasc, k)) + O, h = Math.min(m, Math.max(s.nasc, k - 1)) + O, j = Math.min(m, Math.max(s.nasc, k + 1)) + O;
    px = Math.max(-limX, Math.min(limX, wx(a * s.X[h] + b * s.X[i] + c * s.X[j]))); pz = Math.max(-limZ, Math.min(limZ, wz(a * s.Z[h] + b * s.Z[i] + c * s.Z[j])));
  }
  // Runs a change of path and keeps the drawn body where it was: the difference melts away in quadro().
  const velhoX = new Float32Array(MAXCEL * ANEIS + 8), velhoZ = new Float32Array(MAXCEL * ANEIS + 8);
  function suave(s, muda) {
    const n = Math.min(velhoX.length, Math.ceil(s.L * ANEIS) + 2), u = uAgora; prever(s, Math.floor(u + 0.5) + 1); for (let i = 0; i < n; i++) { lugar(s, u, i / ANEIS); velhoX[i] = px; velhoZ[i] = pz; }
    muda(); prever(s, Math.floor(u + 0.5) + 1); for (let i = 0; i < n; i++) { lugar(s, u, i / ANEIS); s.offX[i] += velhoX[i] - px; s.offZ[i] += velhoZ[i] - pz; }
  }
  function novaVida(s, nasc, x, z, d) { s.nasc = s.n = nasc; s.X[nasc + O] = x; s.Z[nasc + O] = z; s.D[nasc - 1 + O] = d; s.fila = []; s.morta = false; s.L = 0.3; s.esc = 0; s.ve = 0; s.dv = d; s.pop = true; s.nb = 0; s.voo = -1; s.offX.fill(0); s.offZ.fill(0); recontar(); }

  // ---------------------------------------------------------------- fruit and score
  const donos = new Map(), mortes = new Map(), minhas = [], minhasMortes = []; // 'slot.gen' or 'Lk.step.i' -> {k, p}; 'k.step' -> {k, p, perda, cels}
  const A = ctx.semente('frutas'), baralho = Array.from({ length: CEL }, (_, i) => i).filter(c => !((xis(c) === 0 || xis(c) === W - 1) && (ze(c) === 0 || ze(c) === H - 1))); for (let i = baralho.length - 1; i > 0; i--) { const j = Math.floor(A() * (i + 1)); [baralho[i], baralho[j]] = [baralho[j], baralho[i]]; }
  const VAGAS = NF + NE, item = () => ({ on: false, key: '', cel: 0, desde: 0, ate: 0, tipo: 0, y: 0, vy: 0, esc: 0, ve: 0 }), itens = Array.from({ length: VAGAS + 24 }, item), bocados = Array.from({ length: 10 }, () => ({ t: 9, tipo: 0, x: 0, z: 0, y: 0, k: 0 })), uReta = passoEm(reta); let pb = 0;
  const monte = Array.from({ length: VAGAS }, (_, s) => baralho.filter((_, i) => i % VAGAS === s)); // each slot has its own cells: two slots never share one
  function poe(o, key, cel, desde, ate, tipo) { if (o.on && o.key === key) { o.desde = desde; return; } o.on = true; o.key = key; o.cel = cel; o.desde = desde; o.ate = ate; o.tipo = tipo; o.y = 0; o.vy = 0; o.esc = 0; o.ve = 0; }
  function refaz() {
    for (let s = 0; s < VAGAS; s++) { let j = 0, d = s < NF ? 1 + s : uReta + (s - NF) * 0.7, c; while ((c = donos.get(s + '.' + j)) && j < 500) { d = Math.max(d, c.p + 3); j++; } poe(itens[s], s + '.' + j, monte[s][j % monte[s].length], d, 1e9, (s + j) % 3); if (s >= NF && !j && itens[s].y === 0) itens[s].y = 7; }
    let n = VAGAS; const vivos = new Set(); for (const [id, m] of mortes) m.cels.forEach((c, i) => { const key = 'L' + id + '.' + i; if (!donos.has(key) && uAgora < m.p + 46) vivos.add(key); });
    for (let i = VAGAS; i < itens.length; i++) if (itens[i].on && !vivos.delete(itens[i].key)) itens[i].on = false;
    for (const key of vivos) { while (n < itens.length && itens[n].on) n++; if (n === itens.length) break; const [k, p, i] = key.slice(1).split('.').map(Number), m = mortes.get(k + '.' + p); poe(itens[n], key, m.cels[i], m.p + 2 + i * 0.3, m.p + 46, (k + i) % 3); itens[n].y = 2.6; itens[n].vy = 4; }
  }
  const pontosK = (k) => Math.max(0, cobras[k].comeu - cobras[k].perdeu);
  function recontar() { for (const s of cobras) { s.comeu = s.perdeu = 0; s.tam = NASCE; } for (const c of donos.values()) { const s = cobras[c.k]; s.comeu++; if (c.p > s.nasc && s.tam < MAXCEL - 1) s.tam++; } for (const m of mortes.values()) cobras[m.k].perdeu += m.perda; }
  const prefere = (k, p) => (k + p) % q; // same step on the same fruit: the luck changes with the step, never the delay
  function marca(key, k, p) {
    if (typeof key !== 'string' || key.length > 16 || !/^(L\d\.\d+\.\d|\d+\.\d+)$/.test(key) || !int(p) || p < 0 || p > NP) return; if (key[0] !== 'L' && Number(key.split('.')[0]) >= VAGAS) return;
    const o = donos.get(key); if (o && (o.p < p || (o.p === p && prefere(o.k, p) <= prefere(k, p)))) return; donos.set(key, { k, p });
    if (!o) { const s = cobras[k], f = itens.find(z => z.on && z.key === key); if (f && uAgora < p + 8) { const b = bocados[pb++ % 10], cor = CORES[f.tipo]; b.t = 0; b.tipo = f.tipo; b.x = wx(xis(f.cel)); b.z = wz(ze(f.cel)); b.y = f.y; b.k = k; chao.onda(f.cel, 3.2); for (let i = 0; i < 7; i++) { const a = R() * 6.28, v = 1.6 + R() * 2; jelly.solta(b.x, 0.5, b.z, Math.cos(a) * v, 3 + R() * 3, Math.sin(a) * v, 0.05 + R() * 0.06, i % 3 ? cor : 0xffffff, 0.6 + R() * 0.3); } }
      if (uAgora < p + 8) { s.b.estica(5); if (s.nb === 10) { s.bojo.copyWithin(0, 1); s.nb--; } s.bojo[s.nb++] = uAgora; som('munch', { b: { id: s.i } }); som('collect_chime', { de: s.i }); if (k === (me ? me.k : -1)) vibra(12); } }
    recontar(); refaz(); ctx.placar();
  }
  function registraMorte(k, p, perda, cels) {
    const id = k + '.' + p; if (mortes.has(id)) return; mortes.set(id, { k, p, perda, cels }); const s = cobras[k];
    if (p > s.nasc && !s.morta) { s.morta = true; s.morreu = p; if (uAgora < p + 9) estoura(s); else { s.esc = 0; s.voo = -1; } }
    recontar(); refaz(); ctx.placar();
  }
  // The snake turns into jelly beads and the head pops up in the air.
  function estoura(s) {
    const cor = [WHO[s.w].c, WHO[s.w].c, WHO[s.w].c2], c = s.corpo, n = c.n; for (let i = 0; i < n; i += 2) { const a = R() * 6.28, v = 0.6 + R() * 2.8; jelly.solta(c.cx[i], 0.4 + R() * 0.3, c.cz[i], Math.cos(a) * v, 3.4 + R() * 4.6, Math.sin(a) * v, 0.1 + R() * 0.17, cor[(i / 2 | 0) % 3], 1.2 + R() * 0.9); if (i % 7 === 0) chao.onda(celDe(c.cx[i], c.cz[i]), 1.6); }
    chao.onda(celDe(s.hx, s.hz), -5); s.voo = 0; s.nb = 0; som('bead_burst', { b: { id: s.i } }); const dx = DX[s.dv], dz = DZ[s.dv]; if (Math.abs(s.hx + dx * 0.9) > W / 2 || Math.abs(s.hz + dz * 0.9) > H / 2) { chao.batida(s.hx + dx * 0.8, s.hz + dz * 0.8, dx, dz); som('bumper_bounce', { b: { id: s.i }, v: 5 }); } else som('bean_bump', { b: { id: s.i }, v: 4 });
    if (s === me) { vibra([50, 40, 70]); treme = 1; }
  }
  const celDe = (x, z) => { const a = Math.floor(x + W / 2), b = Math.floor(z + H / 2); return a < 0 || b < 0 || a >= W || b >= H ? -1 : b * W + a; };

  // ---------------------------------------------------------------- my snake
  let treme = 0, mandei = -1e9, renasce = 0; const duvidas = [], dorme = (s, f) => s !== me && f > 0 && f - s.visto > SONO;
  // What is on (x, z) at step p, as this phone sees it: 0 free, 1 taken, 2 taken only by a guess (told to `anota`, decided when the news arrives).
  function ocupada(x, z, p, f, anota) {
    let r = 0; for (const s of cobras) {
      if (s.morta || dorme(s, f) || p - s.nasc < (s === me ? 5 : 2)) continue; prever(s, p); // newborns pass through the others for a moment
      for (let i = s === me ? 1 : 0, m = Math.max(1, s.tam - 1); i < m; i++) { const k = p - i; if (k < s.nasc) break; if (s.X[k + O] !== x || s.Z[k + O] !== z) continue; if (s === me || k <= s.n) return 1; r = 2; if (anota) duvidas.push([s, k, x, z, f + 420, s.nasc]); break; }
    } return r;
  }
  function cometer(f) {
    const k = me.n; let d = me.D[k - 1 + O]; if (me.fila.length && me.fila[0][0] <= k) d = me.fila.shift()[1]; const x = me.X[k + O] + DX[d], z = me.Z[k + O] + DZ[d], nova = k - me.nasc < 5;
    if (x < 0 || z < 0 || x >= W || z >= H || (!nova && ocupada(x, z, k + 1, f, true) === 1)) return morrer();
    me.D[k + O] = d; me.X[k + 1 + O] = x; me.Z[k + 1 + O] = z; me.n = k + 1; const c = z * W + x; for (const o of itens) if (o.on && o.cel === c && o.desde <= k + 1 && o.ate > k + 1) { minhas.push([o.key, k + 1]); marca(o.key, me.k, k + 1); break; }
  }
  function morrer() {
    const p = me.n + 1, perda = Math.min(9, Math.ceil(pontosK(me.k) / 3)), cels = [], n = Math.max(1, me.tam - 1); for (let i = 0; i < perda; i++) for (let t = 0; t < 6; t++) { const k = Math.max(me.nasc, me.n - ((Math.floor(i * n / perda) + t) % n)), c = me.Z[k + O] * W + me.X[k + O]; if (!cels.includes(c) && !itens.some(o => o.on && o.cel === c)) { cels.push(c); break; } }
    duvidas.length = 0; me.fila = []; minhasMortes.push([p, perda, cels]); registraMorte(me.k, p, perda, cels); renasce = uAgora + VOLTA / P1; mandar(true);
  }
  // Safest place to come back: far from every body, with free cells ahead.
  function renascer(f) {
    const p = Math.ceil(uAgora) + 1, occ = grade(1), perto = []; for (const s of cobras) if (s !== me && !s.morta && !dorme(s, f)) for (let i = -3; i < s.tam; i += i < 0 ? 1 : 2) { const k = Math.max(s.nasc, Math.min(s.n + 8, Math.floor(uAgora) - i)) + O; perto.push(s.X[k], s.Z[k], i < 1 ? 2 : 0); }
    let m = -1e9, v = null; for (let c = 0; c < CEL; c++) for (let d = 0; d < 4; d++) { const x = xis(c), z = ze(c); let l = 0; while (l < 7) { const a = x + DX[d] * l, b = z + DZ[d] * l; if (a < 0 || b < 0 || a >= W || b >= H || occ[b * W + a]) break; l++; } if (l < 5) continue; let e = 9; for (let i = 0; i < perto.length; i += 3) e = Math.min(e, Math.abs(perto[i] - x - DX[d]) + Math.abs(perto[i + 1] - z - DZ[d]) - perto[i + 2]); const nota = Math.min(e, 6) + l * 0.35 + R() * 0.8 - (x === 0 || x === W - 1 || z === 0 || z === H - 1 ? 1.5 : 0); if (nota > m) { m = nota; v = [x, z, d]; } }
    v = v || [W >> 1, H >> 1, 0]; novaVida(me, p, ...v); mandar(true);
  }
  function virar(d) {
    if (!me || me.morta || uAgora < me.nasc - 1) return false; const u = me.fila[me.fila.length - 1], ref = u ? u[1] : me.D[me.n - 1 + O]; if (((d ^ ref) & 1) === 0 || me.fila.length > 1) return false;
    suave(me, () => me.fila.push([u ? u[0] + 1 : me.n, d])); som('footstep_bean', { b: { id: eu }, v: 1.6 }); mandar(true); return true;
  }

  // ---------------------------------------------------------------- network: every message is enough on its own to draw the snake
  function pacote(s) { let d = ''; for (let k = Math.max(s.nasc - 1, s.n - s.tam - 4); k < s.n; k++) d += s.D[k + O]; return { b: s.nasc, n: s.n, p: s.Z[s.n + O] * W + s.X[s.n + O], d, q: s.fila }; }
  function mandar(ja) { const t = performance.now(); if (!me || (!ja && t - mandei < 900)) return; mandei = t; ctx.enviar({ c: Math.round(ctx.fase()), ...pacote(me), f: minhas.slice(-8), m: minhasMortes.slice(-3) }); }
  function ler(s, d) {
    if (!int(d.b) || !int(d.n) || !int(d.p) || d.p < 0 || d.p >= CEL || d.n < d.b || d.b < -NASCE || d.n > NP - O - 12 || typeof d.d !== 'string' || !/^[0-3]{1,60}$/.test(d.d) || !Number.isFinite(d.c) || d.b < s.nasc || d.c <= s.seq || d.d.length > d.n - d.b + 1) return; s.seq = d.c; s.visto = ctx.fase();
    const aplica = () => { let k = d.n; s.X[k + O] = d.p % W; s.Z[k + O] = (d.p / W) | 0; for (let i = d.d.length - 1; i >= 0; i--) { const v = +d.d[i]; k--; s.D[k + O] = v; if (k >= s.nasc) { s.X[k + O] = s.X[k + 1 + O] - DX[v]; s.Z[k + O] = s.Z[k + 1 + O] - DZ[v]; } } s.n = d.n; s.fila = (Array.isArray(d.q) ? d.q : []).filter(t => Array.isArray(t) && int(t[0]) && t[0] >= d.n && t[1] >= 0 && t[1] < 4 && int(t[1])).slice(0, 3); };
    if (d.b > s.nasc) { novaVida(s, d.b, 0, 0, +d.d[0]); aplica(); for (const m of mortes.values()) if (m.k === s.k && m.p > s.nasc) { s.morta = true; s.morreu = m.p; } } else if (!s.morta) suave(s, aplica);
  }
  const lerMorte = (k, m) => { if (Array.isArray(m) && int(m[0]) && m[0] >= 0 && m[0] < NP && int(m[1]) && m[1] >= 0 && m[1] < 10 && Array.isArray(m[2]) && m[2].length < 10 && m[2].every(c => int(c) && c >= 0 && c < CEL)) registraMorte(k, m[0], m[1], m[2]); };

  // ---------------------------------------------------------------- one frame
  const occ = new Uint8Array(CEL); function grade(folga = 0) { occ.fill(0); const u = Math.floor(uAgora + 0.5); for (const s of cobras) if (!s.morta && s.esc > 0.3) for (let i = -folga; i < s.tam; i++) { const k = u - i; if (k < s.nasc || k > s.n + 9) continue; const x = s.X[k + O], z = s.Z[k + O]; if (x >= 0 && z >= 0 && x < W && z < H) occ[z * W + x] = 1; } return occ; }
  const alt = (x, z) => { const c = celDe(x, z); return c < 0 ? 0 : chao.alturas[c] * 0.6; }, marc = marcador(THREE, G); let chuva = false, campeas = null, tFesta = 0;
  function desenha(s, u, dt, t, f) {
    const b = s.b, c = s.corpo, viva = !s.morta && u >= s.nasc && !dorme(s, f) && t0 > s.ini, alvo = viva ? 1 : 0;
    if (viva && s.pop) { s.pop = false; chao.onda(celDe(wx(s.X[s.nasc + O]), wz(s.Z[s.nasc + O])), 4); som('recover_pop', { b: { id: s.i } }); }
    if (viva) { s.ve += (300 * (alvo - s.esc) - 17 * s.ve) * dt; s.esc = Math.max(0, s.esc + s.ve * dt); } else s.esc = Math.max(0, s.esc - dt * 5);
    if (s.voo >= 0) { // the head flies, spins and is gone
      s.voo += dt; const v = s.voo; b.x = s.hx - DX[s.dv] * v * 1.3; b.z = s.hz - DZ[s.dv] * v * 1.3; b.y = b.chao = -0.3 + 7.5 * v - 11 * v * v; b.ry = s.ang + v * 9; b.tam = 0.8 * Math.max(0.01, 1 - Math.max(0, v - 0.38) * 3.2); b.bracoE = b.bracoD = 0.5; c.m.visible = false; b.g.visible = b.tam > 0.03; if (v > 0.75) s.voo = -1; return;
    }
    b.g.visible = c.m.visible = s.esc > 0.03; b.blob.visible = false; if (!c.m.visible) return;
    prever(s, Math.floor(u + 0.5) + 2); s.L += (Math.min(s.tam - 0.15, Math.max(0.3, u - s.nasc + 0.35)) - s.L) * Math.min(1, dt * (u - s.nasc < NASCE + 1 ? 30 : 5));
    const cai = Math.exp(-dt * (s === me ? 17 : 11)), n = c.aneis(s.L); for (let i = 0; i < s.offX.length; i++) { s.offX[i] *= cai; s.offZ[i] *= cai; }
    for (let i = 0; i < n; i++) { const d = c.D[i], g = d * ANEIS, j = g | 0, r = g - j; lugar(s, u, d); c.cx[i] = px + s.offX[j] * (1 - r) + s.offX[j + 1] * r; c.cz[i] = pz + s.offZ[j] * (1 - r) + s.offZ[j + 1] * r; }
    let nb = 0; for (let i = 0; i < s.nb; i++) { const p = (u - s.bojo[i]) * 2.6 + 0.3; if (p < s.L) { s.bojo[nb++] = s.bojo[i]; bj[nb - 1] = p; } } s.nb = nb;
    const festa = campeas && campeas.includes(s.i) ? 0.5 : 0; c.escreve(s.L, Math.min(1.1, s.esc), t, f < 0 || festa ? 0.06 : 0.035, bj, nb, festa, alt);
    // head
    const x = c.cx[0], z = c.cz[0], j = Math.min(n - 1, 2), ax = x - c.cx[j], az = z - c.cz[j], anda = f >= 0 && f < dur ? 1000 / (f < reta ? P1 : P2) : 0; if (dt > 0) { b.vx = anda * DX[s.dv]; b.vz = anda * DZ[s.dv]; }
    if (Math.hypot(ax, az) > 0.02) { let a = Math.atan2(ax, az); if (Math.abs(a) > 2.3 && Math.sign(a) !== Math.sign(s.ang) && Math.abs(s.ang) > 0.2) a -= Math.sign(a) * 6.28319; a = Math.max(-3.5, Math.min(3.5, a)); s.ang += (a * 0.52 - s.ang) * Math.min(1, dt * 15); }
    const d = s.D[Math.floor(u + 0.5) + O]; if (d !== s.dv && f >= 0) { s.dv = d; b.aperta(3.4); }
    s.hx = x; s.hz = z; const dir = Math.hypot(ax, az) || 1; b.x = x + ax / dir * 0.08; b.z = z + az / dir * 0.08 + 0.16 * s.esc; b.g.rotation.x = -0.36; b.ry = festa ? s.ang * 0.3 : s.ang; b.y = b.chao = -0.5 + alt(x, z) + festa * Math.abs(Math.sin(t * 5.5 + s.k)) * 1.3; b.tam = 0.8 * s.esc; const asa = Math.sin(t * (f < 0 ? 5 : 13) + s.k); b.bracoE = 0.1 + asa * 0.13 + festa * 0.9; b.bracoD = 0.1 - asa * 0.13 + festa * 0.9;
    chao.pisa(celDe(x, z), 0.09); for (let i = 5; i < n; i += 6) chao.pisa(celDe(c.cx[i], c.cz[i]), 0.045);
  }
  const bj = new Float32Array(10); let t0 = 0, faxina = 0;
  function quadro(dt, f) {
    t0 += dt; const u = uAgora = passoEm(Math.max(0, Math.min(f, dur))), t = t0;
    if (me && f >= 0 && f <= dur) {
      if (me.morta) { if (u >= renasce - 1.5) renascer(f); mandar(false); }
      else { let foi = false; while (!me.morta && u >= me.n + COMETE) { cometer(f); foi = true; } if (!me.morta) mandar(foi); }
      for (let i = duvidas.length - 1; i >= 0; i--) { const [s, k, x, z, ate, nasc] = duvidas[i]; if (s.nasc === nasc && !s.morta && k > s.n && f < ate) continue; duvidas.splice(i, 1); if (!me.morta && s.nasc === nasc && k <= s.n && s.X[k + O] === x && s.Z[k + O] === z) { morrer(); break; } }
    }
    if (!chuva && f > reta && f < dur - 2000) { chuva = true; ctx.faixa('Chuva de frutas!', '', true, 1100); som('ui_pop', {}); }
    if (t - faxina > 1) { faxina = t; refaz(); }
    for (const s of cobras) desenha(s, u, dt, t, f);
    grade(); fr.comeca(); // fruit under a body waits, small, until the body is gone
    for (let i = 0; i < itens.length; i++) { const o = itens[i]; if (!o.on || t0 < 0.5) continue; const c = o.cel, quer = u >= o.desde - 0.8 && u < o.ate - 1 && !occ[c] ? 1 : 0; if (!quer && o.esc < 0.02) { o.esc = 0; continue; }
      o.ve += (260 * (quer - o.esc) - (quer ? 13 : 30) * o.ve) * dt; o.esc = Math.max(0, o.esc + o.ve * dt); if (o.y > 0 || o.vy > 0) { o.vy -= 24 * dt; o.y += o.vy * dt; if (o.y < 0) { o.y = 0; if (o.vy < -2) { chao.onda(c, o.vy * 0.45); o.ve -= 5; o.vy *= -0.42; } else o.vy = 0; } }
      const pulo = Math.abs(Math.sin(t * 2.6 + c * 1.7)); fr.poe(o.tipo, wx(xis(c)), o.y + chao.alturas[c] + 0.03 + pulo * 0.07, wz(ze(c)), o.esc * 1.02, 0.4 + Math.sin(t * 1.3 + c) * 0.5, Math.sin(t * 2.6 + c) * 0.09, 0.95 + pulo * 0.1); }
    for (const b of bocados) if (b.t < 0.13) { b.t += dt; const k = Math.min(1, b.t / 0.13), s = cobras[b.k]; fr.poe(b.tipo, b.x + (s.hx - b.x) * k, b.y + 0.25 * k, b.z + (s.hz - b.z) * k, 1 - k * 0.75, 0.4, k); }
    fr.acaba(); jelly.quadro(dt); chao.quadro(dt);
    const mv = me && !me.morta && me.esc > 0.3, novo = f < 1600 || (me && u - me.nasc < 8), k = Math.min(1, marcK += (mv && novo ? 1 : -1) * dt * 5); marcK = Math.max(0, Math.min(1, marcK)); marc.seta.visible = k > 0.02 && mv; marc.aro.visible = mv; if (mv) { marc.seta.position.set(me.b.x, 1.85 + Math.abs(Math.sin(t * 5)) * 0.35, me.hz - 0.3); marc.seta.scale.setScalar(Math.max(0.01, k) * 1.25); marc.seta.rotation.set(-0.7, Math.sin(t * 2.5) * 0.5, 0); marc.aro.position.set(me.hx, 0.13 + Math.max(0, chao.alturas[Math.max(0, celDe(me.hx, me.hz))]), me.hz); marc.aro.scale.setScalar(1 + Math.sin(t * 6) * 0.05); }
    treme = Math.max(0, treme - dt * 2.6); G.position.set(Math.sin(t * 71) * treme * treme * 0.16, 0, Math.cos(t * 57) * treme * treme * 0.16);
  }
  let marcK = 0;

  ctx.toque({ inicio(p) { p.d.x = p.x; p.d.y = p.y; }, move(p) { const dx = p.x - p.d.x, dy = p.y - p.d.y, a = Math.abs(dx), b = Math.abs(dy); if (Math.max(a, b) < 18 || Math.max(a, b) < 1.25 * Math.min(a, b)) return; p.d.x = p.x; p.d.y = p.y; virar(a > b ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0); } });
  // Player for the tests: nearest fruit through a cell with room around it.
  const visto = new Int32Array(CEL), fila = new Int16Array(CEL); let volta = 0;
  function espaco(x, z) { volta++; let a = 0, b = 0; fila[b++] = z * W + x; visto[z * W + x] = volta; while (a < b && b < 40) { const c = fila[a++]; for (let d = 0; d < 4; d++) { const nx = xis(c) + DX[d], nz = ze(c) + DZ[d], e = nz * W + nx; if (nx >= 0 && nz >= 0 && nx < W && nz < H && !occ[e] && visto[e] !== volta) { visto[e] = volta; fila[b++] = e; } } } return b; }
  function robo(f, h = 1) {
    if (!me || me.morta || me.fila.length || Math.random() < (1 - h) * 0.45) return; const d0 = me.D[me.n - 1 + O], x = me.X[me.n + O], z = me.Z[me.n + O]; let m = -1e9, v = d0; grade();
    for (const g of [0, 1, 3]) { const d = (d0 + g) & 3, nx = x + DX[d], nz = z + DZ[d]; if (nx < 0 || nz < 0 || nx >= W || nz >= H || ocupada(nx, nz, me.n + 1, f, false)) continue; let nota = Math.min(espaco(nx, nz), 30) * 2; if (ocupada(nx + DX[d], nz + DZ[d], me.n + 2, f, false)) nota -= 2; let e = 40; for (const o of itens) if (o.on && uAgora > o.desde - 3) e = Math.min(e, Math.abs(xis(o.cel) - nx) + Math.abs(ze(o.cel) - nz)); nota += -e + (g ? 0 : 0.4) + Math.random() * (1 - h) * 7; if (nota > m) { m = nota; v = d; } }
    if (v !== d0) virar(v);
  }

  if (ctx.fase() > 1500) { if (me) { me.morta = true; renasce = passoEm(ctx.fase() + 1300); } for (const s of cobras) s.visto = -1e9; uAgora = passoEm(ctx.fase()); } // came in late: the others tell the story first
  refaz(); quadro(0, ctx.fase()); await palco.preparar();
  const tudo = () => ctx.enviar({ f: minhas, m: minhasMortes }); let fimT = 0;
  return {
    quadro, pontos: (i) => { const s = daqui(i); return s ? pontosK(s.k) : 0; },
    receber(de, d) { const s = daqui(de); if (!s || s === me || !d || typeof d !== 'object') return; if (Array.isArray(d.f)) for (const c of d.f.slice(0, 300)) if (Array.isArray(c)) marca(c[0], s.k, c[1]); if (Array.isArray(d.m)) for (const m of d.m.slice(0, 80)) lerMorte(s.k, m); ler(s, d); },
    aoAcabar() { if (!joga) return; tudo(); fimT = setTimeout(tudo, 160); },
    festa(ids) { campeas = ids; for (const s of cobras) if (ids.includes(s.i) && !s.morta) s.b.estica(8); },
    resumo: () => ({ f: [...donos].map(([key, o]) => [key, o.k, o.p]), m: [...mortes.values()].map(m => [m.k, m.p, m.perda, m.cels]), s: cobras.map(s => ({ c: s.seq, ...pacote(s) })) }),
    restaurar(x) { if (!x || !Array.isArray(x.f) || !Array.isArray(x.m)) return; for (const [key, k, p] of x.f) if (cobras[k]) { marca(key, k, p); if (me && k === me.k && !minhas.some(c => c[0] === key)) minhas.push([key, p]); } for (const [k, ...m] of x.m) if (cobras[k]) { lerMorte(k, m); if (me && k === me.k && !minhasMortes.some(c => c[0] === m[0])) minhasMortes.push(m); } if (Array.isArray(x.s)) x.s.forEach((d, k) => { if (cobras[k] && cobras[k] !== me && d) ler(cobras[k], d); }); },
    robo, virar, palco, cobras, // the last three only for the test pages
    fim() { clearTimeout(fimT); [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); for (const s of cobras) s.b.bracoE = s.b.bracoD = 0; palco.fechar(); },
  };
}
