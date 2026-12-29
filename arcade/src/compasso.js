// compasso.js: live physics shared by 2 to 4 phones. Generic: used by piao.js, meant for any game where bodies push each other.
//
// Every phone runs the same simulation, in steps of 1/60 s of room time. A command is stamped with the step where it starts to
// count, 80 ms ahead, on every phone, its owner's included. When a command arrives after its step, the phone goes back to that
// step and plays the past again (state history of 1.6 s). About 4 times per second the host sends the state of 0.45 s ago, which
// by then no late command can change: whoever differs takes it and replays from there. What the eye sees is the state plus a
// correction that fades out; that correction never enters the physics.
//
// The game gives:
//   q, eu (my index, -1 = spectator)      hz (messages per second, on average)
//   inicio() -> state                     passo(s, cmds, n)  one step, in place; pure: + - * / sqrt only, no clock, no Math.random
//   copia(from, to)                       fecha(s) -> small array for the network; abre(array, base, n) -> state, or null if it is garbage
//   limpa(v) -> clean command or null     parado, saiu: the command of somebody who did nothing yet, who went away
//   muda(a, b) -> how different two commands are (0 = same, 1 or more = send now)
//   marco(s) -> number                    changes when something important happens: everybody speaks at once, the host settles it at once
//   corpos, onde(s, i, out)               what is drawn: `dim` numbers per body; `voltas`: which of them are angles
//   salto(a, b) -> true when the state moved a body on purpose (put something like the round number in `onde`): no smoothing there
//   teto                                  how fast the eye may be corrected, units per second
//   enviar(d), anfitriao(), presente(k)
// comanda(v, phase) at the very moment the finger moves; every frame anda(phase, dt), then ve(i). Rules read `firme` (nothing can change it any more);
// drawing reads `estado` (the present, may still be corrected). certo(n): can what I see at step n still change? Ask before showing
// anything that would look silly undone; the answer follows the delay of the moment.
export const MS = 1000 / 60;
export const ADIANTA = 5; // steps from the finger to the physics: 83 ms
const GUARDA = 96, FIRME = 27, FOTO = 250, LISTA = 5; // states kept; age of the host's state; ms between them; commands per message
const FOLGA = 84, ESPERA = 118; // ms between two commands: at once for a big change, or for a small one
const FUTURO = 60, PASSADO = 900; // steps: a state from the network further than this from the room clock is refused

export function criarCompasso(o) {
  const { q, eu, passo, copia, fecha, limpa, muda, corpos, onde, marco = () => 0, dim = 2, voltas = [], hz = 8, teto = 14 } = o;
  const S = Array.from({ length: GUARDA }, () => o.inicio()), em = (n) => S[((n % GUARDA) + GUARDA) % GUARDA];
  const lista = Array.from({ length: q }, () => [{ n: -1e9, v: o.parado }]); // commands by player, oldest first; the first one is in force
  const cmds = new Array(q), firme = o.inicio(), medida = { voltou: 0, passos: 0, foto: 0, enviadas: 0 };
  let agora = 0, antigo = 0, sujo = Infinity, relogio = null, firmeEm = 0, guardado = null; // present step, oldest state kept, first step to redo
  let quero = o.parado, queroEm = 0, dado = o.parado, dadoEm = -1e9, enviei = -1e9, repete = 0, fichas = 4, fichasEm = 0, quadroMs = 16, fotoEm = -1e9, t = 0; // times in room ms
  let marcoVi = 0, marcoFirme = 0, urge = false; const ouvi = new Array(q).fill(0), atrasos = []; // how far each player's commands are known; last delays, in steps
  const viz = new Float64Array(corpos * dim), erro = new Float64Array(corpos * dim), A = new Float64Array(dim), B = new Float64Array(dim), antes = new Float64Array(corpos * dim);
  const curto = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2, hora = () => Math.floor((relogio || 0) / MS);

  const vale = (k, n) => { const L = lista[k]; let i = L.length - 1; while (i > 0 && L[i].n > n) i--; return L[i]; };
  function por(k, n, v) { // false when it was already known
    const L = lista[k]; let i = L.length; while (i > 0 && L[i - 1].n > n) i--;
    if (i === 0 || L[i - 1].n === n) return false; // older than what the host already settled, or repeated
    L.splice(i, 0, { n, v }); if (n < agora) sujo = Math.min(sujo, n); return true;
  }
  function esquece() { for (const L of lista) while (L.length > 1 && L[1].n <= antigo) L.shift(); }
  function simula(ate) {
    for (; agora < ate; agora++) {
      for (let k = 0; k < q; k++) cmds[k] = vale(k, agora).v;
      const s = em(agora + 1); copia(em(agora), s); passo(s, cmds, agora); medida.passos++;
    }
    antigo = Math.max(antigo, agora - GUARDA + 1);
  }
  // Go back to the first changed step and come again. The eye keeps what it was seeing and drifts to the new truth.
  const olha = () => { const s = em(agora); for (let i = 0; i < corpos; i++) { onde(s, i, A); antes.set(A, i * dim); } };
  function refaz() {
    if (sujo >= agora) { sujo = Infinity; return; }
    olha(); const fim = agora; medida.voltou = Math.max(medida.voltou, agora - Math.max(antigo, sujo)); agora = Math.max(antigo, sujo); sujo = Infinity; simula(fim); compara();
  }
  function compara() {
    const s = em(agora);
    for (let i = 0; i < corpos; i++) {
      onde(s, i, A); for (let d = 0; d < dim; d++) B[d] = antes[i * dim + d];
      if (o.salto && o.salto(B, A)) { erro.fill(0, i * dim, i * dim + dim); continue; }
      for (let d = 0; d < dim; d++) { const x = B[d] - A[d]; erro[i * dim + d] += voltas.includes(d) ? curto(x) : x; }
    }
  }

  // ---- out
  const pacote = () => lista[eu].filter(c => c.n > -1e8).slice(-LISTA).map(c => [c.n, c.v]);
  function manda(comFoto) {
    const d = {}; if (eu >= 0) { d.i = pacote(); d.n = Math.floor(t / MS); }
    if (comFoto) { d.f = foto(); fotoEm = t; }
    enviei = t; fichas--; medida.enviadas++; o.enviar(d);
  }
  function foto() {
    if (sujo < Infinity) refaz();
    const n = Math.max(antigo, agora - FIRME, Math.min(agora, firmeEm)); copia(em(n), firme); firmeEm = n; medida.foto++; marcoFirme = marco(firme);
    return [n, fecha(firme), lista.map((_, k) => { const c = vale(k, n); return [Math.max(-1e9, c.n), c.v]; })];
  }
  const carona = () => o.anfitriao() && t - fotoEm > FOTO * 0.75; // the state travels with the host's own commands when it can
  /** My newest wish becomes a command as soon as the quota allows. Its step comes from the moment it was due, not from the frame: a slow phone gains and loses nothing. */
  function comando() {
    if (eu < 0) return false; const m = muda(dado, quero); if (!(m > 0) || fichas < 1) return false;
    const devia = Math.max(queroEm, dadoEm + (m >= 1 ? FOLGA : ESPERA)); if (devia > t) return false;
    // The finger answers what the screen showed, and a slow screen shows it later: up to 25 ms are given back.
    const quando = Math.max(devia, t - 60) - Math.min(25, Math.max(0, quadroMs / 2 - 8));
    dado = quero; dadoEm = Math.max(devia, t - 60); repete = 0; por(eu, Math.max(Math.floor(quando / MS) + ADIANTA, lista[eu].at(-1).n + 1), dado); manda(carona()); return true;
  }
  function relojoeiro(f) { if (f < t - 500) { dadoEm = enviei = fotoEm = -1e9; fichasEm = f; } t = f; fichas = Math.min(4, fichas + Math.max(0, f - fichasEm) / 1000 * hz); fichasEm = Math.max(f, fichasEm); } // the room clock may be corrected backwards
  function fala() {
    const dono = o.anfitriao(), m = marco(em(agora)); if (m !== marcoVi) { marcoVi = m; urge = true; }
    if (dono) for (let k = 0; k < q; k++) if (k !== eu && !o.presente(k) && muda(lista[k].at(-1).v, o.saiu) > 0) por(k, Math.max(agora, lista[k].at(-1).n + 1), o.saiu); // whoever left lets go of the stick
    if (comando()) { urge = false; return; }
    if (eu >= 0 && fichas >= 1 && (urge ? t - enviei > FOLGA : t - enviei > (repete ? 600 : 130))) { if (!urge) repete++; urge = false; manda(carona()); return; } // the last word again: a loss heals by itself
    if (!dono) return; const n = Math.max(antigo, agora - FIRME); // alone only when no command came to carry it: the host's hand is as quick as the others'
    if (t - fotoEm >= FOTO * 1.5 || (n > firmeEm && marco(em(n)) !== marcoFirme && fichas >= 1 && t - enviei > FOLGA)) manda(true);
  }

  // ---- in
  const inteiro = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
  function adota(f, tudo) {
    if (!Array.isArray(f)) return false; const [n, x, c] = f, h = hora(); // never a step far from the room clock: neither ancient (endless replay) nor future (frozen game); and what is settled never goes back (messages arrive out of order)
    if (!inteiro(n, 0, h + FUTURO) || n < (tudo ? h - PASSADO : Math.max(antigo, firmeEm)) || !Array.isArray(c) || c.length !== q) return false;
    const base = n <= agora && n >= antigo ? em(n) : null; let novo, vs;
    try { novo = o.abre(x, base || em(agora), n); vs = c.map(p => (Array.isArray(p) && inteiro(p[0], -1e9, n) ? { n: p[0], v: limpa(p[1]) } : null)); } catch { return false; }
    if (!novo || vs.some(p => !p || p.v === null)) return false;
    copia(novo, firme); firmeEm = n;
    for (let k = 0; k < q; k++) { // the commands in force there; newer ones stay
      const L = lista[k], meu = vale(k, n); if (muda(meu.v, vs[k].v) > 0) sujo = Math.min(sujo, n);
      let i = 0; while (i < L.length && L[i].n <= n) i++; L.splice(0, i, vs[k]);
      if (k === eu && muda(vs[k].v, dado) > 0 && L.length === 1) dado = vs[k].v; // the host never got my last command: say it again as a new one
    }
    if (!base) { olha(); copia(novo, em(n)); agora = antigo = n; sujo = Infinity; compara(); } // ahead of us (page was asleep, or has just opened): start from there
    else if (JSON.stringify(fecha(base)) !== JSON.stringify(x)) { copia(novo, base); antigo = n; sujo = Math.min(sujo, n); }
    esquece(); return true;
  }
  function receber(k, d, doAnfitriao) {
    if (!d || typeof d !== 'object') return; const h = hora();
    if (k >= 0 && k < q && k !== eu) {
      if (Array.isArray(d.i)) for (const c of d.i.slice(-LISTA)) {
        if (!Array.isArray(c) || !inteiro(c[0], 0, h + FUTURO)) continue; const v = limpa(c[1]); if (v === null) continue;
        let n = c[0]; const ult = lista[k].at(-1);
        if (o.anfitriao() && n < firmeEm) { if (n <= ult.n || muda(ult.v, v) === 0) continue; n = firmeEm; } // too late for its own step: counts from the first step still open
        if (por(k, n, v)) { atrasos.push(h - c[0] + ADIANTA); if (atrasos.length > 40) atrasos.shift(); }
      }
      if (inteiro(d.n, 0, h + FUTURO)) ouvi[k] = Math.max(ouvi[k], d.n + ADIANTA - 4); // whatever comes next from this player starts later than this
    }
    if (doAnfitriao && d.f && !o.anfitriao()) adota(d.f);
  }
  /** Steps a command may take to reach me, beyond its own start: nearly the worst of the last ones. */
  const espera = () => { if (atrasos.length < 6) return 14; const L = atrasos.slice().sort((a, b) => a - b); return Math.max(0, L[Math.floor(L.length * 0.9)] - ADIANTA) + 1; };
  function certo(n) {
    if (n < firmeEm) return true; if (n >= agora) return false; let todos = true; for (let k = 0; k < q; k++) if (k !== eu && ouvi[k] < n && o.presente(k)) todos = false;
    return todos || agora - n > Math.min(FIRME + 6, espera());
  }

  // ---- every frame
  function anda(fase, dt) {
    const alvo = Math.max(0, fase); quadroMs += (dt * 1000 - quadroMs) * 0.05;
    if (relogio === null || Math.abs(alvo - relogio) > 220) relogio = alvo; else relogio += dt * 1000 + (alvo - relogio - dt * 1000) * Math.min(1, dt * 6); // the room clock is re-measured now and then: glide
    relogio = Math.max(0, relogio); const n = hora(); relojoeiro(alvo);
    if (guardado) { const g = guardado; guardado = null; adota(g, true); }
    if (agora > n + FUTURO) { copia(em(agora), em(n)); agora = antigo = n; sujo = Infinity; firmeEm = Math.min(firmeEm, n); } // never run ahead of the room
    if (sujo < Infinity) refaz();
    if (n - agora > PASSADO) { copia(em(agora), em(n)); agora = antigo = n; } // asleep for more than 15 s: hold still, the host's next state puts everything right
    simula(n); if (fase >= 0) fala(); esquece();
    const a = em(Math.max(antigo, agora - 1)), b = em(agora), u = Math.min(1, Math.max(0, relogio / MS - agora)), k = 1 - Math.exp(-11 * dt);
    for (let i = 0; i < corpos; i++) {
      onde(a, i, A); onde(b, i, B); const pulou = o.salto && o.salto(A, B);
      for (let d = 0; d < dim; d++) { const j = i * dim + d, x = voltas.includes(d) ? curto(B[d] - A[d]) : B[d] - A[d]; erro[j] -= Math.max(-teto * dt, Math.min(teto * dt, erro[j] * k)); viz[j] = (pulou ? B[d] : A[d] + x * u) + erro[j]; }
    }
  }
  return {
    anda, receber, medida, firme, certo, ve: (i) => viz.subarray(i * dim, i * dim + dim), erro: (i) => erro.subarray(i * dim, i * dim + dim),
    comanda(v, fase = t) { v = limpa(v); if (v === null) return; if (fase > t && fase < t + 1000) relojoeiro(fase); if (muda(quero, v) > 0) { quero = v; queroEm = t; } if (relogio !== null && t > 0) comando(); },
    get estado() { return em(agora); }, noPasso: (n) => (n >= antigo && n <= agora ? em(n) : null), get n() { return agora; }, get firmeEm() { return firmeEm; }, get comando() { return dado; }, get lista() { return lista; }, get espera() { return espera(); },
    resumo: () => ({ f: foto() }),
    restaurar(d) { if (!d || !Array.isArray(d.f)) return false; if (relogio === null) { guardado = d.f; return true; } return adota(d.f, true); },
    ultima() { if (o.anfitriao()) { firmeEm = agora; manda(true); } }, // the match is over: what the host has now is the truth
  };
}
