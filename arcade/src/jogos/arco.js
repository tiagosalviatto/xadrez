// arco.js: archery. Five rounds; everybody aims at the same time and all arrows fly together. Rules and clock: arco-regra.js. Pieces: arco-cena.js.
// Each phone sends only its own shots [x, y, room time] per round, always the whole list, so a lost message heals with the next one.
import { WHO } from '../kit.js';
import { N, rodadas, lugar, apura, relogio } from './arco-regra.js';
import { montar, R, ZA, ZT, CY, TOPO } from './arco-cena.js';
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mist = (a, b, k) => a + (b - a) * k, suave = (k) => { k = cl(k); return k * k * (3 - 2 * k); }, VOO = 1450, PASSO = 120, MIN = 34;
// Where each group stands: [x, z] with me first (nearest), and the size of the archers.
const TURMA = { 1: { tam: 1.12, l: [[0, 0]] }, 2: { tam: 1.12, l: [[-1.2, 0], [1.2, 0]] }, 3: { tam: 0.86, l: [[0, 0.6], [-1.66, -0.35], [1.66, -0.35]] }, 4: { tam: 0.74, l: [[-0.62, 0.72], [0.62, 0.72], [-1.82, -0.42], [1.82, -0.42]] } };

export async function criar(ctx) {
  const { THREE, arena, eu, joga, som, vibra, fase } = ctx, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), usados = new Set(), gente = ctx.jogadores.map(c => ({ ...c }));
  for (const c of gente) { if (usados.has(c.w)) c.w = Object.keys(WHO).find(w => !gente.some(o => o.w === w)) || c.w; usados.add(c.w); } gente.sort((a, b) => (b.i === eu) - (a.i === eu) || a.k - b.k);
  const q = gente.length, { tam, l: lugares } = TURMA[q] || TURMA[4], palco = arena.palcoDeJogo(), rod = rodadas(ctx.semente('arco')), H = relogio(ctx.duracao), { REV, MIRA } = H, cv = document.getElementById('arena');
  palco.camera({ pontos: [V(-2.5, 0, ZA), V(2.5, 0, ZA), V(0, CY + R, ZT)], el: 14, faixa: [0.17, 0.95], fov: 42 });
  const cena = await montar(palco, gente, lugares, tam), { arqueiros, flechas } = cena;
  const sc = palco.luz && palco.luz.shadow.camera, antes = sc && [sc.left, sc.right, sc.top, sc.bottom]; if (sc) { Object.assign(sc, { left: -10.5, right: 10.5, top: 10.5, bottom: -10.5 }); sc.updateProjectionMatrix(); }
  gente.forEach((c, k) => { const b = c.b = palco.mascote(c.w, tam), [x, z] = lugares[k]; b.x = c.x = x; b.z = c.z = ZA + z; b.y = b.chao = 0.17; b.ry = Math.PI; b.id = c.i; c.puxa = c.quer = 0; c.pulos = 0; c.tw = -1e9; });
  // The stage does not hand out its camera; the first drawn frame does.
  let cam = null; cena.base.children[0].onBeforeRender = (_, __, c) => { if (c.isPerspectiveCamera) cam = c; };

  // ---------------------------------------------------------------- facts
  const tiros = Array.from({ length: N }, () => new Map()), ap = []; let fechado = false, est = { n: 0, ini: 0, rev: 1e9, tau: -1e9, mirando: true }, mostrei = '';
  const ultimo = (n) => { let c = 0; for (const g of gente) { const t = tiros[n].get(g.i); if (t) c = Math.max(c, t[2]); else if (!(ctx.anfitriao() && !ctx.online(g.i))) return null; } return c; };
  const placarDe = (n) => (ap[n] ??= apura(rod[n], tiros[n])), visto = (n) => fechado || n < est.n || (n === est.n && !est.mirando && est.tau > VOO + PASSO * q + 250);
  const pontos = (id) => { let s = 0; for (let n = 0; n < N; n++) if (visto(n)) s += placarDe(n).get(id)?.p || 0; return s; };
  function marca(n, id, t) { if (!rod[n] || !Array.isArray(t) || !t.slice(0, 3).every(Number.isFinite) || t.length < 3 || tiros[n].has(id) || !gente.some(g => g.i === id)) return; tiros[n].set(id, [cl(Math.round(t[0]), -4000, 4000), cl(Math.round(t[1]), -4000, 4000), Math.round(t[2])]); delete ap[n]; const g = gente.find(o => o.i === id); g.tw = performance.now(); if (visto(n)) ctx.placar(); }
  const meus = () => tiros.map(m => m.get(eu) || 0), pacote = () => ({ t: meus(), p: Math.round(gente[0].quer * 10), ...(ctx.anfitriao() ? { r: Array.from({ length: N }, (_, n) => H.trava[n] ?? null) } : {}) });

  // ---------------------------------------------------------------- my aim
  const m = { on: false, dx: 0, dy: 0, curso: 130, t0: 0, x: 0, y: 0, f: 0 }, alvoAgora = () => { const o = rod[est.n], [x, y] = lugar(o, (fase() - est.ini) / 1000); return { o, x: x * R, y: TOPO - 0.12 + R * 1.09 * o.esc + y * R }; };
  const pode = () => joga && !fechado && est.mirando && fase() >= est.ini && fase() < est.ini + MIRA && !tiros[est.n].has(eu);
  function comeca(y0) { if (!pode()) return false; m.on = true; m.dx = m.dy = 0; m.t0 = performance.now(); const h = cv.clientHeight || 800; m.curso = cl((h - y0 - 26) * 0.6, 62, h * 0.155); m.s = Math.random() * 9; return true; }
  function puxa(dx, dy) { if (!m.on) return; m.dx = dx; m.dy = dy; }
  // World point of the sight. Straight pull of `curso` px = the middle of a full size target.
  function ponto(t) { const a = alvoAgora(), d = Math.hypot(m.dx, Math.max(0, m.dy)), k = (R * 1.45) / m.curso, s = (performance.now() - m.t0) / 1000, tr = R * (0.045 + 0.2 * cl((s - 2) / 4)), w = t / 1000 * 6.283 + m.s; m.f = cl(d / m.curso); return [cl(-m.dx * k * 0.8, -4.4, 4.4) + tr * (Math.sin(w * 1.1) * 0.6 + Math.sin(w * 2.3 + 1) * 0.4), cl(CY - R * 1.45 + Math.max(0, m.dy) * k, 0.3, CY + R * 1.5) + tr * (Math.cos(w * 0.9) * 0.6 + Math.sin(w * 1.9) * 0.4), a]; }
  function solta() {
    if (!m.on) return; m.on = false; gente[0].quer = 0; if (!pode() || Math.hypot(m.dx, Math.max(0, m.dy)) < MIN) return; const [x, y, a] = ponto(performance.now()), r = R * a.o.esc;
    marca(est.n, eu, [((x - a.x) / R + a.o.vento) / a.o.esc * 1000, (y - a.y) / r * 1000, fase()]); som('bow_twang', { b: { id: eu } });  vibra(18); const p = pacote(); ctx.enviar(p); for (const ms of [160, 380]) tarefas.push(setTimeout(() => ctx.enviar(pacote()), ms));
  }
  const tarefas = []; ctx.toque({ inicio(p) { if (m.on) return; if (comeca(p.y)) m.id = p.id; }, move(p) { if (p.id === m.id) puxa(p.dx, p.dy); }, fim(p) { if (p.id !== m.id) return; m.id = null; if (p.cancelado) { m.on = false; gente[0].quer = 0; } else solta(); } });

  // ---------------------------------------------------------------- labels and round dots
  const hud = document.createElement('div'); hud.innerHTML = `<style>.ar-p{position:absolute;left:50%;top:calc(max(14px,env(safe-area-inset-top)) + 109px);transform:translateX(-50%);display:flex;gap:7px;align-items:center}.ar-p i{width:11px;height:11px;border-radius:50%;background:#fff;opacity:.55;transition:.3s cubic-bezier(.3,1.6,.5,1)}.ar-p i:last-child{width:15px;height:15px}.ar-p .ja{background:#2b1255;opacity:.75}.ar-p .ag{background:#ff4f9a;opacity:1;scale:1.45;box-shadow:0 0 0 2.5px #fff}.ar-p i:last-child.ag{background:#ffd04c}
    .ar-l{position:absolute;left:0;top:0;display:none}.ar-l>div{display:flex;align-items:center;gap:7px;background:#fff;border-radius:999px;padding:4px 13px 4px 4px;box-shadow:0 5px 0 #2b125533;color:#2b1255;font:400 25px/1 'Lilita One',Fredoka,sans-serif;white-space:nowrap;animation:bannerPopIn .35s both}.ar-l img{width:36px;height:36px;border-radius:50%;display:block}.ar-l small{font:800 14px/1 Nunito,sans-serif;opacity:.75}.ar-l .um{background:#ffd04c}.ar-l b{font-weight:400;color:#fff;background:#ff4f9a;border-radius:999px;padding:4px 8px;font-size:18px;margin-right:-7px;animation:bannerPopIn .35s both}</style><div class="ar-p">${'<i></i>'.repeat(N)}</div>${gente.map(() => '<div class="ar-l"></div>').join('')}`;
  ctx.hud.append(hud); const pips = [...hud.querySelectorAll('.ar-p i')], etq = [...hud.querySelectorAll('.ar-l')], textos = [];
  function etiquetas(on) {
    const L = []; gente.forEach((g, k) => { const e = on && placarDe(est.n).get(g.i); if (!e) { if (textos[k]) { textos[k] = ''; etq[k].style.display = 'none'; } return; }
      const gan = e.perto && est.tau > VOO + PASSO * q + 850, dob = rod[est.n].ouro ? 2 : 1, cm = Math.round(e.d * 0.06 * rod[est.n].esc), s = `${e.p}|${cm}`; if (textos[k] !== s) { textos[k] = s; etq[k].style.display = 'block'; etq[k].innerHTML = `<div><img src="img/rosto-${g.w}.jpg" alt=""><span>${e.p - (e.perto ? dob : 0)}</span>${e.base ? `<small>${cm} cm</small>` : ''}</div>`; } if (gan && !etq[k].querySelector('b')) { etq[k].firstChild.classList.add('um'); etq[k].firstChild.insertAdjacentHTML('beforeend', `<b>+${dob}</b>`); }
      const f = flechas[k], t = V(0, 0, 1.75).applyMatrix4(f.o.matrixWorld), [x, y] = f.o.visible ? palco.naTela(t.x, t.y, t.z) : palco.naTela(...g.fim); const w = etq[k].firstChild.offsetWidth || 90; L.push({ k, x: x + w / 2 + 12, y, w, o: -(tiros[est.n].get(g.i)?.[1] ?? 0) + k * 0.1 }); }); L.sort((a, b) => a.o - b.o); // fixed order: labels never swap places
    const W = cv.clientWidth, h = 50; for (const l of L) { l.x = cl(l.x, l.w / 2 + 8, W - l.w / 2 - 8); l.y = cl(l.y, 170, cv.clientHeight - 90); }
    for (let r = 0; r < 14; r++) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j], ox = (a.w + b.w) / 2 + 6 - Math.abs(a.x - b.x), oy = h - Math.abs(a.y - b.y); if (ox > 0 && oy > 0) { const u = h - (b.y - a.y); a.y -= u * 0.5; b.y += u * 0.5; } }
    for (const l of L) { const g = gente[l.k]; if (!g.lx || est.tau < VOO + 400) { g.lx = l.x; g.ly = l.y; } g.lx += (l.x - g.lx) * 0.3; g.ly += (l.y - g.ly) * 0.3; etq[l.k].style.transform = `translate(${g.lx.toFixed(1)}px,${g.ly.toFixed(1)}px) translate(-50%,-50%)`; }
  }

  // ---------------------------------------------------------------- camera
  const cA = { p: V(0, 5.3, ZA + 14.6) }, cB = { p: V(0, 5, 10), a: V(0, CY, ZT), r: 3.2, ok: false }, P = V(), A = V(), F = V(); let visao = null, tAnt = -1;
  function filma(dt, e, festa) {
    if (!cam) return; const asp = cam.aspect, tp = cl(162 / (cv.clientHeight || 850), 0.17, 0.3), y0 = cA.p.y, z0 = cA.p.z, a1 = Math.atan2(CY + R * 1.17 - y0, z0 - ZT), a2 = Math.atan2(-1.25 - y0, z0 - ZA - 1.8), tv = Math.max(0.178 / asp, Math.tan((a1 - a2) / 2) / (0.94 - tp));
    const ang = (a1 + a2) / 2 + Math.atan((tp - 0.04) * tv), fz = suave(festa); P.copy(cA.p); F.set(0, Math.sin(ang), -Math.cos(ang)).multiplyScalar(20).add(P);
    if (fz) { P.lerp(V(0, 4, ZA + 14), fz); F.set(0, Math.sin(mist(ang, -0.03, fz)), -Math.cos(mist(ang, -0.03, fz))).multiplyScalar(20).add(P); }
    if (e > 0) { const d = cB.r / (tv * asp); A.set(cB.a.x - Math.sin(0.5) * d * 0.98, cB.a.y + d * 0.2, cB.a.z + Math.cos(0.5) * d * 0.98); P.lerp(A, e); P.y += Math.sin(e * Math.PI) * 0.9; F.lerp(A.copy(cB.a).add(V(cB.r * 0.36, cB.r * 0.12, 0)), e); }
    cam.position.copy(P); cam.fov = Math.atan(tv) * 114.592; cam.updateProjectionMatrix(); cam.lookAt(F); cam.updateMatrixWorld(); if (visao) visao(cam);
  }

  // ---------------------------------------------------------------- frame
  const D = V(), S = V(), T = V(), U = V(), Z1 = V(0, 0, 1), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(); let nAnt = -1, tic = 9, festeja = null, mirAnt = true, celebrou = -1, avisou = -1;
  const pula = (g, v = 5) => { if (g.b.y <= g.b.chao + 0.01) { g.vy = v; g.b.y += 0.02; g.b.estica(4); } };
  function quadro(dt, f, t) {
    if (!fechado || est.n < N - 1 || est.mirando) est = H.agora(Math.max(f, -1e6), ultimo); const o = rod[est.n], s = (f - est.ini) / 1000, tau = est.mirando ? -1 : est.tau, seg = t / 1000, resta = est.ini + MIRA - f;
    if (est.n !== nAnt) { nAnt = est.n; cena.vestir(o.ouro); for (const g of gente) { g.bateu = false; g.nasce = t; g.lx = 0; } o.baloes.forEach(b => b.furado = false); cB.ok = false; pips.forEach((e, i) => { e.className = i < est.n ? 'ja' : i === est.n ? 'ag' : ''; }); tic = 4; }
    if (f > 0 && est.mirando && o.nome && avisou !== est.n && s > 0.05) { avisou = est.n; if (s < 1.5) { ctx.faixa(o.nome, '', !!o.ouro, 950); som('ui_pop', {}); } }
    if (est.mirando && !fechado) { const n = Math.ceil(resta / 1000); if (n < tic && n > 0 && n <= 3 && f > 0 && joga && !tiros[est.n].has(eu)) { tic = n; som('ui_pop', {}); vibra(8); } if (m.on && resta < 60) solta(); }
    if (m.on && !pode()) { m.on = false; gente[0].quer = 0; }
    if (mirAnt && !est.mirando) { som('dive_whoosh', {}); vibra(25); } mirAnt = est.mirando;
    const chave = est.n + '|' + visto(est.n); if (chave !== mostrei) { mostrei = chave; ctx.placar(); }
    if (joga && !fechado && f > -1000) ctx.enviarFluxo(pacote(), 'a', 5);

    // target, wind, balloons
    const [ox, oy] = f < 0 ? [0, 0] : lugar(o, s, Math.max(0, tau) / 1000), calma = tau > VOO + 700 ? 0 : 1; cena.quadro(dt, seg, { x: ox, y: oy, esc: o.esc, vento: f < 0 ? 0 : o.vento * calma, tempoOn: est.mirando && f > -500, baloes: o.baloes }); cena.tempo(cl(resta / MIRA), est.mirando && resta < 3000 ? resta / 1000 : 0); cena.ilha.updateMatrixWorld(true);

    // my sight
    const mostra = m.on && Math.hypot(m.dx, m.dy) > 12; cena.mira.visible = false; let yaw0 = 0, pit0 = 0.62;
    if (mostra) { const [x, y] = ponto(t); gente[0].quer = cl(Math.hypot(m.dx, Math.max(0, m.dy)) / (m.curso * 1.35)); cena.mira.visible = m.f > 0.1; cena.mira.position.set(x, y, ZT + 0.75); cena.mira.scale.setScalar(cl((m.f - 0.1) * 5) * 1.05); yaw0 = Math.atan2(-(x - lugares[0][0]), ZA - ZT); pit0 = 0.5 + 0.045 * (y - 0.5); T.set(x, y, ZT + 0.75); } else gente[0].quer = joga ? 0 : gente[0].quer;

    // archers and arrows
    let me = null, box = null; gente.forEach((g, k) => {
      const b = g.b, tiro = tiros[est.n].get(g.i), Q = arqueiros[k], fl = flechas[k], des = g.i === eu && joga ? g.quer : tiro ? 0 : g.quer; g.puxa += (des - g.puxa) * Math.min(1, dt * (tiro ? 60 : 18)); const vs = (performance.now() - g.tw) / 1000, vib = tiro && vs < 1.2 ? Math.exp(-5 * vs) * Math.cos(vs * 46) : 0;
      g.yaw = mist(g.yaw ?? 0, k ? Math.sin(seg * 0.7 + k * 2) * 0.05 * (g.puxa > 0.1) : yaw0, Math.min(1, dt * 14)); g.pit = mist(g.pit ?? 0.62, k ? 0.62 + g.puxa * 0.08 : pit0, Math.min(1, dt * 14)); Q.pose(g.puxa, vib, g.yaw, g.pit);
      // body: leans back and squashes with the string
      b.wz += g.puxa * 21 * dt; b.vs -= (g.puxa * 46 + (g.puxa > 0.85 && m.on ? Math.sin(t * 0.05) * 14 : 0)) * dt; b.bracoE = b.bracoD = mist(b.bracoE ?? 0.3, g.festa ? 0.62 : 0.36, Math.min(1, dt * 10)); b.x = g.x; b.z = g.z + g.puxa * 0.2 * tam; if (tiro && !g.solto) { g.solto = true; b.estica(3.2); b.wz -= 5; if (vs < 0.5) { pula(g, 3); if (g.i !== eu) som('jump_boing', { b: { id: g.i }, v: 5 }); } } if (!tiro) g.solto = false;
      if (b.y > b.chao || g.vy > 0) { g.vy = (g.vy || 0) - 19 * dt; b.y += g.vy * dt; b.vy = g.vy; if (b.y <= b.chao) { b.y = b.chao; if (g.vy < -1) b.aperta(-g.vy * 0.9); g.vy = b.vy = 0; } }
      const vira = g.festa ? Math.PI * 2 + Math.sin(seg * 5) * 0.12 : Math.PI + g.yaw; b.ry += (vira - b.ry) * Math.min(1, dt * 9); if (g.festa) pula(g, 5.2);
      // arrow: on the string, floating just ahead of the bow (already shot, waiting for the others), flying, stuck
      Q.nock(S); Q.rumo(D); const e = tam * 1.02, a = fl.o; a.visible = f > -1e5; fl.uW.value.set(0, 0); U.copy(D).multiplyScalar(-1); QA.setFromUnitVectors(Z1, U);
      const nasce = cl((t - g.nasce) / 260); if (!tiro) { a.position.copy(S).addScaledVector(D, 1.64 * e); a.quaternion.copy(QA); a.scale.setScalar(e * nasce * (1 + 0.25 * Math.sin(nasce * 3.14))); if (!est.mirando && tau > 400) a.scale.multiplyScalar(1); return; }
      const [hx, hy] = [tiro[0] / 1000, tiro[1] / 1000], d = Math.hypot(hx, hy), tk = tau - k * PASSO; D.set(0, Math.sin(0.62), -Math.cos(0.62)); S.set(g.x, 0.17 + tam * 1.45, g.z - tam * 0.78);
      const h = 1 - Math.exp(-vs * 7), flut = Math.sin(seg * 3 + k * 1.7) * 0.05; const hv = T.copy(S).addScaledVector(D, tam * (1.0 + 1.25 * h)); hv.y += flut; const u = cl(tk / VOO), uu = u < 0.5 ? mist(0, 0.42, suave(u * 1.0) * 2) : mist(0.42, 1, suave((u - 0.5) * 2) * 0.35 + (u - 0.5) * 2 * 0.65);
      const H0 = hv.clone(), W = d <= 1 ? cena.noAlvo(hx, hy, V()) : cena.ilha.localToWorld(V(hx * R * o.esc, hy * R * o.esc + cena.alvo.position.y, 0.3)); g.fim = [W.x, W.y, W.z]; const wx = o.vento * R, esc = mist(e, 1.12, suave(u * 1.6));
      const pos = (v, r) => r.set(mist(H0.x, W.x - wx, v) + wx * v * v, mist(H0.y, W.y, v) + 4 * 1.5 * v * (1 - v), mist(H0.z, W.z, v)); // the wind bends the path
      if (tk <= 0) { a.position.copy(H0); a.quaternion.setFromUnitVectors(Z1, U.copy(D).multiplyScalar(-1)); a.scale.setScalar(e); fl.uW.value.set(Math.sin(seg * 17 + k) * 0.03 + vib * 0.12, Math.cos(seg * 13 + k) * 0.03); }
      else if (u < 1 || d > 1) { const v = u < 1 ? uu : 1 + (tk - VOO) / 1500; pos(v, a.position); pos(v + 0.01, U).sub(a.position).normalize().negate(); a.quaternion.setFromUnitVectors(Z1, U); a.scale.setScalar(esc); fl.uW.value.set(Math.sin(tau * 0.045 + k) * 0.05 * (1 - u * 0.5), Math.cos(tau * 0.04) * 0.04); if (v > 1.7) a.visible = false; }
      else { pos(0.995, S); pos(1, U).sub(S).normalize().negate(); a.position.copy(W); a.quaternion.setFromUnitVectors(Z1, U).premultiply(QB.copy(cena.alvo.quaternion)); a.scale.setScalar(esc); const w = (tk - VOO) / 1000, A2 = Math.exp(-3.4 * w) * 0.34; fl.uW.value.set(Math.sin(w * 38 + k) * A2 * 0.5, Math.cos(w * 41) * A2); }
      if (tk >= VOO && !g.bateu) { g.bateu = true; const r = placarDe(est.n).get(g.i), novo = tk < VOO + 400; if (r.balao >= 0) { const B = o.baloes[r.balao]; if (!B.furado) { B.furado = true; if (novo) { cena.baloes[r.balao].g.getWorldPosition(U); cena.confete(U, 26, 0.9); som('bumper_bounce', { v: 6, b: { id: g.i } }); } } } if (novo && d <= 1) { cena.bate(hx, hy, 1); som('suction_thwop', { b: { id: g.i } }); if (g.i === eu) vibra(30); } }
      if (d < 1.35) { box ??= [9, 9, -9, -9]; box[0] = Math.min(box[0], hx); box[1] = Math.min(box[1], hy); box[2] = Math.max(box[2], hx); box[3] = Math.max(box[3], hy); }
    });
    if (mostra && m.f > 0.1) { const fl = flechas[0].o.position, sx = fl.x, sy = fl.y, sz = fl.z, x = cena.mira.position.x, y = cena.mira.position.y; cena.trilha((v, r) => r.set(mist(sx, x, v), mist(sy, y, v) + 6 * v * (1 - v), mist(sz, ZT, v)), 9, cl((m.f - 0.1) * 4)); } else cena.trilha(null, 0, 1);

    // reveal: camera, labels, the closest one parties
    let e = 0; if (tau >= 0) { const e1 = est.n === N - 1 ? REV - 1450 : REV - 1350; e = suave(tau / (VOO * 0.95)) * (1 - suave((tau - e1) / 850)); const c = cena.alvo.getWorldPosition(D), r = R * o.esc; box ??= [-0.8, -0.8, 0.8, 0.8]; const bx = (Math.min(box[0], -0.1) + Math.max(box[2], 0.1)) / 2, by = (Math.min(box[1], -0.1) + Math.max(box[3], 0.1)) / 2, raio = cl(Math.max(Math.max(box[2], 0.1) - Math.min(box[0], -0.1), (Math.max(box[3], 0.1) - Math.min(box[1], -0.1)) * 0.8) / 2 * r + 1.15, 2.1, 4), k = cB.ok ? Math.min(1, dt * 5) : 1; cB.ok = true; T.set(c.x + bx * r, c.y + by * r, ZT); cB.a.lerp(T, k); cB.r = mist(cB.r, raio, k); }
    filma(dt, festeja ? 0 : e, festeja ? (t - festeja) / 900 : 0);
    const mostraEtq = tau > VOO + PASSO * q + 200 && tau < REV - 1150 && !festeja; etiquetas(mostraEtq);
    if (tau > VOO + PASSO * q + 850 && celebrou !== est.n) { celebrou = est.n; if (tau < REV - 1000) for (const g of gente) if (placarDe(est.n).get(g.i)?.perto) { som('collect_chime', { de: g.i }); flechas[gente.indexOf(g)].o.getWorldPosition(U); cena.confete(U, 24, 0.8, WHO[g.w].c); } }
    if (!festeja) for (const g of gente) g.festa = tau > VOO + PASSO * q + 850 && !!placarDe(est.n).get(g.i)?.perto;
    if (est.n === N - 1 && tau > REV - 250 && !fechado) ctx.acabar();
  }
  await palco.preparar();
  const rb = { n: -1 }; // test player
  return {
    quadro, pontos,
    receber(de, d) { if (!d || typeof d !== 'object') return; if (Array.isArray(d.t)) d.t.slice(0, N).forEach((t, n) => t && marca(n, de, t)); const g = gente.find(o => o.i === de); if (g && Number.isFinite(d.p)) g.quer = cl(d.p / 10); if (Array.isArray(d.r) && !ctx.anfitriao()) H.ouve(d.r); },
    aoAcabar() { fechado = true; m.on = false; if (joga) { ctx.enviar(pacote()); tarefas.push(setTimeout(() => ctx.enviar(pacote()), 130)); } ctx.placar(); },
    festa(ids) { festeja = performance.now(); for (const g of gente) g.festa = ids.includes(g.i); let n = 0; const solta = () => { for (const g of gente) if (g.festa) cena.confete(V(g.x, 2.6 * tam, g.z), 22, 1); if (++n < 4) tarefas.push(setTimeout(solta, 800)); }; solta(); },
    resumo: () => ({ t: tiros.map(l => [...l]), r: Array.from({ length: N }, (_, n) => H.trava[n] ?? null) }),
    restaurar(x) { if (!x || !Array.isArray(x.t)) return; x.t.slice(0, N).forEach((l, n) => Array.isArray(l) && l.forEach(e => Array.isArray(e) && marca(n, e[0], e[1]))); if (Array.isArray(x.r)) H.ouve(x.r); },
    robo(f) {
      if (!pode()) return; const s = f - est.ini; if (rb.n !== est.n) { rb.n = est.n; rb.em = MIRA * (0.4 + Math.random() * 0.35); rb.ex = (Math.random() - 0.5) * 3.6; rb.ey = (Math.random() - 0.5) * 3.6; rb.b = Math.random() < 0.5 ? Math.floor(Math.random() * 2) : -1; }
      if (s < MIRA * 0.14) return; if (!m.on) comeca(cv.clientHeight * 0.72); const a = alvoAgora(), b = a.o.baloes[rb.b], r = R * a.o.esc, k = R * 1.45 / m.curso, x = a.x + (b ? b.x * r : 0) + rb.ex * 0.7 - a.o.vento * R * 0.75, y = a.y + (b ? b.y * r : 0) + rb.ey * 0.7, g = suave((s - MIRA * 0.14) / (MIRA * 0.2)); puxa(-x / k / 0.8 * g, (y - CY + R * 1.45) / k * g); if (s > rb.em) solta();
    },
    fim() { tarefas.forEach(clearTimeout); hud.remove(); if (sc) { [sc.left, sc.right, sc.top, sc.bottom] = antes; sc.updateProjectionMatrix(); } cam = null; palco.fechar(); },
    teste: { get est() { return est; }, tiros, cena, comeca, puxa, solta, olhar(f) { visao = f; }, V }, // photos and tests only
  };
}
