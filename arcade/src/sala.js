// sala.js: rules of a room for 2 to 4 phones. Pure logic: no DOM, no sockets, no real clock
// (testes/sala.test.mjs runs it with fake phones and a fake network).
//
// One seat is the host: it holds the official state and broadcasts it ('sala'). Everybody keeps a
// full copy, so when the host leaves, locks the phone or dies, the next seat takes over with
// term + 1. The highest term always wins: an old host that wakes up becomes a normal player.
//
// ROOM CLOCK: every phone knows the offset between its clock and the room's. A new host carries
// on with the same room clock, so a running countdown or match does not notice the change.
//
// State (short keys, it travels a lot):
//   t term · r revision · h host id · s seats [{i id, n name, w mascot, p page nonce, on}]
//   p proposal {k key, g game, b by, s accepted ids, x refused ids, f start deadline | null, e expiry} | null
//   m match {k key, g game, j player ids, t0 start, d duration, ok ids that tapped "pronto"} | null
export const PROTO = 10, LUGARES = 4;
export const MASCOTES = ['bolota', 'faisca', 'onda', 'broto'];
export const TEMPO = {
  BATIDA: 4000,        // host state / player presence while nothing happens
  OI: 1500,            // hello, until seated
  SOZINHO: 8000,       // a match with a single player left ends after this (time to come back from a glance at a notification)
  SUMIU: 10000,        // silent player is shown as away
  SEM_ANFITRIAO: 10000, FILA: 3000, // silent host: next in line waits this, the one after FILA more...
  RETOMA: 3000,        // the previous host itself, coming back to a room nobody runs
  DESPEJO: 30000,      // a full room gives an away seat to a newcomer after this
  JANELA: 5000, PROPOSTA: 30000, CONTAGEM: 11000, PRONTOS: 3200, // instructions + 3, 2, 1; shorter once everybody tapped "pronto"
  CONGELOU: 3000,
};
const limpo = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) || 'Jogador';
const copia = (o) => JSON.parse(JSON.stringify(o));

export function criarSala({ eu, pagina, nome, mascote, enviar, agora, jogos, mudou = () => {}, log = () => {} }) {
  const dur = (g, n = 2) => (!Object.hasOwn(jogos, g) ? 0 : typeof jogos[g] === 'function' ? jogos[g](n) : jogos[g]);
  // A state from the network is rebuilt field by field: nothing strange gets in (null = refuse it).
  const ehId = (x) => typeof x === 'string' && /^[\w-]{2,20}$/.test(x), ids = (l) => (Array.isArray(l) ? l.filter(ehId).slice(0, LUGARES) : []), num = Number.isFinite;
  function valida(o) {
    if (!o || !Array.isArray(o.s) || !o.s.length || o.s.length > LUGARES || !ehId(o.h) || !Number.isInteger(o.t) || o.t < 1 || o.t > 1e6 || !Number.isInteger(o.r)) return null;
    const s = []; for (const c of o.s) { if (!c || !ehId(c.i) || s.some(x => x.i === c.i)) return null; s.push({ i: c.i, n: limpo(c.n), w: MASCOTES.includes(c.w) ? c.w : MASCOTES[0], p: String(c.p).slice(0, 12), on: c.on ? 1 : 0 }); }
    const p = o.p && ehId(String(o.p.k)) && dur(o.p.g) && ehId(o.p.b) && num(o.p.e) && (o.p.f === null || num(o.p.f)) ? { k: o.p.k, g: o.p.g, b: o.p.b, s: ids(o.p.s), x: ids(o.p.x), f: o.p.f, e: o.p.e } : null;
    const j = o.m && ids(o.m.j), m = o.m && ehId(String(o.m.k)) && dur(o.m.g) && j.length > 1 && num(o.m.t0) && o.m.d > 0 && o.m.d <= dur(o.m.g, 4) ? { k: o.m.k, g: o.m.g, j, t0: o.m.t0, d: o.m.d, ok: ids(o.m.ok) } : null;
    return { t: o.t, r: o.r, h: o.h, s, p, m };
  }
  let st = null, off = 0, amostras = [], visto = {}, saiu = {}, ultimoAnf = 0, ultimaBatida = 0, ultimoOi = -1e9, ultimoTick = null, sincAte = 0, ultimoRel = 0;
  let entrando = false, sentei = false, aviso = null, naRede = false, ausente = false, ecos = {}, respondi = -1e9, conectouEm = 0, entreiEm = 0;
  const S = {};
  const sala = () => agora() + off, cadeira = (i) => st && st.s.find(x => x.i === i), souAnf = () => !!st && sentei && st.h === eu && !aviso;
  const avisar = (a) => { if (aviso !== a) { aviso = a; mudou(); } };

  // ---- sending
  function batida(extra) {
    if (!souAnf() || !naRede || ausente) return;
    const n = agora(), e = {}; for (const [i, [a, em]] of Object.entries(ecos)) e[i] = [a, Math.round(n - em)]; ecos = {};
    enviar('sala', { v: PROTO, st, c: sala(), e, ...extra }); ultimaBatida = n;
  }
  function oficial(fn) { if (!souAnf()) return; const k = st.p && st.p.k; fn(); if (k && (!st.p || st.p.k !== k)) fechadas = [k, ...fechadas].slice(0, 8); st.r++; mudou(); batida(); } // every change by the host goes out at once
  const oi = () => { enviar('oi', { v: PROTO, n: nome, w: mascote }); ultimoOi = agora(); };

  // ---- clock: keep the offset of the fastest of the last samples
  function relogio(a, preso, c) {
    const n = agora(), rtt = n - a - preso; if (rtt < 0 || rtt > 5000) return;
    amostras.push({ rtt, off: c + rtt / 2 - n }); if (amostras.length > 16) amostras.shift();
    off = amostras.reduce((x, y) => (y.rtt < x.rtt ? y : x)).off; S.rtt = rtt;
  }

  // ---- host duties
  function assumir(motivo) {
    const n = agora(), velho = st.h; st = copia(st); st.t++; st.r++; st.h = eu;
    for (const c of st.s) { if (c.i === eu) { c.p = pagina; c.on = 1; } else if (c.i === velho) { c.on = 0; saiu[velho] = n; } visto[c.i] = n; }
    amostras = []; ecos = {}; log('assumi a sala: ' + motivo); avaliar(); mudou(); batida();
  }
  function sentar(id, p, msg) {
    const n = agora(); let c = cadeira(id); visto[id] = n;
    if (c && c.p === p && c.on) return batida(); // already in: answer so it learns the state
    if (!c && st.s.length >= LUGARES) {
      const fora = st.s.filter(x => !x.on && x.i !== eu && n - (saiu[x.i] ?? n) > TEMPO.DESPEJO).sort((a, b) => saiu[a.i] - saiu[b.i])[0];
      if (!fora) return enviar('cheia', { to: id, tp: p });
      remover(fora.i);
    }
    oficial(() => {
      if (!c) { const usados = st.s.map(x => x.w); c = { i: id, w: MASCOTES.includes(msg.w) && !usados.includes(msg.w) ? msg.w : MASCOTES.find(x => !usados.includes(x)) }; st.s.push(c); }
      c.n = limpo(msg.n); c.p = p; c.on = 1; delete saiu[id]; avaliar();
    });
  }
  function remover(id) { st.s = st.s.filter(x => x.i !== id); if (st.p) { st.p.s = st.p.s.filter(x => x !== id); if (st.p.b === id) st.p = null; } delete visto[id]; delete saiu[id]; }
  // Start rule: 2 accepted opens a 5 s window; nobody left to decide starts at once.
  function avaliar() {
    const p = st.p; if (!p) return; const n = sala(), on = st.s.filter(c => c.on).map(c => c.i), sim = p.s.filter(i => on.includes(i)), falta = on.filter(i => !p.s.includes(i) && !p.x.includes(i));
    if (sim.length >= 2 && (!falta.length || (p.f != null && n >= p.f))) { st.m = { k: p.k, g: p.g, j: sim.slice(0, LUGARES), t0: Math.round(n + TEMPO.CONTAGEM), d: dur(p.g, Math.min(LUGARES, sim.length)), ok: [] }; st.p = null; }
    else if (sim.length < 2) { p.f = null; if (n > p.e || (on.length > 1 && !falta.length) || !on.includes(p.b)) st.p = null; }
    else if (p.f == null) p.f = Math.round(n + TEMPO.JANELA);
  }
  function pedido(id, ev, m) { // a wish from a seated player (or from the host itself)
    const c = cadeira(id); if (!c || !souAnf()) return; const p = st.p;
    if (ev === 'quero' && !p && !st.m && dur(m.g) && ehId(String(m.k)) && !fechadas.includes(m.k)) oficial(() => { st.p = { k: String(m.k).slice(0, 12), g: m.g, b: id, s: [id], x: [], f: null, e: Math.round(sala() + TEMPO.PROPOSTA) }; });
    if (ev === 'pronto' && st.m && st.m.k === m.k && st.m.j.includes(id) && !st.m.ok.includes(id)) oficial(() => { const q = st.m; q.ok.push(id); if (q.j.every(i => q.ok.includes(i) || !cadeira(i)?.on)) q.t0 = Math.min(q.t0, Math.round(sala() + TEMPO.PRONTOS)); });
    if (ev === 'topo' && p && p.k === m.k && !p.s.includes(id)) oficial(() => { p.x = p.x.filter(i => i !== id); p.s.push(id); avaliar(); });
    if (ev === 'nao' && p && p.k === m.k && !p.x.includes(id)) oficial(() => { if (p.b === id) st.p = null; else { p.s = p.s.filter(i => i !== id); p.x.push(id); avaliar(); } });
  }
  // A wish can get lost on the way: repeat it until the room's state shows it (or it no longer makes sense).
  let desejos = [], fechadas = []; // keys of proposals already over: a repeated wish must not bring one back
  const querer = (ev, m) => { if (souAnf()) return pedido(eu, ev, m); enviar(ev, m); desejos = desejos.filter(d => d.ev !== ev && !(d.ev === 'topo' && ev === 'nao') && !(d.ev === 'nao' && ev === 'topo')); desejos.push({ ev, m, em: agora(), ate: agora() + 5000 }); };
  const atendido = ({ ev, m }) => { const p = st.p, q = st.m; return ev === 'quero' ? !!p || !!q : ev === 'pronto' ? !q || q.k !== m.k || q.ok.includes(eu) : !p || p.k !== m.k || (ev === 'topo' ? p.s : p.x).includes(eu); };
  function repetir(n) { if (!desejos.length || !st) return; desejos = desejos.filter(d => n < d.ate && !atendido(d)); for (const d of desejos) if (n - d.em > 500) { d.em = n; if (souAnf()) pedido(eu, d.ev, d.m); else enviar(d.ev, d.m); } }

  // ---- messages in
  S.receber = (ev, m, de, pag) => {
    if (!entrando || aviso === 'outra-aba' || !naRede) return; const n = agora();
    if (de === eu) { // the same person on another page: the newest one wins
      if (ev === 'oi' && pag !== pagina && sentei) { log('aberta em outra aba'); sentei = false; avisar('outra-aba'); }
      return;
    }
    if (ev === 'sala') {
      if (m.v !== PROTO) return avisar('versao');
      const o = valida(m.st); if (!o || de !== o.h || !num(m.c)) return;
      const melhor = !st || o.t > st.t || (o.t === st.t && (o.h === st.h ? o.r >= st.r : o.h < st.h));
      if (!melhor) { if (souAnf() && n - respondi > 500) { respondi = n; batida(); } return; }
      const mudouAnf = !st || st.h !== o.h, igual = st && st.t === o.t && st.r === o.r; if (mudouAnf) { amostras = []; sincAte = n + 2500; } if ((o.p && !(st && st.p)) || (o.m && !(st && st.m))) sincAte = n + 3000; // a busy phone answers late: sample again right before it matters
      st = o; ultimoAnf = n; visto = {}; if (!amostras.length && (!sentei || !S.rtt)) off = m.c - n; const e = m.e && m.e[eu]; if (e) relogio(e[0], e[1], m.c);
      const c = cadeira(eu);
      if (c && c.p === pagina) { sentei = true; mascote = c.w; if (aviso) aviso = null; if (!c.on && !ausente) oi(); }
      else if (c && sentei) { sentei = false; return avisar('outra-aba'); }
      else if (!c && sentei) { sentei = false; if (entrando) oi(); }
      if (!igual) mudou(); return;
    }
    if (ev === 'cheia') { if (m.to === eu && m.tp === pagina && !sentei) avisar('cheia'); return; }
    if (ev === 'rem') { if (m.to === eu && m.tp === pagina && st && de === st.h) relogio(m.a, 0, m.c); return; }
    if (ev === 'tchau' || ev === 'passo') { // leaving for good / screen locked
      if (!st) return;
      if (de === st.h && !souAnf()) { const fila = st.s.filter(c => c.on && c.i !== de).map(c => c.i), k = fila.indexOf(eu); if (k === 0 && sentei) { assumir('o anfitrião saiu'); if (ev === 'tchau') oficial(() => remover(de)); else saiu[de] = n; } else ultimoAnf = n; }
      else if (souAnf() && cadeira(de)) oficial(() => { if (ev === 'tchau') remover(de); else { cadeira(de).on = 0; saiu[de] = n; } avaliar(); });
      return;
    }
    if (!souAnf()) return;
    if (ev === 'oi') { if (m.v !== PROTO) return batida(); return sentar(de, pag, m); }
    const c = cadeira(de); if (!c || c.p !== pag) return; visto[de] = n; if (!c.on) oficial(() => { c.on = 1; delete saiu[de]; });
    if (ev === 'aqui') ecos[de] = [m.a, n];
    else if (ev === 'rel') enviar('rem', { to: de, tp: pag, a: m.a, c: sala() });
    else pedido(de, ev, m);
  };

  /** Any message of a match is a sign of life too: somebody who is playing is here, even if a few of the slow ones ('aqui', 'sala') got lost. */
  S.ouvi = (de, pag) => {
    if (!st || !entrando || ausente || de === eu) return; const n = agora(); if (!souAnf()) { if (de === st.h) ultimoAnf = n; return; }
    const c = cadeira(de); if (!c || c.p !== pag) return; visto[de] = n; if (!c.on && n - (saiu[de] ?? -1e9) > 1500) oficial(() => { c.on = 1; delete saiu[de]; }); // right after 'passo' the last messages are still landing
  };

  // ---- time passing (call ~4x per second, never from requestAnimationFrame)
  S.tick = () => {
    const n = agora(), pulo = ultimoTick != null && n - ultimoTick > TEMPO.CONGELOU; ultimoTick = n;
    if (pulo) { ultimoAnf = n; for (const i in visto) visto[i] = n; if (naRede && entrando && !souAnf()) oi(); } // the page was frozen: judge nobody by our own absence
    if (!entrando || !naRede || ausente || aviso === 'outra-aba') return;
    repetir(n);
    if (souAnf()) {
      const sumidos = st.s.filter(c => c.i !== eu && c.on && n - (visto[c.i] ?? n) > TEMPO.SUMIU); for (const c of st.s) visto[c.i] ??= n;
      if (sumidos.length) oficial(() => { for (const c of sumidos) { c.on = 0; saiu[c.i] = n; } avaliar(); });
      if (st.p) { const a = JSON.stringify(st.p); avaliar(); if (JSON.stringify(st.p) !== a) oficial(() => {}); }
      if (st.m && sala() > st.m.t0 + st.m.d) oficial(() => { st.m = null; });
      if (st.m && st.m.j.filter(i => { const c = cadeira(i); return c && (c.on || n - (saiu[i] ??= n) < TEMPO.SOZINHO); }).length < 2) oficial(() => { st.m = null; });
      if (n - ultimaBatida >= (st.p || (st.m && sala() < st.m.t0) ? 1000 : TEMPO.BATIDA)) batida(); return; // while people decide, a lost state must not cost anybody the match
    }
    if (!sentei && n - ultimoOi >= TEMPO.OI && aviso !== 'versao') oi();
    if (sentei) {
      if (n - ultimaBatida >= TEMPO.BATIDA) { enviar('aqui', { a: n }); ultimaBatida = n; }
      if (n < sincAte && n - ultimoRel > 400) { enviar('rel', { a: n }); ultimoRel = n; }
    }
    if (st && cadeira(eu)) { // nobody running the room?
      const fila = st.s.filter(c => (c.on || c.i === eu) && c.i !== st.h).map(c => c.i), dono = st.h === eu, espera = dono ? TEMPO.RETOMA : TEMPO.SEM_ANFITRIAO + Math.max(0, fila.indexOf(eu)) * TEMPO.FILA;
      if (n - Math.max(ultimoAnf, conectouEm) > espera) { sentei = true; aviso = null; assumir(dono ? 'voltei e a sala estava parada' : 'anfitrião em silêncio'); }
    }
    S.vazia = !st && n - Math.max(entreiEm, conectouEm) > 8000;
  };

  // ---- actions
  S.criar = () => { const n = agora(); off = Date.now() - n; entrando = sentei = true; entreiEm = n; st = { t: 1, r: 1, h: eu, s: [{ i: eu, n: limpo(nome), w: MASCOTES.includes(mascote) ? mascote : MASCOTES[0], p: pagina, on: 1 }], p: null, m: null }; mudou(); batida(); };
  S.entrar = (guardado) => { const n = agora(); entrando = true; entreiEm = ultimoAnf = n; const antes = guardado && valida(guardado.st); if (antes && antes.s.some(c => c.i === eu)) { st = antes; off = Date.now() - n + (guardado.dif || 0); } sentei = false; if (naRede) oi(); };
  S.rede = (ok) => { if (ok === naRede) return; naRede = ok; const n = agora(); if (ok) { conectouEm = ultimoAnf = n; for (const i in visto) visto[i] = n; if (entrando) { if (souAnf()) batida(); else oi(); } } mudou(); };
  S.esconder = () => { if (ausente || !entrando) return; if (naRede && sentei) enviar('passo', {}); ausente = true; }; // send BEFORE the phone freezes us
  S.mostrar = () => { if (!ausente) return; ausente = false; const n = agora(); ultimoTick = n; ultimoAnf = n; for (const i in visto) visto[i] = n; if (naRede && entrando) { if (souAnf() && st.s.filter(c => c.on).length < 2) batida(); else oi(); } };
  S.sair = () => { if (naRede && st) enviar('tchau', {}); entrando = sentei = false; st = null; aviso = null; mudou(); };
  S.propor = (g) => querer('quero', { g, k: Math.random().toString(36).slice(2, 8) });
  S.topar = () => st && st.p && querer('topo', { k: st.p.k }); S.recusar = () => st && st.p && querer('nao', { k: st.p.k });
  S.pronto = () => st && st.m && querer('pronto', { k: st.m.k });
  S.encerrar = (k) => { if (souAnf() && st.m && st.m.k === k) oficial(() => { st.m = null; }); }; // a game that ends before its time
  S.guardar = () => (st ? { st, dif: off - (Date.now() - agora()) } : null); // room clock relative to the wall clock
  Object.defineProperties(S, { estado: { get: () => st }, anfitriao: { get: souAnf }, sentado: { get: () => sentei }, aviso: { get: () => aviso }, relogio: { get: sala }, mascote: { get: () => mascote }, online: { get: () => naRede } });
  return S;
}
