// naval.js: turns, network and feel of the naval battle. Rules: naval-regra.js. Stage: naval-cena.js.
// Facts only: `ini` (when the battle opened and every fleet) and `T` (numbered log: shots and who left, with their room time). Whoever has them computes the
// same seas, the same turn and the same score, so a lost, repeated or late message heals with the next one. Two different stories: vence().
import { WHO } from '../kit.js';
// With 3 or 4 people the big place always shows the one sea under attack: its owner stands behind it, whoever shoots stands by the cannon, the rest watch from the sides.
import { regras, SAIU, VOLTOU, AGUA, ACERTO, FUNDO, vence, esconderMs } from './naval-regra.js';
import { montar, planta, FOV } from './naval-cena.js';

const ABRE = 1100, prende = (v, a, b) => Math.min(b, Math.max(a, v)), mist = (a, b, k) => a + (b - a) * k, giro = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export async function criar(ctx) {
  const { THREE, arena, eu, joga, q, som, vibra, fase } = ctx, usados = new Set(), gente = ctx.jogadores.map(c => ({ ...c }));
  for (const c of gente) { if (usados.has(c.w) || !WHO[c.w]) c.w = Object.keys(WHO).find(w => !gente.some(o => o.w === w)) || c.w; usados.add(c.w); } // someone who left may come without a mascot
  const eus = gente.findIndex(c => c.i === eu), olho = Math.max(0, eus), rivais = gente.map((_, k) => k).filter(k => k !== olho), primeiro = Math.floor(ctx.semente('saida')() * q), ESC = esconderMs(ctx.duracao);
  const R = regras(q), { N, FROTA, TOTAL, VOO, VEZ, casasDe, frotaOk, sorteia, encaixa, apura, aberta, abertas, alcance, nota, escolhe } = R, NF = FROTA.length * 3, MUITOS = rivais.length > 1;
  const palco = arena.palcoDeJogo(), G = palco.grupo, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const placar = document.querySelector('.placar'), topo = (placar ? placar.getBoundingClientRect().top : 14) + 102, P = planta(innerWidth || 393, innerHeight || 852, topo, rivais.length, N), LIMITE = ctx.duracao - 1500; // topo: where the clock ends
  const C = montar({ THREE, palco, gente, olho, rivais, vejoMeu: eus >= 0, P, R });
  palco.camera({ pontos: [-1, 1].flatMap(x => [V(x * P.largo, 0, P.topo), V(x * P.largo, 0, P.base), V(x * P.largo, 0, P.radar.z + P.largoZ)]), el: P.el, fov: FOV, faixa: [topo / (innerHeight || 852), 0.968], margem: 0.99 });
  const sc = palco.luz && palco.luz.shadow.camera, antes = sc && [sc.left, sc.right, sc.top, sc.bottom]; if (sc) { Object.assign(sc, { left: -8, right: 8, top: 7.6, bottom: -7.6 }); sc.updateProjectionMatrix(); }

  // ---------------------------------------------------------------- facts
  let ini = null, T = [], E = null, vis = null, mostra = 0, fechado = false, foiFim = false, cheguei = 0; // E: all shots; vis: the shots already seen landing
  const F = gente.map((_, k) => sorteia(ctx.semente('frota' + k))), prontos = gente.map(() => false);
  const chato = (f) => f.flat(), inteiros = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isInteger), frotaDe = (a) => { if (!inteiros(a, NF)) return null; const f = FROTA.map((_, j) => j * 3).map(i => a.slice(i, i + 3)); return frotaOk(f) ? f : null; };
  const fatos = () => ({ i: [ini.c, ...ini.f.flatMap(chato)], t: T.flat() });
  function leFatos(d) {
    if (!d || !inteiros(d.i, 1 + NF * q) || !Array.isArray(d.t) || d.t.length > 500 || d.t.length % 2 || !d.t.every(Number.isInteger)) return null;
    const c = d.i[0], f = gente.map((_, k) => frotaDe(d.i.slice(1 + NF * k, 1 + NF * (k + 1)))); if (c < 0 || c > ESC + 60000 || f.some(x => !x)) return null;
    const t = []; for (let i = 0; i < d.t.length; i += 2) t.push([d.t[i], d.t[i + 1]]);
    const novo = { c, f }; return t.every(x => x[1] <= LIMITE) && apura(primeiro, novo, t).ok ? { ini: novo, T: t } : null;
  }
  const historia = (x) => JSON.stringify(x.f);
  function recebeFatos(d) {
    const n = leFatos(d); if (!n) return;
    if (!ini) return adota(n.ini, n.T);
    if (n.ini.c !== ini.c || historia(n.ini) !== historia(ini)) { if (n.ini.c < ini.c || (n.ini.c === ini.c && historia(n.ini) < historia(ini))) adota(n.ini, n.T); return; } // two hosts opened the battle: the earliest one stands
    if (n.T.length !== T.length || n.T.some((x, i) => x[0] !== T[i][0] || x[1] !== T[i][1])) if (vence(n.T, T)) adota(ini, n.T);
  }
  function adota(i, t) {
    const mesma = ini && i.c === ini.c && historia(i) === historia(ini), comum = mesma && t.slice(0, mostra).every((x, k) => x[0] === T[k][0] && x[1] === T[k][1]) && t.length >= mostra;
    ini = i; T = t; E = apura(primeiro, ini, T); arrasto = null; if (botao) { botao.remove(); botao = null; }
    if (!mesma && eus >= 0) ini.f[eus].forEach((b, k) => C.poe(C.meus[k], b));
    if (!comum) { mostra = 0; voando = null; quemAtira = -1; olhado = turnoDe = -1; C.limpa(); vis = apura(primeiro, ini, []); for (const b of povo) if (b.boiando) { b.boiando.removeFromParent(); b.boiando = null; } pinta(true); }
    ctx.placar();
  }
  const casasDele = (id) => { const k = gente.findIndex(c => c.i === id), S = fechado ? E : vis; return k < 0 ? 0 : S ? R.total(S, k) : TOTAL; };
  const pontos = (id) => { const k = gente.findIndex(c => c.i === id); return fechado && E && k >= 0 ? nota(E, ini.f, k) : casasDele(id); }; // see total() in the rule; at the end a tie is broken
  const presente = (k) => gente[k].i === eu || ctx.online(gente[k].i);
  /** The player who acts for the absent: the host, or the first one still here when the host only watches. */
  const rejo = () => { if (!joga) return false; const h = gente.findIndex(c => c.i === ctx.idAnfitriao); return (h >= 0 && presente(h) ? h : gente.findIndex((_, k) => presente(k))) === eus; };

  // ---------------------------------------------------------------- shots
  let meuTiro = -1, repete = 0, voando = null, mira = null;
  const podeAtirar = (f) => ini && E && !E.fim && !fechado && f >= E.abre && f < LIMITE, minhaVez = () => { const f = fase(); return joga && podeAtirar(f) && E.vez === eus && mostra === T.length; };
  // ---- one attack, one target
  /** olhado: whose sea is at the big place; quemAtira: who stands by the cannon; escolhido: my target in this turn; previa: the sea each of the others is looking at, [shots so far, target]. */
  let olhado = -1, quemAtira = -1, escolhido = -1, turnoDe = -1; const previa = gente.map(() => null);
  const alvoDaVez = () => { if (!MUITOS) return E.vez === olho ? rivais[0] : olho; const v = E.vez, p = v === eus ? [E.tiros, escolhido] : previa[v]; return p && p[0] === E.tiros && R.podeMirar(E, v, p[1]) ? p[1] : R.abreEm(E, v); };
  /** Puts a sea at the big place. */
  function olha(o, direto) {
    if (o === olhado || o < 0) return; olhado = o; C.vemMeu(o === olho, direto); if (o === olho) return;
    const j = rivais.indexOf(o); if (j !== C.dono) { C.mostra(j, direto); pinta(true); }
  }
  /** Which attack is on screen now: the bomb in the air, then its result, then what the next one is looking at. */
  function cena(f) {
    if (!MUITOS || !ini || revelou) return; if (voando) { noCanhao(voando.quem); return olha(voando.alvo); }
    if (mostra < T.length || E.fim || (f < E.abre && olhado >= 0)) return; if (turnoDe !== E.tiros) { turnoDe = E.tiros; escolhido = R.abreEm(E, eus); }
    noCanhao(E.vez); olha(alvoDaVez());
  }
  const noCanhao = (k) => { if (k !== quemAtira) { quemAtira = k; C.can.pinta(gente[k].w); } }; // the cannon wears the colour of whoever shoots
  /** Tapped on a mascot at the side: its sea opens at once. It does not cost the turn. */
  function escolhe1(o) { if (!R.podeMirar(E, eus, o) || o === escolhido) return false; escolhido = o; olha(o); som('dive_whoosh', {}); vibra(12); pula(povo[o], 4.5); ctx.enviarFluxo({ m: [E.tiros, o] }, 'm', 6); return true; }
  const bordaY = () => palco.naTela(0, 0, P.radar.z - N / 2 - 0.15)[1];
  function quemEm(p) { if (!MUITOS || p.y > bordaY() || p.y < topo - 40) return -1; let m = -1, d = 78; for (const o of R.alvos(E, eus)) { if (o === olhado) continue; const b = povo[o].base.position, e = Math.abs(palco.naTela(b.x, 0.6, b.z)[0] - p.x); if (e < d) { d = e; m = o; } } return m; }
  function atira(casa) { const o = alvoDaVez(); if (!aberta(E, E.vez, o, casa)) return false; anota(R.tiro(E.vez, o, casa)); return true; }
  function anota(entrada) {
    T = [...T, [entrada, Math.round(fase())]]; E = apura(primeiro, ini, T); meuTiro = T.length; ctx.enviar(fatos()); repete = performance.now() + 260; mira = null; C.miraEm(null); mostraTiros();
  }
  const letreiro = (t, sol, ms) => ctx.faixa(`<span style="position:relative;display:inline-block;top:${MUITOS ? 25 : 11.5}vh;font-size:.68em">${t}</span>`, '', sol, ms); // over the gap between the pools, never over the cells
  const auto = () => { const L = abertas(E, E.vez, alvoDaVez()); return L[Math.floor(Math.random() * L.length)]; };
  function mostraTiros() {
    while (!voando && mostra < T.length) {
      const [x, c] = T[mostra], { quem, alvo, casa } = R.le(x), falta = (c + VOO - fase()) / 1000, n = mostra; if (x >= SAIU) { aplica(n, falta < -4); continue; } if (falta < -1.6) { aplica(n, true); continue; } // old news: straight to the result
      const dur = Math.max(0.35, falta), cai = () => { if (voando && voando.n === n) { voando = null; aplica(n); } }; voando = { n, casa, quem, alvo }; cena(fase()); const casas = alcance(vis, casa);
      const b = povo[quem];
      if (MUITOS || quem === olho) { C.dispara(quem, casas, dur, cai); b.empurra(0, 1, 5); b.aperta(5); alegra(b, 0.35); }
      else { b.estica(7); alegra(b, 0.5); const de = maoDe(b); casas.forEach((x, i) => C.lanca(quem, de, C.lugar(C.meu, x), dur, i ? null : cai, 0.75)); }
      if (!vis.inteiras[quem]) { b.pirueta = 1; pula(b, 6.5); } // revenge from inside the swim ring
      som('throw_toss', { b: { id: gente[quem].i } }); som('jump_boing', { b: { id: gente[quem].i } }); if (quem === eus) vibra(22);
    }
  }
  /** Entry n of the log takes effect: the answers show up, and only now the score changes. */
  function aplica(n, mudo) {
    vis = apura(primeiro, ini, T.slice(0, n + 1)); mostra = n + 1; const { quem, casas, res, maior, saiu } = vis.ultimo;
    if (!mudo && saiu) { som('stumble_wobble', {}); som('pocket_gulp', {}); }
    if (!mudo && casas.length) {
      const alvo = vis.ultimo.alvo, meu = alvo === olho, mar = meu ? C.meu : C.radar, esc = meu ? mar.G.scale.x : 1;
      for (const c of casas) {
        const r = res.find(r => r.c === c), acerto = !!r && r.r >= ACERTO; C.treme(mar, c, meu ? (acerto ? 2.6 : 1) : acerto ? 1.4 : 0.8); C.respingo(C.lugar(mar, c), meu ? esc * 1.1 : 1, acerto && !meu ? 0.75 : 1.1); if (!acerto) continue;
        C.festim(C.lugar(mar, c), WHO[gente[alvo].w].c, 24); apanha(povo[alvo], r.fora); if (meu) { const b = C.meus[r.i]; b.vy += 3.4; b.vrol += 5; if (eus >= 0) vibra(r.r === FUNDO ? [60, 50, 120] : [45, 30, 45]); }
      }
      som('paint_splat', { b: { id: maior >= ACERTO ? '' : gente[quem].i } });
      if (maior >= ACERTO) { som('hammer_squeak', {}); som('collect_chime', { de: gente[quem].i }); alegra(povo[quem], 0.8); pula(povo[quem], 5.4); if (quem === eus) vibra([20, 25, 30]); }
      const afundou = res.filter(r => r.r === FUNDO), meuFoi = afundou.some(r => r.o === eus);
      if (afundou.length) som('pocket_gulp', {});
      if ((vis.tiros === R.DOBRO || vis.tiros === R.TRIPLO) && !vis.fim) { letreiro(vis.tiros === R.DOBRO ? 'Bomba dupla!' : 'Bomba tripla!', true, 900); som('turbo_boost', {}); }
      else if (afundou.length && (meuFoi || quem === eus)) letreiro('Afundou!', !meuFoi, 850);
      if (res.some(r => r.fora)) som('stumble_wobble', {});
    }
    pinta(mudo); ctx.placar();
  }
  /** The last look: every ship that was still hiding shows up. It comes before the banner, on every phone from the same facts. */
  let revelou = false;
  function revela() {
    if (revelou || !ini) return; if (MUITOS) { const v = gente.map((_, k) => k).sort((a, b) => nota(E, ini.f, b) - nota(E, ini.f, a))[0]; quemAtira = -1; olha(v); } revelou = true;
    rivais.forEach((o, j) => FROTA.forEach((_, i) => { const b = C.deles[j][i]; if (E.afundou[o][i]) return; C.poe(b, ini.f[o][i], true); b.tomba = b.vira = 0; b.ts = 1; b.vy = 3; if (j === C.dono) C.bolhas(C.lugar(C.radar, casasDe(ini.f[o][i], FROTA[i])[0]), 4); })); som('recover_pop', {});
  }
  /** Everything known so far -> what the two pools show. The radar has the water of one sea; heads and sunk ships of the others wait out of sight. */
  function pinta(direto) {
    const S = vis, A = C.radar.alvo, B = C.meu.alvo, bol = (C.radar.temBoia = new Uint8Array(N * N)), visto = S.mar[rivais[C.dono]];
    for (let c = 0; c < N * N; c++) { A.r[c] = visto[c] ? 1 : 0; bol[c] = visto[c] >= ACERTO ? 1 : 0; B.r[c] = S.mar[olho][c] === AGUA ? 1 : 0; B.b[c] = S.mar[olho][c] >= ACERTO ? 1 : 0; }
    rivais.forEach((o, j) => {
      const ja = direto || j !== C.dono; for (let c = 0; c < N * N; c++) if (S.mar[o][c] >= ACERTO) C.cabeca(j, c, ja);
      FROTA.forEach((tam, i) => {
        if (!S.afundou[o][i]) return; const b = C.deles[j][i], [mx, mz] = C.centro(ini.f[o][i], i), casas = casasDe(ini.f[o][i], tam); C.junta(j, casas, mx, mz, ja);
        if (b.ts) return; C.poe(b, ini.f[o][i], true); b.ts = 1; b.tomba = 1; b.vira = ja ? 1 : 0; b.s = ja ? 1 : 0.3; if (!ja) { b.vy = 2.5; for (const c of casas) C.bolhas(C.lugar(C.radar, c), 6); }
      });
    });
    if (eus >= 0) FROTA.forEach((tam, i) => { const L = casasDe(ini.f[eus][i], tam); L.forEach((c, j) => { if (S.mar[eus][c] >= ACERTO) C.remenda(i, j, direto); }); const b = C.meus[i]; if (S.afundou[eus][i] && !b.tomba) { b.tomba = 1; if (direto) b.vira = 1; else for (const c of L) C.bolhas(C.lugar(C.meu, c), 5, C.meu.G.scale.x); } });
    if (direto) for (const b of povo) if (!S.inteiras[b.k]) boia(b);
    pilulas();
  }

  // ---------------------------------------------------------------- hiding: drag moves, tap turns
  let arrasto = null, botao = null; const travado = () => prontos[eus] || !!ini || fase() >= ESC, meio = (i) => { const [x, y, d] = F[eus][i], m = (FROTA[i] - 1) / 2; return [x + (d ? 0 : m), y + (d ? m : 0)]; };
  if (eus >= 0) F[eus].forEach((b, i) => { C.poe(C.meus[i], b, true); C.meus[i].ts = 1; C.meus[i].s = 0.6; });
  function acende(b, i) { const g = C.meu.alvo.g; g.fill(0); if (b) for (const c of casasDe(b, FROTA[i])) g[c] = 1; }
  function pronto() { if (!joga || prontos[eus] || ini) return; if (arrasto) larga(arrasto.p, true); prontos[eus] = true; ctx.enviar({ f: chato(F[eus]), p: 1 }); som('ui_pop', {}); vibra(20); pula(povo[eus], 6); C.meus.forEach((b, i) => { b.vy += 2 + i * 0.5; }); espera(); }
  /** Pressed: the button turns into a quiet sign that we are waiting for the others. */
  function espera() { if (!botao || botao.disabled) return; botao.disabled = true; botao.className = 't-botao claro'; botao.textContent = 'Esperando'; Object.assign(botao.style, { boxShadow: 'none', borderBottomWidth: '0', transform: 'translateY(5px) scale(.9)', fontSize: '19px', minHeight: '50px' }); botao.animate?.([{ filter: 'none' }, { filter: 'brightness(.9)' }, { filter: 'none' }], { duration: 1100, iterations: Infinity }); }
  if (joga && ctx.hud) { botao = document.createElement('button'); botao.className = 't-botao verde'; botao.textContent = 'Pronto'; botao.style.cssText = 'position:absolute;left:50%;bottom:calc(var(--base) + 10px);width:210px;margin-left:-105px;opacity:0;pointer-events:none;transition:opacity .25s,transform .12s'; botao.addEventListener('click', pronto); ctx.hud.append(botao); }
  function pega(p) {
    const m = C.casaEm(C.meu, p.x, p.y, 1); if (!m) return; let melhor = -1, d = 0.95;
    F[eus].forEach((b, i) => { for (const c of casasDe(b, FROTA[i])) { const e = Math.hypot(c % N - m.x, Math.floor(c / N) - m.z); if (e < d) { d = e; melhor = i; } } }); if (melhor < 0) return;
    const [x, z] = meio(melhor); arrasto = { p, id: p.id, i: melhor, ox: x - m.x, oz: z - m.z, b: F[eus][melhor], max: 0 }; const b = C.meus[melhor]; b.alto = 0.5; b.vs += 2.5; som('grab_squeak', {}); vibra(8); acende(arrasto.b, melhor);
  }
  function arrasta(p) {
    const a = arrasto; if (!a || a.id !== p.id) return; a.p = p; a.max = Math.max(a.max, p.dist); if (a.max < 10) return; const m = C.casaEm(C.meu, p.x, p.y, 9); if (!m) return;
    const d = F[eus][a.i][2], x = m.x + a.ox, z = m.z + a.oz, n = encaixa(F[eus], a.i, x, z, d), b = C.meus[a.i]; b.tx = prende(x, -0.6, N - 0.4) - (N - 1) / 2; b.tz = prende(z, -0.6, N - 0.4) - (N - 1) / 2; if (n.join() !== a.b.join()) { a.b = n; vibra(4); acende(n, a.i); }
  }
  function larga(p, forcado) {
    const a = arrasto; if (!a || a.id !== p.id) return; arrasto = null; const b = C.meus[a.i]; b.alto = 0; acende(null);
    if (a.max < 10 && !forcado && !p.cancelado) { const [x, z] = meio(a.i), n = encaixa(F[eus], a.i, x, z, 1 - F[eus][a.i][2]); if (n[2] === F[eus][a.i][2]) { b.vrol += 7; som('stumble_wobble', {}); return; } F[eus][a.i] = n; som('dive_whoosh', {}); vibra(10); } // no room to turn: it shakes its head
    else { F[eus][a.i] = a.b; som('land_squish', { v: 6 }); vibra(10); C.treme(C.meu, casasDe(a.b, FROTA[a.i])[0], 0.35); }
    b.vy -= 1.5; C.poe(b, F[eus][a.i]);
  }
  const dedo = {
    inicio(p) {
      if (!ini) { if (!travado() && !arrasto) pega(p); return; }
      if (mira) return; if (minhaVez()) { const o = quemEm(p); if (o >= 0 && escolhe1(o)) return; const m = C.casaEm(C.radar, p.x, p.y); if (m && m.casa >= 0) { mira = { id: p.id, casa: -1 }; aponta(m.casa); return; } } // only a touch that began in my turn may fire
      if (eus >= 0 && performance.now() - pulei > 450) { pulei = performance.now(); pula(povo[eus]); som('jump_boing', {}); ctx.enviar({ h: 1 }); } // waiting is no reason to stand still
    },
    move(p) { if (!ini) { if (!travado()) arrasta(p); return; } if (mira && mira.id === p.id) { const m = C.casaEm(C.radar, p.x, p.y, 0.3); aponta(m ? m.casa : -1); } },
    fim(p) {
      if (!ini) { if (arrasto) larga(p); return; } if (!mira || mira.id !== p.id) return;
      const { casa } = mira; mira = null; C.miraEm(null); if (p.cancelado || casa < 0 || !minhaVez()) return; if (!atira(casa)) { som('ui_pop', {}); C.treme(C.radar, casa, 0.3); } // letting go fires; outside the radar it gives up
    },
  };
  /** Aims at a cell: outline, lit row and column, bomb hovering above the thumb. */
  function aponta(casa) { if (mira.casa === casa) return; mira.casa = casa; C.miraEm(casa < 0 ? null : alcance(E, casa)); if (casa >= 0) { vibra(4); som('ui_pop', {}); } }
  let pulei = 0; ctx.toque(dedo);

  // ---------------------------------------------------------------- mascots: the others behind the radar, mine beside the cannon. They lean back to look at the camera.
  const ladoDe = [-1, -1]; // who stands at each side; whoever stays, stays put
  const escondido = { x: MUITOS ? P.largo - 1.05 : P.baixa ? 2.6 : 2.35, z: P.esconder.z + (MUITOS ? N / 2 + 1.85 : P.baixa ? 4.35 : 4.75), s: P.eu.s }; // while hiding, clear of the button
  /** Where each mascot stands, by what is going on. */
  function lugarDe(k) {
    const j = rivais.indexOf(k); if (!MUITOS) return k === olho ? { x: mist(escondido.x, P.eu.x, C.abre), z: mist(escondido.z, P.eu.z, C.abre), s: P.eu.s } : P.fila[0];
    if (!ini || C.abre < 0.4 || olhado < 0) return k === olho ? escondido : P.fila[j]; if (k === olhado) return P.dono; if (k === quemAtira) return olhado === olho ? P.euMim : P.eu;
    return P.lados[ladoDe.indexOf(k)] || P.eu;
  }
  function arruma() { const assiste = gente.map((_, k) => k).filter(k => k !== olhado && k !== quemAtira); P.lados?.forEach((_, i) => { if (!assiste.includes(ladoDe[i])) ladoDe[i] = -1; }); for (const k of assiste) if (!ladoDe.includes(k)) { const i = P.lados.findIndex((_, i) => ladoDe[i] < 0); if (i >= 0) ladoDe[i] = k; } }
  const noChao = (k, l) => C.chao + (l === P.eu || l === P.euMim || l === escondido || (!MUITOS && k === olho) ? 0 : 0.35), povo = gente.map((c, k) => {
    const l = lugarDe(k), b = palco.mascote(c.w, l.s), base = new THREE.Group(); base.rotation.x = -0.52; G.add(base); b.pai(base); base.position.set(l.x, noChao(k, l), l.z);
    return Object.assign(b, { k, base, onde: l, folga: Math.random() * 3, festa: 0, boiando: null, pirueta: 0 });
  });
  const pula = (b, v = 5) => { if (b.y > 0.02) return; b.vy = v; b.y = 0.03; b.estica(5); }, alegra = (b, s) => { b.festa = Math.max(b.festa, s); }, maoDe = (b) => b.base.localToWorld(V(0, 2.2, 0.2));
  function apanha(b, fora) { b.stun = fora ? 1.4 : 0.7; b.aperta(6); b.empurra(Math.random() - 0.5, -1, 4); if (fora) setTimeout(() => boia(b), 700); }
  function boia(b) { if (b.boiando || foiFim) return; const r = C.bote(); r.position.y = 0.62; b.g.add(r); b.boiando = r; pula(b, 6); } // out of the match: keeps watching inside a swim ring
  function mascotes(dt, f, t) {
if (MUITOS && ini) arruma();
    for (const b of povo) {
      const l = lugarDe(b.k), p = b.base.position, anda = MUITOS ? 1 - Math.exp(-13 * dt) : 1; if (l !== b.onde) { if (MUITOS && Math.abs(l.x - b.onde.x) + Math.abs(l.z - b.onde.z) > 0.5) pula(b, 3.6); b.onde = l; } p.x += (l.x - p.x) * anda; p.z += (l.z - p.z) * anda; p.y += (noChao(b.k, l) - p.y) * anda;
      const on = presente(b.k), daVez = ini && E && !E.fim && E.vez === b.k && !foiFim, tam = l.s * (daVez && !MUITOS ? 1.12 : 1); b.tam += ((on ? tam : 0.0001) - b.tam) * Math.min(1, dt * (MUITOS ? 11 : 6)); b.g.visible = b.tam > 0.02; const vez = daVez && f >= E.abre; b.pirueta = Math.max(0, b.pirueta - dt * 1.7); b.base.rotation.y = b.pirueta * b.pirueta * (3 - 2 * b.pirueta) * 6.2832;
      if (b.y > 0 || b.vy > 0) { b.vy -= 19 * dt; b.y += b.vy * dt; if (b.y <= 0) { b.aperta(Math.min(6, -b.vy)); b.y = 0; b.vy = 0; } }
      else if (vez || (!ini && prontos[b.k])) { if ((b.folga -= dt) < 0) { b.folga = vez ? 0.7 : 1.1; pula(b, 3.4); } } else if ((b.folga -= dt) < 0) { b.folga = 2 + Math.random() * 4; if (Math.random() < 0.5) b.aperta(2); else b.empurra(Math.random() - 0.5, 0, 2.2); }
      b.festa = Math.max(0, b.festa - dt); b.bracoE = b.bracoD = mist(b.bracoE || 0, b.festa > 0 || (!ini && prontos[b.k]) ? 0.6 : 0, Math.min(1, dt * 11)); b.ph += dt * 2.2; if (b.stun > 0) b.stun -= dt;
      const quer = foiFim ? 0 : l === P.euMim ? (voando ? 0.7 : 0.35) : (MUITOS ? l === P.eu : b.k === olho) ? (voando && voando.quem === b.k ? (MUITOS ? -0.7 : -1.15) : vez ? -0.5 : -0.25) : prende(-l.x * 0.12, -0.4, 0.4); b.ry += giro(quer - b.ry) * Math.min(1, 8 * dt);
      if (b.boiando) b.boiando.rotation.y = Math.sin(t * 1.4) * 0.3;
    }
  }

  // ---------------------------------------------------------------- what is left of each fleet, under each opponent
  const corDe = (k) => '#' + new THREE.Color(WHO[gente[k].w].c).getHexString(), MIRA = '<svg data-m width="17" height="17" viewBox="0 0 20 20" style="margin:-3px 1px -3px -2px;display:none"><circle cx="10" cy="10" r="6.2" fill="none" stroke="#2b1255" stroke-width="2.6"/><path d="M10 0V6M10 14V20M0 10H6M14 10H20" stroke="#2b1255" stroke-width="2.6"/></svg>';
  const placas = rivais.map((o) => { const e = document.createElement('div'); e.style.cssText = `position:absolute;left:0;top:0;display:flex;gap:5px;align-items:center;padding:5px 8px;border-radius:999px;background:#fff;box-shadow:0 3px 0 #2b125533;opacity:0;transition:opacity .3s,background .2s;will-change:transform;--c:${corDe(o)};--p:#fff`; e.innerHTML = (P.baixa ? `<img src="img/rosto-${gente[o].w}.jpg" alt="" style="width:20px;height:20px;border-radius:50%;margin:-4px 0 -4px -4px">` : '') + (MUITOS ? MIRA : '') + FROTA.map(tam => `<svg data-b width="${tam * 9 + 4}" height="13" viewBox="0 0 ${tam * 9 + 4} 13" style="transition:transform .5s"><path d="M1 3.5H${tam * 9 + 3}Q${tam * 9} 12 ${tam * 9 - 4} 12H5Q1.5 12 1 3.5Z" fill="var(--c)"/>${Array.from({ length: tam }, (_, i) => `<circle cx="${6.5 + i * 9 - (i ? 0.6 * i : 0)}" cy="7.2" r="2" fill="var(--p)"/>`).join('')}</svg>`).join(''); ctx.hud && ctx.hud.append(e); return e; });
  function pilulas() { rivais.forEach((o, j) => placas[j].querySelectorAll('[data-b]').forEach((s, i) => { const foi = vis && vis.afundou[o][i]; s.style.transform = foi ? 'rotate(180deg) scale(.86)' : ''; s.style.opacity = foi ? 0.28 : 1; s.style.filter = foi ? 'grayscale(1)' : ''; })); }
  function poePlacas(f, minha) {
    const ver = C.abre > 0.8 && !foiFim; if (MUITOS) return placasDaRoda(ver, minha);
    const [x, y] = palco.naTela(P.placa.x, 0.2, P.placa.z), e = placas[0], o = rivais[0], vez = ver && E && E.vez === o && !E.fim && f >= E.abre - 200, s = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${vez ? 1.06 : 1})`; if (e._s !== s) { e._s = s; e.style.transform = s; } const op = ver && presente(o) ? (vis && !vis.inteiras[o] ? 0.55 : 1) : 0; if (e._o !== op) e.style.opacity = e._o = op; const fundo = vez ? '#2b1255' : '#fff'; if (e._f !== fundo) e.style.background = e._f = fundo;
  }
  /** The plate of the sea on screen wears the colour of its owner; in my turn the ones at the side show a sight: tap to attack there. */
  function placasDaRoda(ver, minha) {
    rivais.forEach((o, j) => {
      const e = placas[j], b = povo[o], dono = o === olhado, livre = minha && !dono && vis.inteiras[o] > 0, [x, y] = palco.naTela(b.base.position.x, 0.2, P.placa.z), m = livre ? 46 : 38, X = prende(x, m, innerWidth - m);
      const s = `translate(${X.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${dono ? 1.25 : 0.95})`; if (e._s !== s) { e._s = s; e.style.transform = s; }
      const op = !ver || !presente(o) || o === quemAtira ? 0 : vis && !vis.inteiras[o] ? 0.5 : 1; if (e._o !== op) e.style.opacity = e._o = op;
      if (e._d !== dono) { e._d = dono; e.style.background = dono ? corDe(o) : '#fff'; e.style.setProperty('--c', dono ? '#fff' : corDe(o)); e.style.setProperty('--p', dono ? corDe(o) : '#fff'); }
      if (e._l !== livre) { e._l = livre; e.querySelector('[data-m]').style.display = livre ? '' : 'none'; }
    });
  }

  // ---------------------------------------------------------------- who attacks whom: two faces and an arrow, between the seas. Yellow when I am the one attacking; red and shaking, with a red screen, when the target is me.
  let seta = null, perigo = null; const vao = MUITOS ? Math.abs(palco.naTela(0, 0, P.fresta + 0.49)[1] - palco.naTela(0, 0, P.fresta - 0.49)[1]) : 0, ROSTO = prende(Math.round(vao), 42, 58);
  if (MUITOS && ctx.hud) {
    perigo = document.createElement('div'); perigo.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .2s;box-shadow:inset 0 0 0 7px #ff2f55,inset 0 0 70px 16px #ff2f55cc';
    seta = document.createElement('div'); seta.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;opacity:0;transition:opacity .2s;will-change:transform'; const rosto = (n) => `<img data-r="${n}" alt="" style="width:${ROSTO}px;height:${ROSTO}px;border-radius:50%;box-sizing:border-box;border:4px solid #fff;background:#fff">`;
    seta.innerHTML = `<div data-c style="display:flex;align-items:center;gap:3px;padding:3px 5px;border-radius:999px;background:#fff;box-shadow:0 4px 0 #2b125540">${rosto('de')}<svg data-s width="${Math.round(ROSTO * 1.05)}" height="${Math.round(ROSTO * 0.72)}" viewBox="0 0 58 40"><path d="M5 20H34M29 6L49 20L29 34Z" fill="currentColor" stroke="currentColor" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/></svg>${rosto('em')}</div>`;
    ctx.hud.append(perigo, seta);
  }
  function poeSeta(dt, t, f) {
    if (!seta) return; const ver = !!ini && C.abre > 0.8 && !foiFim && !revelou && quemAtira >= 0 && olhado >= 0, mim = olhado === eus, no = voando ? 1 : 0; if (seta._v !== ver) seta.style.opacity = (seta._v = ver) ? 1 : 0;
    const alerta = ver && mim && (no || f >= E.abre) ? (no ? 1 : 0.55 + 0.25 * Math.sin(t / 170)) : 0; perigo.style.opacity = alerta.toFixed(2); if (!ver) return;
    const quem = quemAtira + '>' + olhado, eu = quemAtira === eus; if (seta._q !== quem) {
      seta._q = quem; seta.dataset.de = quemAtira; seta.dataset.em = olhado; for (const [n, k] of [['de', quemAtira], ['em', olhado]]) { const i = seta.querySelector(`[data-r=${n}]`); i.src = `img/rosto-${gente[k].w}.jpg`; i.style.borderColor = corDe(k); }
      const c = seta.firstChild; c.style.background = mim ? '#ff2f55' : eu ? '#ffd04c' : '#fff'; seta.querySelector('[data-s]').style.color = mim ? '#fff' : eu ? '#2b1255' : corDe(quemAtira); c.animate?.([{ scale: 0.7 }, { scale: 1.1 }, { scale: 1 }], { duration: 260 });
    }
    seta._k = mist(seta._k || 1, (mim ? 1.16 : 1) * (no ? 1.14 : 1), Math.min(1, dt * 14)); const [x, y] = palco.naTela(0, 0, P.fresta), tremor = mim && no ? Math.sin(t / 22) * 3 : 0;
    seta.style.transform = `translate(${(x + tremor).toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${seta._k.toFixed(3)})`; seta.querySelector('[data-s]').style.transform = `translateX(${(no ? Math.sin(t / 60) * 5 : Math.sin(t / 260) * 1.5).toFixed(1)}px)`;
  }

  // ---------------------------------------------------------------- the clock of the turn
  let avisado = -1, vinguei = false, chamadas = 0, ultimaVez = -1, bip = -1;
  function turno(f) {
    if (!ini) { // hiding: the rim of my pool is the clock
      C.meu.uAro.uO.value = f > 0 ? 1 : 0; C.meu.uAro.uT.value = prende(1 - f / ESC, 0, 1); C.meu.uAro.uC.value.set(WHO[gente[olho].w].c); const falta = Math.ceil((ESC - f) / 1000); if (falta <= 3 && falta > 0 && falta !== bip && !prontos[eus]) { bip = falta; som('ui_pop', {}); }
      if (joga && f >= ESC && !prontos[eus]) pronto();
      if (rejo() && f > 0 && (gente.every((_, k) => prontos[k] || (!presente(k) && f > 1500)) || f > ESC + 1300)) { adota({ c: Math.round(f) + ABRE, f: F.map(x => x.map(b => [...b])) }, []); ctx.enviar(fatos()); }
      return;
    }
    ausentes(f); const dur = VEZ, viva = podeAtirar(f) && mostra === T.length, resta = viva ? prende(1 - (f - E.abre) / dur, 0, 1) : 1, meu = E.vez === eus;
    const A = C.radar.uAro, M = C.meu.uAro, noMeu = viva && !meu && (MUITOS ? olhado === olho : vis.inteiras[olho] > 0); A.uO.value = mist(A.uO.value, viva && !noMeu ? 1 : 0, 0.2); M.uO.value = mist(M.uO.value, noMeu ? 1 : 0, 0.2); (noMeu ? M : A).uT.value = resta; if (viva) for (const x of [M, A]) x.uC.value.set(WHO[gente[MUITOS && olhado >= 0 ? olhado : E.vez].w].c); // a duel: the colour of whoever shoots now; more people: the owner of the sea
    if (!viva) return;
    if (avisado !== T.length) { avisado = T.length; bip = -1; if (meu && ultimaVez !== eus) { const semFrota = !E.inteiras[eus]; if (semFrota && !vinguei) { vinguei = true; letreiro('Vingança!', true, 900); } else if (chamadas++ < 3) letreiro('Sua vez!', true, 700); C.acorda(); alegra(povo[eus], 0.6); pula(povo[eus], 6); som('recover_pop', {}); vibra([15, 30, 15]); } ultimaVez = E.vez; }
    if (meu && joga) { const s = Math.ceil(resta * dur / 1000); if (s <= 3 && s !== bip) { bip = s; som('ui_pop', {}); vibra(8); } }
    const passou = f - E.abre; if ((meu && joga && passou >= dur) || (!meu && rejo() && (passou > dur + 2500 || (!presente(E.vez) && passou > 900)))) atira(meu && mira && aberta(E, eus, alvoDaVez(), mira.casa) ? mira.casa : auto());
  }
  /** Who has been away too long is written in the log by the host: the fleet goes down for everybody. Coming back later still gives the turn back. */
  const GRACA = Math.min(12000, ctx.duracao * 0.1), sumiu = gente.map(() => null);
  function ausentes(f) {
    if (!rejo() || E.fim || fechado || f >= LIMITE || f < E.ultimo?.c || mostra !== T.length) return;
    for (let k = 0; k < q; k++) {
      if (presente(k)) { sumiu[k] = null; if (E.fora[k]) return anota(VOLTOU + k); continue; }
      sumiu[k] ??= f; if (!E.fora[k] && f - sumiu[k] > GRACA) return anota(SAIU + k);
    }
  }
  function rede(f) {
    if (!joga || f < 0) return; if (!ini) { ctx.enviarFluxo({ f: chato(F[eus]), p: prontos[eus] ? 1 : 0 }, 'f', 3); return; }
    if (repete && performance.now() > repete) { repete = 0; if (meuTiro === T.length) ctx.enviar(fatos()); }
    if (rejo() || meuTiro === T.length) ctx.enviarFluxo(fatos(), 'e', 2);
    if (MUITOS && minhaVez() && escolhido >= 0) ctx.enviarFluxo({ m: [E.tiros, escolhido] }, 'm', 5); // the others watch me choose
  }

  C.quadro(0.016, 0, false); pilulas(); await palco.preparar(); const festas = []; let rb = null;
  return {
    palco, C, povo, gente, dedo, R, get olhado() { return olhado; }, get quemAtira() { return quemAtira; }, get seta() { return seta; }, get perigo() { return perigo; }, get voando() { return voando; }, get ini() { return ini; }, get tiros() { return T; }, get E() { return E; }, get vis() { return vis; }, get frota() { return F[eus]; }, prontos, adota, minhaVez, ESC,
    quadro(dt, f, t) {
      if (botao) { const v = f > 0 && !ini; if (botao._v !== v) { botao._v = v; botao.style.opacity = v ? 1 : 0; botao.style.pointerEvents = v ? 'auto' : 'none'; } }
      if (ini) mostraTiros(); cena(f); turno(f); const alvo = ini ? prende((f - ini.c + ABRE) / ABRE, 0, 1) : 0; C.abre = Math.abs(alvo - C.abre) > 0.5 && f > ini?.c + 500 ? 1 : C.abre + prende(alvo - C.abre, -dt * 2, dt * 2);
      const minha = !!ini && minhaVez(), g = C.radar.alvo.g; for (let c = 0; c < N * N; c++) g[c] = minha && aberta(E, eus, alvoDaVez(), c) ? 0.36 : 0;
      mascotes(dt, f, t); C.quadro(dt, t / 1000, minha || (!!voando && voando.quem === olho) || revelou ? 1 : vis && !vis.inteiras[olho] ? 0.6 : 0, !revelou); poePlacas(f, minha); poeSeta(dt, t, f); rede(f);
      if (vis && vis.fim && mostra === T.length) { const cai = vis.ultimo.c + (vis.ultimo.saiu ? 0 : VOO); if (f > cai + 900) revela(); if (!fechado && f > cai + 1700) ctx.acabar(); } else if (f > ctx.duracao - 500) revela(); // the shell shows its banner 1.1 s after the end
    },
    receber(de, d) {
      const k = gente.findIndex(c => c.i === de); if (k < 0 || !d || typeof d !== 'object') return;
      if (d.h && !(povo[k].y > 0)) { pula(povo[k]); som('jump_boing', { b: { id: de } }); }
      if (d.f && !ini) { const f = frotaDe(d.f); if (f && !(prontos[k] && !d.p)) { F[k] = f; if (d.p && !prontos[k]) { prontos[k] = true; pula(povo[k], 6); } } }
      if (MUITOS && inteiros(d.m, 2)) previa[k] = d.m; // checked when used: alvoDaVez()
      if (d.i) recebeFatos(d);
    },
    pontos, texto: (id) => String(casasDele(id)),
    aoAcabar() { fechado = true; mira = null; C.miraEm(null); if (ini && T.length > mostra) { voando = null; while (mostra < T.length) aplica(mostra, true); } if (ini && joga && (rejo() || meuTiro === T.length)) ctx.enviar(fatos()); ctx.placar(); },
    festa(ids) {
      foiFim = true; const L = povo.filter(b => ids.includes(gente[b.k].i)); placas.forEach(e => { e.style.opacity = 0; }); if (seta) seta.style.opacity = perigo.style.opacity = 0;
      revela();
      let n = 0; const solta = () => { for (const b of L) { pula(b, 6); alegra(b, 0.7); C.festim(maoDe(b), WHO[b.w].c, 16, 1.1); } if (++n > 7) festas.forEach(clearInterval); }; solta(); festas.push(setInterval(solta, 520));
    },
    resumo: () => (ini ? fatos() : { F: F.map(chato), P: prontos.map(Number) }),
    restaurar(d) {
      if (!d || typeof d !== 'object') return; if (d.i) return recebeFatos(d); if (ini || !Array.isArray(d.F) || d.F.length !== q) return;
      d.F.forEach((a, k) => { const f = frotaDe(a); if (!f) return; if (k === eus && (arrasto || cheguei++)) return; F[k] = f; if (Array.isArray(d.P) && d.P[k]) prontos[k] = true; if (k === eus) { f.forEach((b, i) => C.poe(C.meus[i], b)); if (prontos[k]) espera(); } });
    },
    /** The computer: hides its fleet with a drag and a tap, then hunts. h = how well. */
    robo(f, h = 1) {
      if (!joga || f < 0) return; const cv = document.getElementById('arena').getBoundingClientRect(), toque = (x, y, o = {}) => ({ id: -9, x: x + cv.left, y: y + cv.top, dx: 0, dy: 0, dist: 0, ms: 80, d: {}, ...o });
      if (!ini) {
        if (travado()) return; rb ||= { fase: 0, quando: Math.min(ESC * 0.25, 500 + Math.random() * 900), fim: Math.min(ESC * 0.85, 2600 + Math.random() * 3600) };
        if (f < rb.quando) return;
        if (rb.fase < 6) { // picks a ship, carries it somewhere, drops it; then turns another one
          const naCasa = (x, z) => { const p = C.lugar(C.meu, 0, x, z); return palco.naTela(p.x, p.y, p.z); };
          if (rb.fase === 0) { rb.i = Math.floor(Math.random() * FROTA.length); rb.de = meio(rb.i); rb.ate = [Math.random() * (N - 1), Math.random() * (N - 1)]; dedo.inicio(toque(...naCasa(...rb.de))); }
          else if (rb.fase < 5) { const k = rb.fase / 4; dedo.move(toque(...naCasa(mist(rb.de[0], rb.ate[0], k), mist(rb.de[1], rb.ate[1], k)), { dist: 90 * k, ms: 500 })); }
          else { dedo.fim(toque(...naCasa(...rb.ate), { dist: 90, ms: 700 })); const p = toque(...naCasa(...meio((rb.i + 1) % FROTA.length))); dedo.inicio(p); dedo.fim(p); }
          rb.fase++; return;
        }
        if (f > rb.fim) pronto(); return;
      }
      if (!minhaVez()) { if (rb && rb.p && mira) dedo.fim({ ...rb.p, cancelado: true }); rb = { n: -1 }; return; }
      if (rb && rb.p) { const p = rb.p; rb = { n: -1 }; dedo.fim(p); return; } // aimed on the last call, lets go on this one
      if (!rb || rb.n !== T.length) { const curto = Math.min(1, ctx.duracao / 60000); rb = { n: T.length, quando: E.abre + (700 + Math.random() * (900 + 900 * (1 - h))) * mist(0.45, 1, curto), alvo: R.escolheAlvo(E, eus, h, Math.random) }; rb.olha = mist(E.abre, rb.quando, 0.4); }
      if (MUITOS && rb.alvo >= 0 && rb.alvo !== olhado && f >= rb.olha && f < rb.quando + 1500) { const b = povo[rb.alvo].base.position, p = toque(...palco.naTela(b.x, 0.6, b.z)); rb.quando = Math.max(rb.quando, f + 350); dedo.inicio(p); dedo.fim(p); return; } // taps the one it wants to attack
      if (f < rb.quando) return; const e = escolhe(E, eus, h, Math.random, alvoDaVez()); if (!e) return; const p = C.lugar(C.radar, e.casa); rb.p = toque(...palco.naTela(p.x, p.y, p.z)); dedo.inicio(rb.p);
    },
    fim() { festas.forEach(clearInterval); placas.forEach(e => e.remove()); if (seta) { seta.remove(); perigo.remove(); } if (botao) botao.remove(); for (const b of povo) if (b.boiando) b.boiando.removeFromParent(); if (sc) { [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); } palco.fechar(); },
  };
}
