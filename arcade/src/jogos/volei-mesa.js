// volei-mesa.js: one phone of the beach volleyball: my body, the ball in the air as this phone shows it, my hits, and what goes on the wire. No screen.
// The game (volei.js) and the network proof (testes/volei.test.mjs) run this same code.
// Time: a flight starts for the receiver when the news arrives, so delay never steals time to run. Everybody else shows it a little slower,
// so it comes down when the answer is due. Until the answer comes the ball sinks ever more slowly, a hair above the sand: nothing shown is undone.
import * as R from './volei-regra.js';
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), cem = (v) => Math.round(v * 100), CEDO = 350, SEGURA = 110, IMA = 300;

/** eu = my number or -1. agora() = room ms. manda(d) sends now, fluxo(d) sends sometimes. vivo(k) = in the match. juiz() = am I the host. diz(event, data) = for the scene. */
export function criarMesa({ q, eu, semente, agora: relogio, manda, fluxo, vivo = () => true, juiz = () => false, diz = () => {}, sorte = Math.random }) {
  let hora = null; const agora = () => hora ?? relogio(); // hora: the moment of the small step being worked out
  const L = R.criarLivro(q, semente), corpos = Array.from({ length: q }, (_, k) => { const [x, z] = R.base(k, q); return { k, x, z, vx: 0, vz: 0, gx: 0, gz: 0, cai: 0, pula: 0, visto: 0, auto: false, meta: null, alvo: null, atraso: 90, ouvi: -1e9, m: 0 }; }), me = corpos[eu];
  let ar = null, arma = null, cedo = null, segura = null, salto = null, parou = false, ultPasso = -1, acordou = 0, cego = agora() > 3000 ? agora() + 6000 : 0; // cego: this page came in the middle of the match; until it learns the score it says and decides nothing

  /** The flight in the air with its times on this phone: ini, fim = when it reaches the height of a hit. */
  function noAr() {
    const v = L.voo(), t = agora(); if (ar && ar.v === v) return ar; const minha = v.k === eu; let ini = Math.max(v.t0, v.n < 0 ? v.t0 : t), fim;
    if (minha) { const sabe = v.n < 0 ? Math.max(v.t0, Math.min(t, v.t0 + R.ATRASO)) : cl(t, v.t0, v.t0 + R.ATRASO); ini = sabe; fim = sabe + v.T; } else { const d = 2 * cl(corpos[v.k].atraso, 0, 300); if (v.n < 0) ini = Math.max(v.t0, Math.min(t, v.t0 + 600)); fim = Math.max(v.t0 + v.T + d, ini + v.T * 0.55); }
    const T = v.T / 1000, vy = R.queda(T, v.y0); // seconds from the height of a hit to the sand
    const h = R.ALTO - R.BOLA, chao = 1000 * (vy + Math.sqrt(vy * vy + 2 * R.G * h)) / R.G; const dx = v.x1 - v.x0, dz = v.z1 - v.z0, d = Math.hypot(dx, dz) || 1, resto = Math.min(0.35, d / T * 0.06);
    ar = { v, ini, fim, minha, tarde: t > v.t0 + v.T + 900, chao, vy, ux: dx / d * resto, uz: dz / d * resto, lento: 0 }; arma = segura = salto = null; corpos[v.k].visto = Math.max(t, v.t0);
    if (me && me.auto) { me.auto = false; me.meta = null; } if (minha && !ar.tarde && cedo && t - cedo.t < CEDO) mirar(cedo); cedo = null; diz('voo', ar); return ar;
  }
  /** Keeps the aim until my hit; the legs go on alone to the spot until a finger steers. */
  function mirar(m) { arma = { x: m.x, z: m.z, t: agora() }; me.meta = { x: ar.v.x1, z: ar.v.z1 }; me.auto = true; }
  /** Middle of the ball now: writes x, y, z in o. */
  function bola(o = {}) {
    const a = noAr(), v = a.v, t = segura ? segura.t : agora(), T = v.T / 1000; if (t < a.ini) { o.x = v.x0; o.y = v.y0; o.z = v.z0; o.u = 0; return o; } const u = (t - a.ini) / (a.fim - a.ini); o.u = u;
    if (u <= 1) { o.x = v.x0 + (v.x1 - v.x0) * u; o.z = v.z0 + (v.z1 - v.z0) * u; o.y = R.altura(u, T, v.y0); return o; }
    const w = Math.max(0, (t - a.fim - a.lento) / 1000), e = 1 - Math.exp(-w * 12); o.x = v.x1 + a.ux * e; o.z = v.z1 + a.uz * e;
    if (a.minha && !a.tarde) o.y = Math.max(R.BOLA, R.ALTO + a.vy * w - R.G * w * w / 2); else { const h = R.ALTO - R.BOLA - 0.14; o.y = R.BOLA + 0.14 + h * Math.exp(w * a.vy / h); } return o;
  }
  const pacote = (n) => { const d = L.pacote(n); if (me) d.m = [cem(me.x), cem(me.z), cem(me.vx), cem(me.vz), me.cai > agora() ? 1 : 0]; return d; };
  const pode = (k) => vivo(k), peso = (k) => (pode(k) ? 1 : 0), espera = (k) => Math.max(0, (agora() - corpos[k].visto) / 1000);
  /** The machine throws to who has waited longest; in a duel, to who lost the point. */
  const proximo = () => { if (q === 2) return -1; let m = -1, mv = -1; for (const c of corpos) if (pode(c.k) && espera(c.k) > mv) { mv = espera(c.k); m = c.k; } return m; };

  function bate(tipoRaso) { // my hit leaves now
    const t = Math.round(agora()), a = segura.a, v = a.v, solo = tipoRaso, C = L.C, x = a.v.x1, z = a.v.z1; let alvo, tipo, T;
    if (solo && q < 4) { alvo = R.escapa(eu, q, me.x, me.z, sorte); tipo = R.SALVA; } // a dive only keeps the ball alive: it goes up over my own sand, and the aim waits for the next hit
    else { if (arma) alvo = R.mira(eu, q, x, z, arma.x, arma.z, peso, (k) => corpos[k]); tipo = solo ? R.RASO : alvo ? R.CORTE : R.LOBE; if (!alvo) alvo = L.passe(eu, pode, (k) => corpos[k], sorte, espera) || R.livre((eu + 1) % q, q, sorte); } // with four a second ball for the same player would leave the others waiting: the dive sends it away, high and slow
    T = R.tempo(q, tipo, C, Math.hypot(alvo.x - x, alvo.z - z), cl(1 - segura.d / R.ALCANCE[q])); const h = [eu, t, cem(x), cem(z), cem(alvo.x), cem(alvo.z), T, tipo]; segura = null; if (tipo === R.SALVA && arma) cedo = { x: arma.x, z: arma.z, t }; arma = null;
    if (L.toca(h, t)) { if (tipo === R.CORTE) me.pula = t + R.PULO; manda(pacote(2)); diz('toque', { k: eu, tipo, h, v }); noAr(); } else { L.cai(t, 0, pode, proximo()) && caiu(); }
  }
  function caiu() { const e = L.R.at(-1); manda(pacote(3)); diz('queda', { e, meu: true }); noAr(); }

  /** Everything that moves by itself. dt in seconds. My body and my hits go in steps of 1/120 s with their own time, so a slow phone neither gains nor loses. */
  function passo(dt) {
    const fim = relogio(), n = Math.max(1, Math.ceil(dt * 120 - 0.01)), h = dt / n; for (let i = 1; i <= n; i++) { hora = fim - (n - i) * h * 1000; corpo(h); } hora = null; resto(dt);
  }
  function corpo(dt) {
    const t = agora(), a = noAr(), v = a.v;
    if (a.minha && !a.tarde && t > v.t0 + v.T + R.VENCE) { a.tarde = true; segura = salto = null; } // my page slept through its chance: a late word could cross the host's
    // ---- my body
    if (me) {
      let gx = me.gx, gz = me.gz; if (me.meta) { const mx = me.meta.x - me.x, mz = me.meta.z - me.z, m = Math.hypot(mx, mz) || 1, f = Math.min(1, m / 0.6); gx = mx / m * f; gz = mz / m * f; } const porte = a.minha ? L.porte(eu) : 1, ALC = R.ALCANCE[q] * porte, MERG = R.MERGULHO[q] * porte; const dx = v.x1 - me.x, dz = v.z1 - me.z, D = Math.hypot(dx, dz), falta = a.fim - t, caido = me.cai > t, joga = a.minha && !a.tarde && !parou && !cego && t > a.ini;
      if (salto) { const u = cl((t - salto.t) / salto.ms); me.x = salto.x + (salto.px - salto.x) * u; me.z = salto.z + (salto.pz - salto.z) * u; me.vx = (salto.px - salto.x) / salto.ms * 1000 * (1 - u); me.vz = (salto.pz - salto.z) / salto.ms * 1000 * (1 - u); }
      else {
        if (caido || t < 0 || parou) gx = gz = 0; const k = 1 - Math.exp(-(caido ? 7 : R.FIRME) * dt); const perna = R.VEL[q] * (me.pula > t ? R.PRESO : 1); let ax = gx * perna, az = gz * perna;
        if (joga && !caido && (segura || (falta < IMA && D < ALC))) { ax = cl(dx * 9, -perna, perna); az = cl(dz * 9, -perna, perna); } // under the ball the feet settle by themselves: the thumb is free to aim
        me.vx += (ax - me.vx) * k; me.vz += (az - me.vz) * k; const nx = me.x + me.vx * dt, nz = me.z + me.vz * dt, [px, pz] = R.prende(nx, nz, eu, q, 0.5, 0.78); if (dt > 0 && (px !== nx || pz !== nz)) { const f = Math.hypot(nx - px, nz - pz) / dt; if (f > 2.5) diz('parede', { k: eu, f }); me.vx = (px - me.x) / dt; me.vz = (pz - me.z) / dt; } me.x = px; me.z = pz;
      }
      // ---- my ball
      if (joga && L.voo() === v) {
        const w = t - a.fim - a.lento;
        if (segura) { if (t - segura.t >= SEGURA) bate(segura.raso); }
        else if (salto) { a.lento += dt * 1000 * 0.72; if (t - salto.t >= salto.ms) { segura = { t: agora(), a, d: ALC, raso: true }; salto = null; me.cai = t + SEGURA + R.TOMBO; diz('encosta', { k: eu, raso: true }); } }
        else if (w >= 0 && D <= ALC && !caido) { segura = { t, a, d: D, raso: false }; diz('encosta', { k: eu, raso: false }); }
        else if (w >= (D < ALC + 0.4 ? 75 : 20) && w < a.chao && D <= MERG && !caido && v.tipo !== R.SALVA) { const s = Math.max(0, D - 0.95) / D; salto = { t, ms: 90 + D * 22, x: me.x, z: me.z, px: me.x + dx * s, pz: me.z + dz * s }; me.cai = t + 900; diz('mergulho', { k: eu, dx: dx / D, dz: dz / D }); }
        else if (w >= a.chao) { if (L.cai(t, 0, pode, proximo())) caiu(); }
      }
    }
  }
  function resto(dt) {
    const t = agora(); if (ultPasso >= 0 && t - ultPasso > 450) { acordou = t; } ultPasso = t; const a = noAr(), v = a.v; if (cego && (L.R.length || L.C.length || t > cego)) cego = 0;
    // ---- the others
    for (const c of corpos) if (c !== me && c.alvo) { const o = c.alvo, f = Math.exp(-3 * dt); o.x += o.vx * dt; o.z += o.vz * dt; o.vx *= f; o.vz *= f; const [px, pz] = R.prende(o.x, o.z, c.k, q, 0.45, 0.7); o.x = px; o.z = pz; const r = 1 - Math.exp(-9 * dt), nx = c.x + (o.x - c.x) * r, nz = c.z + (o.z - c.z) * r; if (dt > 0) { c.vx = (nx - c.x) / dt; c.vz = (nz - c.z) / dt; } c.x = nx; c.z = nz; }
    // ---- the host settles what nobody answers
    if (juiz() && !parou && !cego && L.voo() === v && t > v.t0 + v.T + (vivo(v.k) ? R.JUIZ : 350) && t - acordou > 900 && (v.k !== eu || a.tarde)) {
      const surdo = corpos.some(c => c !== me && c.k !== v.k && vivo(c.k) && t - c.ouvi > 1300 && t < v.t0 + v.T + 4500); // my own network may be the one that is down: wait to hear the others
      if (!surdo && L.cai(t, 1, pode, proximo())) { manda(pacote(3)); diz('queda', { e: L.R.at(-1) }); noAr(); }
    }
    if (me && !parou && !cego && t > -1500) fluxo(pacote(1));
  }
  function mudou(r0, n0) { // news that changed the ledger -> what the scene shows
    if (L.R.length > r0) diz('queda', { e: L.R.at(-1) }); else if (L.C.length && (L.C.length !== n0 || L.R.length < r0)) { const h = L.C.at(-1); diz('toque', { k: h[0], tipo: h[7], h }); } noAr();
  }
  return {
    L, corpos, agora, peso, espera, bola, noAr, passo, get segura() { return segura; }, get salto() { return salto; }, get arma() { return arma; },
    /** Run to a point of the sand (the computer). */
    vai(x, z) { if (me && !me.auto) me.meta = { x, z }; },
    guia(x, z) { if (!me) return; me.meta = null; me.auto = false; const l = Math.hypot(x, z); me.gx = l > 1 ? x / l : x; me.gz = l > 1 ? z / l : z; },
    /** A flick: direction on the floor. While the ball comes to me it is kept until my hit (a new one replaces it); a moment before the ball is mine it waits for it. */
    corta(x, z) { if (!me || parou) return false; const l = Math.hypot(x, z), a = noAr(); if (l < 1e-6) return false; const m = { x: x / l, z: z / l, t: agora() }; if (a.minha && !a.tarde) { mirar(m); return true; } cedo = m; return false; },
    recebe(k, d, atraso = 0) {
      const c = corpos[k]; if (!c || c === me || !d || typeof d !== 'object') return; const t = agora(); c.ouvi = t; if (Number.isFinite(atraso)) c.atraso += (cl(atraso, 0, 400) - c.atraso) * 0.15;
      if (Array.isArray(d.m) && d.m.length === 5 && d.m.every(v => Number.isFinite(v) && Math.abs(v) < 2000)) { const f = cl(atraso, 0, 250) / 1000, [x, z, vx, vz, cai] = d.m.map((v, i) => (i < 4 ? v / 100 : v)); c.alvo = { x: x + vx * f, z: z + vz * f, vx, vz }; c.deitado = !!cai; }
      if (parou && L.fim()) return; const r0 = L.R.length, n0 = L.C.length; if (L.junta(d.b, d.r, d.c, t)) mudou(r0, n0); else if (!cego && corpos.find(o => o !== c && vivo(o.k)) === me && Number.isInteger(d.b) && Array.isArray(d.r) && d.b + d.r.length < L.R.length - 1 && t - (c.ajuda || -1e9) > 700) { c.ajuda = t; manda(pacote(99)); } // somebody is behind: the whole list
    },
    para() { parou = true; if (me) me.gx = me.gz = 0; }, tudo: () => pacote(99),
    restaura(d) { if (!d || typeof d !== 'object') return; const r0 = L.R.length, n0 = L.C.length; if (L.junta(d.b, d.r, d.c, agora())) { ar = null; if (L.R.length !== r0 || L.C.length !== n0) noAr(); } },
  };
}

/** The computer: sees a flight late, judges the spot a little wrong, corrects on the way, aims now and then. h 0..1. Call about 8 times a second; it moves the same thumb a person has. */
export function criarRobo(mesa, eu, q, S = Math.random) {
  let voo = null, em = 0, ex = 0, ez = 0, quer = false; const casa = R.base(eu, q), sino = () => (S() + S() + S() - 1.5) * 1.15;
  return (h) => {
    const t = mesa.agora(), a = mesa.noAr(), v = a.v;
    if (v !== voo) { voo = v; em = t + (330 - 90 * h) * (0.7 + S() * 0.6) + (S() < 0.08 - 0.05 * h ? 350 : 0); const e = 0.7 - 0.3 * h; ex = sino() * e; ez = sino() * e; quer = S() < 0.3 + 0.3 * h; }
    if (t < em) return; const falta = Math.max(0.3, Math.min(1, (a.fim - t) / 900)), x = a.minha ? v.x1 + ex * falta : casa[0] + ex, z = a.minha ? v.z1 + ez * falta : casa[1] + ez; mesa.vai(x, z);
    if (a.minha && quer && a.fim - t < 260) { quer = false; let m = null, mv = -1; for (let i = 0; i < 3 + 13 * h; i++) { const g = S() * 6.283, p = R.mira(eu, q, v.x1, v.z1, Math.sin(g), Math.cos(g), mesa.peso, (k) => mesa.corpos[k]); if (!p) continue; const c = mesa.corpos[p.k], n = Math.hypot(c.x - p.x, c.z - p.z) + (q > 2 ? mesa.espera(p.k) * 0.6 : 0); if (n > mv) { mv = n; m = g; } } if (m !== null) mesa.corta(Math.sin(m), Math.cos(m)); }
  };
}
