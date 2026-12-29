// volei-gente.mjs: whole matches of beach volleyball in node, with people made of numbers (reaction, error, taste) on phones with delay and loss.
import * as R from '../src/jogos/volei-regra.js'; import { criarMesa, criarRobo } from '../src/jogos/volei-mesa.js';
export const rng = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gs = (S) => { let s = 0; for (let i = 0; i < 6; i++) s += S(); return (s - 3) * 1.41; };
export const COMUM = { reage: 250, erro: 0.45, corte: 0.6, mira: 'vazio', torto: 14, volta: 1, cochila: 0.05, cedo: 0.4 };

/** One person: watches the screen of their phone (mesa) with a delay and moves the thumb. */
export function pessoa(mesa, k, q, p, S) {
  if (p.h != null) { const r = criarRobo(mesa, k, q, S); let ult = -1e9; return (t) => { if (t - ult < 120) return; ult = t; r(p.h); }; } // the computer of the game
  let voo = null, desde = 0, ex = 0, ez = 0, quer = false, cortou = false, atraso = 0, quando = 0; const casa = R.base(k, q);
  return (t) => {
    const a = mesa.noAr(), me = mesa.corpos[k]; if (a.v !== voo) { voo = a.v; desde = t; atraso = p.reage * (0.75 + S() * 0.5) + (S() < p.cochila ? 350 + S() * 450 : 0); ex = gs(S) * p.erro; ez = gs(S) * p.erro; quer = S() < p.corte; cortou = false; quando = S() < p.cedo ? 120 + S() * 200 : 1e9; } // aims as soon as it understands, or only under the ball
    if (t - desde < atraso) return; let ax, az;
    if (a.minha) { const e = Math.max(0.35, 1 - (t - desde - atraso) / 900); ax = voo.x1 + ex * e; az = voo.z1 + ez * e; } else if (p.volta) { ax = casa[0]; az = casa[1]; } else { ax = me.x; az = me.z; }
    if (cortou && a.minha) return; // the finger left with the flick: the legs go on alone
    const dx = ax - me.x, dz = az - me.z, d = Math.hypot(dx, dz), f = Math.min(1, d / 0.5); mesa.guia(d > 0.15 ? dx / d * f : 0, d > 0.15 ? dz / d * f : 0);
    if (a.minha && quer && !cortou && (t > a.fim - 220 + S() * 60 || t - desde > atraso + quando)) { cortou = true; const w = alvo(mesa, k, q, p, S); if (w) mesa.corta(w[0], w[1]); }
  };
}
export function alvo(mesa, k, q, p, S) {
  const v = mesa.noAr().v; let m = null, mv = -1; const pts = mesa.L.pontos();
  if (p.mira === 'fixo') { const f = R.rumo(k, q) + Math.PI + 0.35; return [Math.sin(f), Math.cos(f)]; }
  for (let i = 0; i < 24; i++) { const f = i / 24 * 6.283, r = R.mira(k, q, v.x1, v.z1, Math.sin(f), Math.cos(f), undefined, (j) => mesa.corpos[j]); if (!r) continue; const c = mesa.corpos[r.k], s = Math.hypot(c.x - r.x, c.z - r.z) + (p.mira === 'lider' ? pts[r.k] * 1.5 : 0) + (p.mira === 'acaso' ? S() * 99 : 0); if (s > mv) { mv = s; m = Math.atan2(r.x - v.x1, r.z - v.z1); } }
  if (m === null) return null; m += gs(S) * p.torto / 57.3; return [Math.sin(m), Math.cos(m)];
}
/** Plays one match. gente = parameters per seat. rede = { d: one way ms, j: jitter, perda }. Returns the numbers and every contradiction found. */
export function partida(q, gente, sem, rede = { d: 0, j: 0, perda: 0 }, o = {}) {
  const S = rng(sem * 7919 + 13), D = o.D || R.DURA[q], fila = [], sai = new Set(), vivo = (k) => !sai.has(k), sementes = (sal) => { let h = 2166136261 ^ sem; for (const c of sal) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return rng(h); };
  let agora = -500, msgs = 0, bytes = 0; const eventos = Array.from({ length: q }, () => []), clock = gente.map(() => (rede.d ? (S() - 0.5) * 60 : 0)), donos = [], ult = Array(q).fill(-1e9), erros = [], hz = o.hz || Array(q).fill(60);
  const manda = (k) => (d) => { msgs++; const s = JSON.stringify(d); bytes += s.length; for (let i = 0; i < q; i++) if (i !== k && vivo(k)) { if (S() < rede.perda) continue; fila.push({ em: agora + rede.d + S() * rede.j + (rede.d && S() < 0.02 ? 250 : 0), i, k, s, saiu: agora }); } };
  const M = gente.map((p, k) => { const env = manda(k); return criarMesa({ q, eu: k, semente: sementes, agora: () => agora + clock[k], manda: env, fluxo: (d) => { if (agora - ult[k] < 125) return; ult[k] = agora; env(d); }, vivo, juiz: () => k === [...Array(q).keys()].find(vivo), sorte: S, diz: (e, x) => eventos[k].push([agora, e, x]) }); }), P = gente.map((p, k) => pessoa(M[k], k, q, p, S)), prox = Array(q).fill(-500);
  let fim = 0; for (; agora < D && !fim; agora += 1000 / 60) {
    if (o.cada) o.cada(agora, M, sai);
    for (let i = fila.length - 1; i >= 0; i--) if (fila[i].em <= agora) { const f = fila[i]; fila.splice(i, 1); if (vivo(f.i) && !(o.surdo && o.surdo(f, agora))) M[f.i].recebe(f.k, JSON.parse(f.s), agora - f.saiu); }
    M.forEach((m, k) => { if (!vivo(k) || (o.gelo && o.gelo(k, agora)) || agora < prox[k]) return; const dt = 1000 / hz[k]; prox[k] = agora + dt - 1; P[k](agora + clock[k]); m.passo(Math.min(0.05, dt / 1000)); });
    const f = M.map((m, k) => (vivo(k) ? m.L.fim() : 1)); if (f.every(x => x)) fim = agora;
  }
  const L = M[[...Array(q).keys()].find(vivo)].L; return { M, L, eventos, pts: L.pontos(), dur: L.fim() ? L.fim() + 1500 : D, tempo: !L.fim(), msgs, bytes, sai, erros };
}
/** Statistics of n matches. */
export function mede(q, gente, n, rede, o = {}) {
  const r = { vit: Array(q).fill(0), dur: [], ral: [], tipos: [0, 0, 0, 0], ace: 0, solta: 0, tempo: 0, aviso: [], pops: 0, poped: 0, mais10: 0, mais15: 0, gap: [], esp: [], pts: Array(q).fill(0) };
  for (let i = 0; i < n; i++) {
    const s = i % q, ord = o.roda ? gente.map((_, k) => gente[(k + s) % q]) : gente, P = partida(q, ord, i + 1 + (o.sal || 0), rede, o), top = Math.max(...P.pts), emp = P.pts.filter(x => x === top).length; P.pts.forEach((x, k) => { const g = o.roda ? (k + s) % q : k; r.pts[g] += x / n; if (x === top) r.vit[g] += 1 / emp / n; }); r.dur.push(P.dur / 1000); if (P.tempo) r.tempo++;
    for (const e of P.L.R) { r.ral.push(e[0]); if (e[3] < 0) r.solta++; } const ult = Array(q).fill(0); let salva = -1; for (let k = 0; k < q; k++) for (const [t, ev, x] of P.eventos[k]) { if (ev === 'voo') salva = x.minha ? x.v.tipo : -1; if (ev === 'voo' && x.minha && x.v.n >= 0) r.aviso.push(x.fim - t); if (ev === 'voo' && x.minha && x.v.tipo === 2) r.pops++; if (ev === 'queda' && x.meu && salva === 2) r.poped++; } const pior = Array(q).fill(0); for (const [t, ev, x] of P.eventos[0]) if (ev === 'voo') { if (x.v.n >= 0) r.tipos[x.v.tipo]++; const g = (t - ult[x.v.k]) / 1000; r.gap.push(g); pior[x.v.k] = Math.max(pior[x.v.k], g); ult[x.v.k] = t; } for (const g of pior) { if (g > 10) r.mais10 += 1 / q; if (g > 15) r.mais15 += 1 / q; } // per person and match: the longest time without a ball
  }
  const pc = (L, p) => { L.sort((a, b) => a - b); return L[Math.floor((L.length - 1) * p)] ?? 0; }; const tt = r.tipos.reduce((a, b) => a + b, 0) || 1;
  return { vit: r.vit.map(x => Math.round(x * 100)), pts: r.pts.map(x => +x.toFixed(1)), dur: [0.1, 0.5, 0.9].map(p => Math.round(pc(r.dur, p))), rali: [0.1, 0.5, 0.9].map(p => pc(r.ral, p)), media: +(r.ral.reduce((a, b) => a + b, 0) / r.ral.length).toFixed(1), tipos: r.tipos.map(x => Math.round(100 * x / tt)), saquePerdido: Math.round(100 * r.solta / r.ral.length), relogio: r.tempo, aviso: [0.1, 0.5].map(p => Math.round(pc(r.aviso, p))), pop: Math.round(100 * r.poped / (r.pops || 1)), mais10: Math.round(100 * r.mais10 / n), mais15: Math.round(100 * r.mais15 / n), media_espera: +(r.gap.reduce((a, b) => a + b, 0) / r.gap.length).toFixed(1), espera: [0.5, 0.9, 0.99].map(p => +pc(r.gap, p).toFixed(1)) };
}
