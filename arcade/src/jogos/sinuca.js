// sinuca.js: turns, network and feel of the pool game. Table and pieces: sinuca-mesa.js. Motion and rules: sinuca-fisica.js.
// A shot message carries everything (balls before, speed, who, when), so any phone that gets it can compute the whole shot, its score
// and whose turn is next. Versions are numbered by shot; same number twice = the earliest room time wins. A pass is a shot with no speed.
import { WHO, PAL } from '../kit.js';
import { comeco, simular, regra, noTempo, mirar, lugarLivre, ideias, veloc, feitas, total, mil, RB, VMAX } from './sinuca-fisica.js';
import { montar } from './sinuca-mesa.js';
const VEZ = 15000, EL = 58, TAU = Math.PI * 2, MORTO = 24, CURSO = 150, mist = (a, b, k) => a + (b - a) * k, prende = (v, a, b) => Math.min(b, Math.max(a, v)), giro = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export async function criar(ctx) {
  const { THREE, arena, eu, joga, q, som, vibra, fase } = ctx, { M, dono, est: est0 } = comeco(q, ctx.semente('monte')), usados = new Set(), gente = ctx.jogadores.map(c => ({ ...c }));
  for (const c of gente) { if (usados.has(c.w)) c.w = Object.keys(WHO).find(w => !gente.some(o => o.w === w)) || c.w; usados.add(c.w); } // someone who left may come without a mascot
  const palco = arena.palcoDeJogo(), G = palco.grupo, V = (x, y, z) => new THREE.Vector3(x, y, z), eus = gente.findIndex(c => c.i === eu), corDe = (k) => WHO[gente[k].w].c;
  const T = montar({ THREE, palco, M, dono, jogadores: gente, EL }), { bolas, taco, anel, zona, chaoY } = T;
  palco.camera({ pontos: [-1, 1].flatMap(s => [V(s * (M.X + 1.06), 0, M.Z), V(s, 1.25, -M.Z - 1.9), V(s, chaoY, M.Z + 2.5)]), el: EL, faixa: [0.135, 0.965], margem: 1 });
  const sc = palco.luz && palco.luz.shadow.camera, antes = sc && [sc.left, sc.right, sc.top, sc.bottom]; if (sc) { const s = M.Z + 1.7; Object.assign(sc, { left: -s, right: s, top: s, bottom: -s }); sc.updateProjectionMatrix(); }

  // ---------------------------------------------------------------- official state
  let est = { ...est0, o: 0, w: -1 }, jog = null, fechado = false, avisado = -1, foiFim = false; // jog = shot being shown
  const caiu = new Set(), conta = (b, k) => feitas(dono, b, k);
  const pontos = (id) => { const k = gente.findIndex(c => c.i === id); if (k < 0) return 0; if (fechado) return conta(jog ? jog.fim.b : est.b, k); let n = 0; for (const i of caiu) if (dono[i] === k) n++; return n; };
  const int = Number.isFinite, inteiro = Number.isInteger, hora = (c) => int(c) && c > -30000 && c <= ctx.duracao + 20000, bolasOk = (b) => Array.isArray(b) && b.length === dono.length && Array.isArray(b[0]) && b.every(p => p === null || (Array.isArray(p) && int(p[0]) && int(p[1]) && Math.abs(p[0]) < 9000 && Math.abs(p[1]) < 9000));
  const tacadaOk = (t) => t && inteiro(t.n) && t.n > 0 && t.n < 5000 && inteiro(t.j) && t.j >= 0 && t.j < q && int(t.x) && int(t.z) && Math.hypot(t.x, t.z) < VMAX * 1080 && hora(t.c) && bolasOk(t.b);
  const estadoOk = (e) => e && inteiro(e.n) && e.n >= 0 && e.n < 5000 && inteiro(e.v) && e.v >= 0 && e.v < q && hora(e.c) && hora(e.o) && inteiro(e.w) && bolasOk(e.b);
  // Display time <-> simulation time: when somebody clears the table the last half second before the pocket runs slow.
  function prepara(t) {
    const passou = !t.x && !t.z, S = simular(M, t.b, t.x / 1000, t.z / 1000), r = regra(M, dono, { n: t.n - 1, b: t.b, v: t.j, m: t.m ? 1 : 0 }, S, passou), quedas = S.ev.filter(e => e.k === 'c'), ult = quedas.length ? quedas[quedas.length - 1].t : 0;
    const L = r.venceu != null ? { a: Math.max(0, r.quando - 0.42), b: r.quando + 0.03, k: 0.3 } : null, tela = (s) => (!L || s < L.a ? s : s < L.b ? L.a + (s - L.a) / L.k : s + (L.b - L.a) * (1 / L.k - 1)), sim = (d) => (!L || d < L.a ? d : d < tela(L.b) ? L.a + (d - L.a) * L.k : d - (L.b - L.a) * (1 / L.k - 1));
    const D = passou ? 0.25 : r.venceu != null ? tela(ult) + 1 : Math.max(S.dur + 0.2, ult + 0.75); return { t, S, L, tela, sim, D, tau: 0, ie: 0, passou, r, fim: { ...r.est, c: Math.round(t.c + D * 1000), o: t.c, w: r.venceu ?? -1 } };
  }
  const versao = () => (jog ? jog.t.n : est.n), origem = () => (jog ? jog.t.c : est.o);
  function poe(e) { est = e; caiu.clear(); e.b.forEach((p, i) => { if (!p) { caiu.add(i); if (bolas[i].on && !bolas[i].cai) bolas[i].on = false; } else { bolas[i].cai = null; bolas[i].on = true; } }); mira.x = e.b[0][0]; mira.z = e.b[0][1]; ctx.placar(); }
  function vemTacada(t, de) { // from the network or from this phone
    if (!tacadaOk(t)) return; const n = versao(); if (t.n < n || (t.n === n && t.c >= origem())) return; if (de && gente[t.j].i !== de && (t.x || t.z)) return; // only the owner of the turn shoots; the others may only pass it on
    if (jog && t.n > jog.t.n) termina(); poe({ n: t.n - 1, b: t.b.map(p => p && [...p]), v: t.j, m: t.m ? 1 : 0, c: est.c, o: est.o, w: -1 }); jog = prepara(t); jog.atraso = 0; mira.f = mira.alvoF = 0; if (!jog.passou) { batida(); }
  }
  function vemEstado(e) {
    if (!estadoOk(e)) return; e = { n: e.n, b: e.b, v: e.v, m: e.m ? 1 : 0, c: e.c, o: e.o, w: e.w }; const n = versao(); if (e.n < n || (e.n === n && e.o > origem())) return;
    if (jog && e.n === jog.t.n && e.o === jog.t.c) { jog.fim = e; return; } // the shooter's own result closes the shot
    if (e.n === n && e.o === est.o && !jog) { if (e.b.some((p, i) => !p !== !est.b[i] || (i && p && Math.abs(p[0] - est.b[i][0]) + Math.abs(p[1] - est.b[i][1]) > 2))) poe(e); return; }
    jog = null; poe(e);
  }
  function termina() { const j = jog; if (!j) return; while (j.ie < j.S.ev.length) evento(j.S.ev[j.ie++], true); jog = null; poe(j.fim); }

  // ---------------------------------------------------------------- aim
  const mira = { x: est.b[0][0], z: est.b[0][1], a: -Math.PI / 2, f: 0, alvoA: -Math.PI / 2, alvoF: 0, op: 0, toque: null, em: -1e9 }, minhaVez = () => joga && !fechado && !jog && est.v === eus && est.w < 0 && fase() >= est.c && fase() < est.c + VEZ;
  const direcao = (dx, dy) => { const wx = mira.x / 1000, wz = mira.z / 1000, [sx, sy] = palco.naTela(wx, 0, wz), cv = document.getElementById('arena').getBoundingClientRect(), l = Math.hypot(dx, dy) || 1, p = palco.chaoEm(sx + cv.left - dx / l * 60, sy + cv.top - dy / l * 60, 0); return p ? Math.atan2(p.z - wz, p.x - wx) : null; };
  function bolaPerto(k) { let m = 1e9, a = null; est.b.forEach((p, i) => { if (!i || !p || dono[i] !== k) return; const dx = p[0] - mira.x, dz = p[1] - mira.z, d = Math.hypot(dx, dz); if (d < m) { m = d; a = Math.atan2(dz, dx); } }); return a ?? -Math.PI / 2; }
  function enviaTacada(x, z, quem) { const t = { n: est.n + 1, j: quem, x, z, m: est.m, b: est.b.map((p, i) => (i ? p : [mira.x, mira.z])), c: Math.round(fase()) }; ctx.enviar({ t }); minhaTacada = t.n; repete = performance.now() + 260; vemTacada(t); }
  let minhaTacada = -1, repete = 0;
  const dedo = {
    inicio(p) { if (mira.toque == null) { mira.toque = p.id; p.d.max = 0; } },
    move(p) { p.d.max = Math.max(p.d.max || 0, p.dist); if (mira.toque !== p.id || !minhaVez()) return; const f = prende((p.dist - MORTO) / CURSO, 0, 1); if (p.dist > MORTO) { const a = direcao(p.dx, p.dy); if (a != null) { mira.alvoA = a; if (mira.alvoF <= 0 && mira.f < 0.02) mira.a = a; } } const g = Math.floor(f * 8); if (g !== mira.g) { mira.g = g; if (f > 0) vibra(5); } mira.alvoF = p.dist > MORTO ? Math.max(0.001, f) : 0; },
    fim(p) {
      if (mira.toque !== p.id) return; mira.toque = null; const f = mira.f, vai = mira.alvoF > 0 && f > 0.012 && !p.cancelado; mira.alvoF = 0; const tocou = (p.d.max || 0) < 14 && p.ms < 400 && !p.cancelado;
      if (vai && minhaVez()) { const v = veloc(f); enviaTacada(Math.round(Math.cos(mira.a) * v * 1000), Math.round(Math.sin(mira.a) * v * 1000), eus); vibra(12 + f * 30); return; }
      if (!tocou) return; if (minhaVez() && est.m) { const c = palco.chaoEm(p.x, p.y, 0); if (c && c.z > M.cozinha - 1.2) { [mira.x, mira.z] = lugarLivre(M, est.b, c.x, c.z); bolas[0].y = 0.9; bolas[0].vy = 0; mira.alvoA = bolaPerto(eus); som('ui_pop', {}); vibra(8); return; } }
      if (eus >= 0 && performance.now() - pulei > 450) { pulei = performance.now(); salta(povo[eus]); ctx.enviar({ h: 1 }); } // waiting is no reason to stand still
    },
  };
  let pulei = 0; ctx.toque(dedo);

  // ---------------------------------------------------------------- mascots around the table
  // Waiting: a row behind the far rail, facing the camera. Playing: at the near rail, always the same place, so one look tells whose turn it is.
  const casa = (k) => { const s = { 2: 2.1, 3: 1.95, 4: 1.62 }[q]; return [(k - (q - 1) / 2) * s, -M.Z - 1.9]; }, TAM = { 2: 1.02, 3: 0.98, 4: 0.94 }[q] || 0.94;
  const povo = gente.map((c, k) => { const b = palco.mascote(c.w, TAM), [x, z] = casa(k); Object.assign(b, { k, x, z, y: chaoY, chao: chaoY, voo: null, fora: false, folga: Math.random() * 3 }); return b; });
  const salta = (b, v = 5.2) => { if (b.y > chaoY + 0.02 || b.voo) return; b.vy = v; b.y = chaoY + 0.03; b.estica(6); som('jump_boing', { b: { id: gente[b.k].i } }); };
  const voa = (b, x, z, y = chaoY, alto = 2.4) => { const d = Math.hypot(x - b.x, z - b.z), T = 0.42 + Math.min(0.5, d * 0.035); b.voo = { t: 0, T, x0: b.x, z0: b.z, y0: b.y, x1: x, z1: z, y1: y, alto: alto * Math.min(1, d / 5 + 0.25) }; b.estica(7); };
  const posto = (a) => { const x = mira.x / 1000, dx = -Math.cos(a), dz = -Math.sin(a), t = dz > 0.25 ? (M.Z + 1.7 - mira.z / 1000) / dz : 4, px = prende(x + dx * t, -M.X, M.X), l = M.X + 0.1, lado = px > 0.3 ? -1 : 1; return prende(px + lado * 1.05, -l, l); }; // behind the cue, a step to the side
  let noTaco = -1, posta = 0;
  function mascotes(dt, f, t) {
    const vez = jog ? jog.t.j : est.v, wx = bolas[0].x, wz = bolas[0].z; if (f > -400 && noTaco !== vez && !foiFim) { if (noTaco >= 0) { const b = povo[noTaco], [x, z] = casa(b.k); voa(b, x, z); } noTaco = vez; posta = posto(mira.alvoA); voa(povo[vez], posta, M.Z + 1.7); }
    for (const b of povo) {
      const on = ctx.online(gente[b.k].i) || gente[b.k].i === eu; b.tam += ((on ? TAM : 0.0001) - b.tam) * Math.min(1, dt * 6); b.g.visible = b.blob.visible = b.tam > 0.02; let quer = null; const ox = b.x, oz = b.z;
      if (b.voo) { const v = b.voo; v.t += dt; const k = Math.min(1, v.t / v.T), e = k * k * (3 - 2 * k); b.x = mist(v.x0, v.x1, e); b.z = mist(v.z0, v.z1, e); b.y = mist(v.y0, v.y1, k) + 4 * v.alto * k * (1 - k); b.chao = k > 0.5 ? v.y1 : v.y0; b.vy = 4 * v.alto * (1 - 2 * k) / v.T; if (k >= 1) { b.voo = null; b.y = b.chao = v.y1; b.vy = 0; b.aperta(6.5); som('land_squish', { v: 6, b: { id: gente[b.k].i } }); } }
      else {
        if (b.y > b.chao || b.vy > 0) { b.vy -= 19 * dt; b.y += b.vy * dt; if (b.y <= b.chao) { b.aperta(Math.min(7, -b.vy)); b.y = b.chao; b.vy = 0; } }
        if (b.k === noTaco && !foiFim) { if (!jog) posta += prende((posto(mira.a) - posta) * 6, -6, 6) * dt; b.x = posta; }
      }
      const vx = (b.x - ox) / Math.max(dt, 0.004), vz = (b.z - oz) / Math.max(dt, 0.004), sp = Math.hypot(vx, vz); b.vx = mist(b.vx, prende(vx, -7, 7), 0.4); b.vz = mist(b.vz, prende(vz, -7, 7), 0.4); b.ph += dt * (sp > 0.4 && !b.voo ? 5 + sp * 3 : 2.2);
      if (b.k === noTaco && !foiFim) { quer = Math.atan2(wx - b.x, wz - b.z); const p = mira.f; b.bracoE = b.bracoD = mist(b.bracoE || 0, mira.op * (0.25 + p * 0.35), Math.min(1, dt * 9)); if (!jog) b.empurra(-Math.cos(mira.a) * p * dt * 60, -Math.sin(mira.a) * p * dt * 60, 0.35); }
      else { b.bracoE = b.bracoD = (b.bracoE || 0) * Math.exp(-6 * dt); quer = foiFim ? 0 : prende(Math.atan2(wx - b.x, wz - b.z), -0.7, 0.7); if (!foiFim && (b.folga -= dt) < 0) { b.folga = 2.5 + Math.random() * 4; if (Math.random() < 0.5) b.aperta(2.2); else b.empurra(Math.random() - 0.5, 0, 2.4); } }
      if (sp > 2.5 && !b.voo) quer = Math.atan2(vx, vz); b.ry += giro(quer - b.ry) * Math.min(1, 9 * dt); if (b.stun > 0) b.stun -= dt;
    }
  }

  // ---------------------------------------------------------------- what the shot shows
  function batida() { const f = Math.hypot(jog.t.x, jog.t.z) / 1000 / VMAX, a = Math.atan2(jog.t.z, jog.t.x); mira.a = a; golpe = 1; som('ball_clack', { v: 2 + f * 6 }); T.bater(0, Math.cos(a), Math.sin(a), 4 + f * 9); const b = povo[jog.t.j]; if (b) { b.empurra(Math.cos(a), Math.sin(a), 4 + f * 4); b.aperta(2); } }
  function evento(e, mudo) {
    if (e.k === 'b') { if (mudo) return; T.bater(e.i, e.nx, e.nz, e.v); T.bater(e.j, e.nx, e.nz, e.v); if (e.v > 0.8) som('ball_clack', { v: e.v }); if (e.v > 9) vibra(8); }
    else if (e.k === 't') { if (mudo) return; T.bater(e.i, e.nx, e.nz, e.v); T.dente(e.s, e.x, e.z, e.v); if (e.v > 1.5) som('bumper_bounce', { v: 1.5 + e.v * 0.4 }); }
    else {
      const b = bolas[e.i], f = M.furos[e.f]; b.cai = { t: 0, x: e.x, z: e.z, f, v: Math.hypot(e.vx, e.vz) }; if (mudo) { b.on = e.i === 0; b.cai = null; } else { T.engole(e.f, b.cai.v); som('pocket_gulp'); }
      if (!e.i) { if (!mudo) { som('stumble_wobble', {}); const p = povo[jog.t.j]; if (p) { p.stun = 0.9; p.aperta(5); } if (jog.t.j === eus) vibra([30, 40, 30]); } return; }
      caiu.add(e.i); if (mudo) return; const k = dono[e.i]; som('collect_chime', { de: gente[k].i }); T.festim(f.x, 0.5, f.z, corDe(k), 14); if (k === eus) vibra(25); salta(povo[k], 6); if (jog && k !== jog.t.j) povo[jog.t.j].empurra(0, 1, 3); ctx.placar();
    }
  }
  let golpe = 0, segue = false, zoom = 0; const pz = V(0, 0, 0), out = [0, 0], nome = document.createElement('span'); nome.className = 't-nome'; nome.style.cssText = 'position:absolute;left:0;top:0;opacity:0;transition:opacity .25s;will-change:transform'; (ctx.hud || document.getElementById('hud')).append(nome); let nomeDe = -1;

  function andamento(dt, f) {
    if (!jog) return; const j = jog, alvo = (f - j.t.c) / 1000; j.tau = alvo - j.tau > 2.5 ? alvo : j.tau + dt * (1 + prende((alvo - j.tau) * 2.5, -0.25, 0.7)); const s = j.sim(Math.max(0, j.tau));
    while (j.ie < j.S.ev.length && j.S.ev[j.ie].t <= s) { const e = j.S.ev[j.ie++]; evento(e, s - e.t > 0.6); }
    if (!j.passou) bolas.forEach((b, i) => { if (!b.on || b.cai) return; noTempo(j.S, i, s, out); b.x = out[0]; b.z = out[1]; });
    if (j.tau >= j.D) { termina(); segue = est.v === j.t.j; }
  }
  function repouso(dt) { // outside a shot every ball eases into the official place
    const k = 1 - Math.exp(-12 * dt); bolas.forEach((b, i) => { const p = i ? est.b[i] : [mira.x, mira.z]; if (!p || b.cai) return; const x = p[0] / 1000, z = p[1] / 1000; if (!b.on) { b.on = true; b.x = b.lx = x; b.z = b.lz = z; b.y = 2.6; b.vy = 0; b.escala = 1; } if (Math.hypot(x - b.x, z - b.z) > 1.4 && !i) { b.x = b.lx = x; b.z = b.lz = z; b.y = Math.max(b.y, 1.2); } b.x += (x - b.x) * k; b.z += (z - b.z) * k; });
  }
  function quedas(dt) {
    for (const b of bolas) {
      if (b.cai) { const c = b.cai; c.t += dt; const k = Math.min(1, c.t / 0.2), e = k * (2 - k); b.x = mist(c.x, c.f.x, e); b.z = mist(c.z, c.f.z, e); b.y = 0.16 * Math.sin(Math.min(1, c.t / 0.16) * Math.PI) - Math.max(0, c.t - 0.1) ** 2 * 11; if (b.y < -1.05) { b.cai = null; b.on = false; b.y = 0; b.escala = 1; } else b.escala = b.y < -0.5 ? Math.max(0.3, 1 + (b.y + 0.5) * 0.7) : 1; continue; }
      if (b.y > 0 || b.vy) { b.vy = (b.vy || 0) - 26 * dt; b.y += b.vy * dt; if (b.y <= 0) { b.y = 0; const v = -b.vy; b.vy = v > 2 ? v * 0.42 : 0; if (v > 2) { T.bater(b.i, 0, 0, 0); b.va += v * 0.5; if (v > 4) som('land_squish', { v: v * 0.7 }); } } }
    }
  }
  function inicioDaVez(f) { // once per turn: my balls hop, so I know which ones are mine
    if (jog || est.w >= 0 || f < est.c || avisado === est.n || fechado) return; avisado = est.n; mira.alvoA = mira.a = bolaPerto(est.v); mira.alvoF = mira.f = 0; let n = 0; bolas.forEach((b, i) => { if (dono[i] === est.v && est.b[i]) setTimeout(() => { if (!jog && b.on && !b.cai) { b.vy = 4.2; b.y = 0.02; } }, 120 + 70 * n++); });
    if (est.v === eus) { if (!segue) ctx.faixa('Sua vez!', '', true, 850); segue = false; som('ui_pop', {}); vibra([15, 30, 15]); }
  }
  let bip = -1;
  function vez(dt, f, t) {
    const meu = est.v === eus && joga, viva = !jog && est.w < 0 && !fechado && f >= est.c, resta = prende(1 - (f - est.c) / VEZ, 0, 1);
    if (meu && viva && resta <= 0 && minhaTacada !== est.n + 1) { mira.alvoF = 0; mira.toque = null; enviaTacada(0, 0, eus); return; }
    if (ctx.anfitriao() && joga && viva && !meu && (resta <= 0 && f > est.c + VEZ + 2500 || (!ctx.online(gente[est.v].i) && f > est.c + 700))) { enviaTacada(0, 0, est.v); return; } // whoever left or froze is skipped
    if (meu && viva && resta < 0.21) { const s = Math.ceil(resta * 15); if (s !== bip) { bip = s; som('ui_pop', {}); vibra(8); } }
    const kA = 1 - Math.exp(-dt * (meu ? 26 : 9)); mira.a += giro(mira.alvoA - mira.a) * kA; mira.f += (mira.alvoF - mira.f) * (1 - Math.exp(-dt * (meu ? 24 : 9))); mira.op += ((viva && (mira.alvoF > 0 || mira.f > 0.03) ? 1 : 0) - mira.op) * Math.min(1, dt * 12);
    const wx = bolas[0].x, wz = bolas[0].z, dx = Math.cos(mira.a), dz = Math.sin(mira.a), ce = corDe(jog ? jog.t.j : est.v);
    if (mira.op > 0.02 && viva) T.linha(wx, wz, mirar(M, est.b, wx, wz, dx, dz), dx, dz, t / 1000, mira.op, mira.f); else T.linha(0, 0, null, 0, 0, 0, 0);
    // cue: rests near the white, goes back and stretches with the pull, snaps forward on the shot
    golpe = Math.max(0, golpe - dt * 2.6); const mostra = viva || golpe > 0; taco.escala = mist(taco.escala || 0, mostra ? 1 : 0, 1 - Math.exp(-dt * (mostra ? 14 : 10))); taco.visible = taco.escala > 0.03;
    if (taco.visible) {
      let x = wx, z = wz, rec = RB + 0.16 + mira.f * 1.5 + (viva ? Math.sin(t / 420) * 0.05 * (1 - mira.op) + 0.05 : 0), est1 = 0.86 + mira.f * 0.3; if (golpe > 0 && jog) { x = jog.t.b[0][0] / 1000; z = jog.t.b[0][1] / 1000; const g = 1 - golpe; rec = RB + (g < 0.12 ? -0.1 : 0.1 + (g - 0.12) * 1.4); est1 = 0.9; }
      const tr = mira.f > 0.94 ? Math.sin(t / 16) * 0.018 : 0; taco.position.set(x - dx * rec + dz * tr, RB + 0.1 + rec * 0.13, z - dz * rec - dx * tr); taco.rotation.set(0, 0, 0); taco.rotation.order = 'YXZ'; taco.rotation.y = Math.atan2(-dx, -dz); taco.rotation.x = -0.2; const w = taco.escala / Math.sqrt(est1 / 0.86); taco.scale.set(w, w, est1 * taco.escala); T.corTaco(ce); T.forca(golpe > 0 ? golpe : mira.f);
    }
    anel.position.x = wx; anel.position.z = wz; anel.material.uniforms.k.value = resta; const pressa = resta < 0.34; anel.material.uniforms.c.value.set(pressa && Math.sin(t / 90) > 0 ? 0xffffff : pressa ? PAL.coral : ce); anel.material.uniforms.o.value += ((viva && bolas[0].on && f > 0 ? 1 : 0) - anel.material.uniforms.o.value) * Math.min(1, dt * 10); anel.scale.setScalar(1 + (pressa && viva ? 0.06 * Math.abs(Math.sin(t / 150)) : 0));
    const zo = zona.material.uniforms.o; zo.value += ((viva && est.m && mira.op < 0.3 && f > 0 ? 0.8 : 0) - zo.value) * Math.min(1, dt * 7); zona.visible = zo.value > 0.01;
    const dv = jog ? jog.t.j : est.v; bolas.forEach((b, i) => { b.halo = mist(b.halo || 0, i && dono[i] === dv && f > 0 && est.w < 0 && !foiFim ? 0.95 : 0, Math.min(1, dt * 8)); });
    if (meu && viva) ctx.enviarFluxo({ a: [est.n, mil(mira.alvoA), Math.round(mira.alvoF * 100), mira.x, mira.z] }, 'a', 6);
  }
  function rede(f) {
    if (!joga || f < 0) return; const autor = versao() > 0 && minhaTacada === versao(); if (!autor && !ctx.anfitriao()) return; if (repete && performance.now() > repete && jog) { repete = 0; ctx.enviar({ t: jog.t }); }
    if (versao() > 0) ctx.enviarFluxo(jog ? { t: jog.t } : { e: est }, 'e', 2);
  }
  function camera(dt) { // zoom into the pocket that decides the match: the stage grows around that point
    let alvo = 0; if (jog && jog.L && !foiFim) { const e = jog.S.ev.find(e => e.k === 'c' && e.t === jog.r.quando), a = jog.L.a - 0.15; if (e) pz.set(M.furos[e.f].x, 0, M.furos[e.f].z); if (jog.tau > a && jog.tau < jog.tela(jog.L.b) + 0.35) alvo = 1; } zoom += (alvo - zoom) * (1 - Math.exp(-dt * (alvo ? 5 : 4))); if (zoom < 0.002) zoom = 0; const s = 1 + zoom * 0.62; G.scale.setScalar(s); G.position.set(pz.x * (1 - s) - pz.x * zoom * 0.55, 0, pz.z * (1 - s) - pz.z * zoom * 0.35);
  }
  function letreiro(f) { const k = jog ? jog.t.j : est.v, ver = f > 0 && est.w < 0 && !foiFim && k !== eus && !povo[k].voo && zoom < 0.05; if (ver && nomeDe !== k) { nomeDe = k; nome.textContent = gente[k].n; } nome.style.opacity = ver ? 1 : 0; if (ver) { const b = povo[k], [x, y] = palco.naTela(b.x, chaoY, b.z + 1.05), w = innerWidth, l = nome.offsetWidth / 2 + 6; nome.style.transform = `translate(${prende(x, l, w - l).toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; } }

  bolas.forEach((b, i) => { b.x = b.lx = est.b[i][0] / 1000; b.z = b.lz = est.b[i][1] / 1000; if (!i) { b.on = true; b.y = 0; } }); mira.alvoA = mira.a = bolaPerto(est.v); T.quadro(0.016, 0); await palco.preparar();
  const festas = [];
  // Robot of the tests: thinks a little, pulls through the same finger functions, lets go.
  let rb = null;
  return {
    palco, M, dono, outro: (gente.find(c => c.i !== eu) || {}).i, get est() { return est; }, get jog() { return jog; }, bolas, povo, mira,
    quadro(dt, f, t) {
      andamento(dt, f); if (!jog) repouso(dt); quedas(dt); inicioDaVez(f); vez(dt, f, t); mascotes(dt, f, t); T.quadro(dt, t / 1000); camera(dt); letreiro(f); rede(f);
      if (!jog && est.w >= 0 && !fechado) ctx.acabar();
    },
    receber(de, d) {
      if (!d || typeof d !== 'object') return; const k = gente.findIndex(c => c.i === de); if (k < 0) return; if (d.t) vemTacada(d.t, de); if (d.e) vemEstado(d.e); if (d.h) salta(povo[k]);
      if (Array.isArray(d.a) && d.a.every(int) && d.a.length === 5 && !jog && d.a[0] === est.n && k === est.v && k !== eus) { mira.alvoA = d.a[1] / 1000; mira.alvoF = prende(d.a[2] / 100, 0, 1); if (est.m && Math.abs(d.a[3]) < M.X * 1000 && Math.abs(d.a[4]) < M.Z * 1000) { if (Math.hypot(d.a[3] - mira.x, d.a[4] - mira.z) > 5) bolas[0].y = Math.max(0.6, bolas[0].y); mira.x = d.a[3]; mira.z = d.a[4]; } }
    },
    pontos, texto: (id) => pontos(id) + '/' + total(dono, gente.findIndex(c => c.i === id)),
    aoAcabar() { fechado = true; if (joga && (ctx.anfitriao() || minhaTacada === versao())) ctx.enviar(jog ? { t: jog.t } : { e: est }); ctx.placar(); },
    festa(ids) {
      foiFim = true; const zf = 2.5, L = povo.filter(b => ids.includes(gente[b.k].i)); L.forEach((b, i) => { const x = (i - (L.length - 1) / 2) * 1.7; voa(b, x, zf, 0, 3); b.voo.T = 0.75; bolas.forEach(o => { if (o.on && est.b[o.i]) { const dx = o.x - x, dz = o.z - zf, l = Math.hypot(dx, dz) || 1; if (l < 1.25) { const k = 1.25 / l; est.b[o.i] = [mil(prende(x + dx * k, -M.X + RB, M.X - RB)), mil(prende(zf + dz * k, -M.Z + RB, M.Z - RB))]; if (!o.i) { mira.x = est.b[0][0]; mira.z = est.b[0][1]; } } } }); });
      let n = 0; festas.push(setInterval(() => { for (const b of L) { if (!b.voo && b.y <= b.chao) { b.vy = 6; b.y = b.chao + 0.03; b.estica(6); b.bracoE = b.bracoD = 0.6; } T.festim(b.x + (Math.random() - 0.5) * 3, 2.4, b.z, corDe(b.k), 16, 1.1); } for (const b of povo) if (!L.includes(b) && Math.random() < 0.5) b.aperta(3); if (++n > 7) festas.forEach(clearInterval); }, 520));
    },
    resumo: () => (jog ? { t: jog.t, e0: { c: est.c } } : { e: est }), restaurar(d) { if (!d) return; if (d.t) vemTacada(d.t); if (d.e) vemEstado(d.e); if (!jog && est.w < 0) avisado = fase() - est.c > 1500 ? est.n : avisado; },
    robo(f, h = 1) {
      if (!minhaVez() || f < est.c + 250) { rb = null; return; }
      if (!rb) { const L = ideias(M, dono, { ...est, b: est.b.map((p, i) => (i ? p : [mira.x, mira.z])) }); rb = { n: 0, L: L.slice(0, Math.round(2 + 6 * h)), torto: (Math.random() + Math.random() - 1) * 0.16 * (1 - h), m: null, v: -1e9 }; if (est.m && Math.random() < 0.5) { const [sx, sy] = palco.naTela((Math.random() - 0.5) * M.w * 0.6, 0, M.Z * 0.72), cv = document.getElementById('arena').getBoundingClientRect(), p = { id: -7, x: sx + cv.left, y: sy + cv.top, dx: 0, dy: 0, dist: 0, ms: 60, d: {} }; dedo.inicio(p); dedo.fim(p); rb = null; return; } }
      rb.n++; for (const [dx, dz, p] of rb.L.splice(0, 2)) { const a = Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.02, fo = est.n ? p : 0.95 + Math.random() * 0.05, v = veloc(fo), S = simular(M, est.b.map((o, i) => (i ? o : [mira.x, mira.z])), Math.cos(a) * v, Math.sin(a) * v, false), n = S.ev.reduce((s, e) => s + (e.k !== 'c' ? 0 : !e.i ? -3 : dono[e.i] === est.v ? 2 : -1), 0); if (n > rb.v) { rb.v = n; rb.m = [a, fo]; } }
      if (rb.n < 2) return; const a = rb.m[0] + rb.torto, fo = rb.m[1], wx = mira.x / 1000, wz = mira.z / 1000, o = palco.naTela(wx, 0, wz), u = palco.naTela(wx + Math.cos(a), 0, wz + Math.sin(a)), l = Math.hypot(u[0] - o[0], u[1] - o[1]), k = Math.min(1, (rb.n - 1) / 5), dist = MORTO + 2 + CURSO * fo * k, g = (1 - k) * 0.25, ux = -(u[0] - o[0]) / l, uy = -(u[1] - o[1]) / l, dx = (ux - uy * g) * dist, dy = (uy + ux * g) * dist, p = { id: -9, x: 200 + dx, y: 400 + dy, dx, dy, dist: Math.hypot(dx, dy), ms: 900, d: (rb.d ||= {}) };
      if (rb.n === 2) dedo.inicio(p); dedo.move(p); if (rb.n > 9) { dedo.fim(p); rb = null; }
    },
    fim() { festas.forEach(clearInterval); nome.remove(); if (sc) { [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); } G.scale.setScalar(1); G.position.set(0, 0, 0); palco.fechar(); },
  };
}
