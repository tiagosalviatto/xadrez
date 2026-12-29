// corrida.js: one-button race. Hold = accelerate, release = brake. Each phone drives its own kart on its own lane.
// Files: corrida-pista.js (circuits + driving, testable in node), corrida-cena.js (shapes).
// Network: about 8 states a second {p: [distance, speed, holding, room time], b: last crash, f: finish time}. The others run the same
// driving code between two states, so they never leave the lane; the difference is absorbed as a little extra speed.
import { V, PAL, WHO } from '../kit.js';
import { criarPista, anda, podeIr, CIRCUITOS, FIS, LARGADA, VOLTAS } from './corrida-pista.js';
import { criarTrilho, criarKart, formasKart, criarEnfeites, criarFestim, lugar, FAIXA } from './corrida-cena.js';
const ESPERA = 8000, H = 1 / 120, lim = (v, a, b) => Math.max(a, Math.min(b, v)), suave = (t) => { t = lim(t, 0, 1); return t * t * (3 - 2 * t); }, volta = (a) => Math.atan2(Math.sin(a), Math.cos(a)), int = Number.isInteger, FOV = 46, TAM = 0.7;

export async function criar(ctx) {
  const { THREE, arena, eu, joga, jogadores, q, som, vibra } = ctx, R = ctx.semente(), palco = arena.palcoDeJogo(), G = palco.grupo, P = criarPista(Math.floor(R() * CIRCUITOS.length) % CIRCUITOS.length, q), lw = FAIXA[q], cores = jogadores.map(c => WHO[c.w].c), eus = jogadores.findIndex(c => c.i === eu), hud = ctx.hud || document.getElementById('hud'), relogios = [];
  let morto = false, acabou = false, cam = null, ultF = null; const depois = (f, ms) => relogios.push(setTimeout(() => { if (!morto) f(); }, ms));

  // ---- stage
  const nuvens = arena.cena.children.filter(o => o.isMesh && !o.castShadow && o.frustumCulled && o.geometry.index), luz = palco.luz, sc = luz.shadow.camera, luz0 = { p: luz.position.clone(), t: luz.target.position.clone(), s: [sc.left, sc.right, sc.top, sc.bottom], r: luz.shadow.radius };
  nuvens.forEach(n => { n.visible = false; }); Object.assign(sc, { left: -13, right: 13, top: 13, bottom: -13 }); sc.updateProjectionMatrix(); luz.shadow.radius = 2.2;
  const trilho = criarTrilho(THREE, P, cores), enf = criarEnfeites(THREE, P, trilho.meia, R, nuvens[0]), festim = criarFestim(THREE); G.add(trilho.g, enf.g, enf.nuvens, ...festim.malhas);
  const espia = new THREE.Mesh(new THREE.PlaneGeometry(1e-4, 1e-4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); espia.frustumCulled = false; espia.onBeforeRender = (r, s, c) => { if (c.isPerspectiveCamera) cam = c; }; G.add(espia); // the stage has no public camera: take it from the first drawn frame
  palco.camera({ pontos: [V(-24, 0, -34), V(24, 0, 34)], el: 60, faixa: [0.1, 0.96], fov: FOV });

  // ---- karts
  formasKart(THREE);
  const J = jogadores.map((c, k) => {
    const K = criarKart(THREE, cores[k]), m = palco.mascote(c.w, TAM); G.add(K.g, K.sombra); m.pai(K.jeito); m.y = m.chao = 0.2; m.z = -0.02; m.ph = 0; m.ry = 0; const tag = document.createElement('span'); tag.className = 't-nome'; tag.style.cssText = 'position:absolute;left:0;top:0;transition:opacity .4s;opacity:0'; tag.textContent = c.i === eu ? 'Você' : c.n; hud.append(tag);
  return { k, i: c.i, m, K, tag, lat: (k - (q - 1) / 2) * lw, S: LARGADA, v: 0, y: 0, vy: 0, ar: false, calor: 0, r: 0, ex: 0, ev: [], seg: false, bat: null, nb: 0, fim: null, fixo: null, giro: 0, wobA: 0, esc: 1, ve: 0, ax: 0, fumo: 0, pos: k, lug: { x: 0, y: 0, z: 0, a: 0, b: 0 }, cima: 0, arf: 0 };
  }), eue = J[eus]; let ligado = ctx.fase() < 1500, pediu = 0; // a page that reloaded waits to hear where its kart was

  // ---- the finger: anywhere, any number of fingers. A finger that is already down when the race starts counts too.
  const dedos = new Set(), cv = document.getElementById('arena'), cedo = { pointerdown: (e) => { if (joga && ctx.fase() < 0) dedos.add(e.pointerId); }, pointerup: (e) => dedos.delete(e.pointerId), pointercancel: (e) => dedos.delete(e.pointerId) }, larga = () => dedos.clear(); for (const [k, f] of Object.entries(cedo)) window.addEventListener(k, f); document.addEventListener('visibilitychange', larga);
  ctx.toque({ inicio: (p) => dedos.add(p.id), fim: (p) => dedos.delete(p.id) }); let piloto = false, pilotoEm = -1e9; const segura = () => (ultF - pilotoEm < 600 ? piloto : dedos.size > 0);

  let curto = false; const mostra = () => { curto = true; ctx.placar(); curto = false; }; // the pills show the place (a time does not fit with 4), the result card the time
  // ---- score: arrival time in ms of the room clock; who did not arrive is ranked by distance
  const prazo = () => { let p = ctx.duracao; for (const j of J) if (j.fim != null) p = Math.min(p, j.fim + ESPERA); return p; }, dist = (j) => Math.max(0, j.fixo ?? j.S), pontos = (i) => { const j = J.find(c => c.i === i); return !j ? 0 : j.fim != null ? 100000 - j.fim : Math.floor(Math.min(P.total - 0.2, dist(j)) * 10); };
  const ordem = () => J.slice().sort((a, b) => pontos(b.i) - pontos(a.i) || a.k - b.k), relogio = (ms) => { const d = Math.floor(ms / 100); return `${Math.floor(d / 600)}:${String(Math.floor(d / 10) % 60).padStart(2, '0')},${d % 10}`; };
  function chegou(j, t) { if (!int(t) || t < 5000 || t > ctx.duracao || (j.fim != null && j.fim <= t)) return; const novo = j.fim == null; j.fim = t; ordem().forEach((o, k) => { o.pos = k; }); if (!novo) return; j.bat = null; const p = lugar(P, 0, 0, {}); for (const l of [-1, 1]) { const x = p.x - Math.cos(p.a) * l * (trilho.meia + 0.6), z = p.z + Math.sin(p.a) * l * (trilho.meia + 0.6); festim.confete(x, p.y + 2.2, z, 34, 7); } som(j === eue ? 'qualified_fanfare' : 'collect_chime', { de: j.i }); if (j === eue) { vibra([40, 40, 90]); ctx.faixa(ordem().indexOf(j) + 1 + 'º', '', true, 1300); } mostra(); }

  // ---- driving
  function bate(j, t) { const k = P.curva(j.S), s = P.mod(j.S); j.bat = { t, s, lado: Math.sign(k) || 1, bola: false }; j.v = 0; j.calor = 0; j.ar = false; j.y = P.alt(s); som('stumble_wobble', { b: { id: j.i } }); som('bumper_bounce', { b: { id: j.i }, v: 5 }); if (j === eue) vibra([50, 30, 80]); j.m.empurra(j.bat.lado, 0.4, 9); j.m.estica(6); const p = j.lug; for (let i = 0; i < 6; i++) festim.sopro(p.x, p.y + 0.3, p.z, 0.32, Math.random() * 3 - 1.5, 1 + Math.random(), Math.random() * 3 - 1.5); }
  function eventos(j, t) {
    const meu = j === eue, b = { id: j.i }; for (const e of j.ev) {
      if (e === 'turbo') { som('turbo_boost', { b }); j.sopra = t + 500; if (meu) vibra(20); j.ve -= 3; } else if (e === 'pulo') { som('jump_boing', { b }); j.m.estica(7); j.ve += 4; if (meu) vibra(12); }
      else if (e === 'pouso') { som('land_squish', { b, v: 3 + (j.queda || 0) * 0.6 }); j.m.aperta(6); j.ve -= 6; if (meu) vibra(22); const p = j.lug; for (const l of [-1, 1]) festim.sopro(p.x + l * Math.cos(p.a) * 0.6, p.y + 0.15, p.z - l * Math.sin(p.a) * 0.6, 0.26, l * Math.cos(p.a) * 1.6, 0.5, -l * Math.sin(p.a) * 1.6); }
      else if (e === 'volta' && meu && Math.floor(j.S / P.L) === VOLTAS - 1) { aviso.style.opacity = 1; aviso.style.animation = 'none'; void aviso.offsetWidth; aviso.style.animation = ''; depois(() => { aviso.style.opacity = 0; }, 1700); som('ui_pop'); vibra([30, 30, 30]); }
    } j.ev.length = 0;
  }
  // Fixed steps counted on the room clock (`j.tt`), so a race lasts the same on a fast and on a slow phone.
  function dirijo(f0, f1) {
    const j = eue, fim = prazo(), P1 = H * 1000; if (j.tt == null || j.tt < f0 - P1 * 2 || j.tt > f1 + 100) j.tt = f0; for (; j.tt + P1 <= f1 && j.tt + P1 <= fim; j.tt += P1) { const t = j.tt;
      if (j.fim != null) return; if (j.bat) { if (t - j.bat.t < FIS.volta) continue; volto(j); }
      j.seg = segura(); const S0 = j.S; anda(j, j.seg, H, P); if (j.ev.includes('fora')) { j.nb++; j.ult = [j.nb, Math.round(j.S * 100), Math.round(t)]; bate(j, Math.round(t)); manda(true); }
      if (j.S >= P.total) { chegou(j, Math.round(t + H * 1000 * (P.total - S0) / Math.max(1e-6, j.S - S0))); manda(true); if (j.fim == null) j.S = P.total - 0.2; }
      eventos(j, t);
    }
  }
  const volto = (j) => { j.bat = null; j.v = 0; j.calor = 0; j.m.aperta(4); som('recover_pop', { b: { id: j.i } }); };
  function sigo(j, f0, f1) {
    const P2 = H * 2000; if (j.tt == null || j.tt < f0 - P2 * 2 || j.tt > f1 + 100) j.tt = f0; for (; j.tt + P2 <= f1; j.tt += P2) { const t = j.tt; if (j.fim != null) return; if (j.bat) { if (t - j.bat.t < FIS.volta) { j.ex = 0; continue; } volto(j); }
      const passo = lim(j.ex * 5, -j.v * 0.8 - 1, 9), h = H * 2, v = j.v; j.ex -= passo * h; if (t - (j.visto || -1e9) > 1500) j.seg = false; j.v = Math.max(0, v + passo); const dv = passo; anda(j, j.seg, h, P, true); j.v = Math.max(0, j.v - dv); j.ev = j.ev.filter(e => e !== 'fora'); if (j.S > P.total + 2.5) j.S = P.total + 2.5; eventos(j, t); }
  }
  let enviouEm = 0; const estado = (j) => ({ p: [Math.round(j.S * 100), Math.round(j.v * 100), j.seg ? 1 : 0, Math.round(ctx.fase())], ...(j.ult ? { b: j.ult } : {}), ...(j.fim != null ? { f: j.fim } : {}) });
  const manda = (ja) => { if (!eue || !ligado || !joga) return; const n = performance.now(); if (!ja && n - enviouEm < (eue.fim != null ? 900 : 1000 / ctx.hz)) return; enviouEm = n; ctx.enviar(estado(eue)); };
  function ouve(j, d, sync) { // the state of kart j as told by its owner (or by whoever answered after a reload)
    if (Array.isArray(d.b) && d.b.length === 3 && d.b.every(int) && d.b[0] > j.nb) { j.nb = d.b[0]; const S = d.b[1] / 100, idade = ctx.fase() - d.b[2]; j.ult = d.b; if (idade < FIS.volta && S > -9 && S < P.total) { j.S = Math.abs(S - j.S) < 6 ? j.S : S; j.alvoB = S; bate(j, d.b[2]); } }
    if (Array.isArray(d.p) && d.p.length === 4 && d.p.every(Number.isFinite)) { const [S, v, s, t] = d.p; if (t < (j.visto || -1e9)) return; j.visto = t; const o = { S: lim(S / 100, -9, P.total + 1), v: lim(v / 100, 0, 30), y: 0, vy: 0, ar: P.noVao(S / 100), calor: 0, ev: [] }; for (let r = lim(ctx.fase() - t, 0, 700) / 1000; r > 0 && !j.bat; r -= 0.03) anda(o, !!s, Math.min(r, 0.03), P, true); const e = o.S - j.S; j.seg = !!s; if (!j.bat) j.v = o.v; if (sync || Math.abs(e) > 14) { j.S = o.S; j.ex = 0; j.ar = P.noVao(o.S); j.y = P.alt(o.S); j.vy = 0; } else j.ex = e; }
    if (d.f != null) chegou(j, d.f); if (int(d.F)) j.fixo = d.F / 100;
  }

  // ---- pose of everything
  function posa(dt, f, t) {
    for (const j of J) {
      const K = j.K, m = j.m; let S = j.S + (acabou || j.bat || j.fim != null || f < 0 ? 0 : j.v * lim(f - (j.tt ?? f), 0, 20) / 1000), l = j.lat, sobe = 0, yaw = 0, pit = 0, rol = 0, v = j.v, esc = 1; m.stop = 0;
      if (j.bat) { const u = lim((f - j.bat.t) / FIS.volta, 0, 1), g = Math.min(1, u / 0.74), w = u > 0.74 ? (u - 0.74) / 0.26 : 0; if (j.alvoB != null) { j.S += (j.alvoB - j.S) * Math.min(1, dt * 9); S = j.S; } const fora = Math.sin(Math.PI * Math.pow(g, 0.8)); l += j.bat.lado * 2.1 * fora; S += 2.6 * Math.sin(Math.PI * g); sobe = 2.9 * 4 * g * (1 - g) + 0.55 * 4 * w * (1 - w); const s = suave(g); yaw = -j.bat.lado * s * 12.566; rol = j.bat.lado * Math.sin(Math.PI * g) * 0.7; pit = -Math.sin(Math.PI * 2 * g) * 0.35; esc = 1 + 0.16 * Math.sin(Math.PI * g); if (w > 0 && !j.bat.bola) { j.bat.bola = true; j.ve -= 7; m.aperta(6); som('land_squish', { b: { id: j.i }, v: 6 }); } } else j.alvoB = null;
      if (j.fim != null) { const s = Math.max(0, f - j.fim) / 1000, alvo = P.total + 5.4 * (1 - Math.exp(-3 * s)); j.S = S = alvo > j.S || s > 0.5 ? j.S + (alvo - j.S) * Math.min(1, dt * 14) : j.S; v = 16 * Math.exp(-3 * s); const d = suave((s - 0.15) / 0.95); yaw = Math.PI * d * (j.k % 2 ? 1 : -1); rol = Math.sin(Math.PI * d) * 0.16 * (j.k % 2 ? 1 : -1); if (d > 0 && d < 1 && Math.random() < dt * 22) festim.sopro(j.lug.x, j.lug.y + 0.2, j.lug.z, 0.26); }
      j.Sv = j.bat ? j.S : S; const p = lugar(P, S, l, j.lug), dv = (v - j.ax) / Math.max(dt, 0.004); j.ax = v; const k = P.curva(S), perigo = j.bat || j.ar || j.fim != null ? 0 : lim((j.r - 0.72) / 0.6, 0, 1); j.wobA += (perigo - j.wobA) * Math.min(1, dt * 10);
      const chao = p.y, sm = K.sombra; sm.visible = !P.noVao(S); sm.position.set(p.x, chao + 0.05, p.z); sm.rotation.order = 'YXZ'; if (j.ar) { p.y += Math.max(0, j.y - P.alt(S)); } p.y += sobe; const inc = j.ar ? Math.atan2(j.vy, Math.max(6, v)) * 0.75 : P.noVao(S) ? 0 : Math.atan2(P.alt(S + 0.5) - P.alt(S - 0.5), 1); j.arf += (inc - j.arf) * Math.min(1, dt * 14);
      j.ve += ((1 - j.esc) * 240 - 13 * j.ve) * dt; j.esc = lim(j.esc + j.ve * dt, 0.72, 1.3); K.g.position.set(p.x, p.y, p.z); K.g.rotation.set(-j.arf + pit, p.a + yaw, 0); const tremor = Math.sin(t / 1000 * 31 + j.k) * j.wobA, lado = lim(k * v * v / 60, -1, 1);
      j.giro += (lado - j.giro) * Math.min(1, dt * 9); K.jeito.rotation.set(lim(-dv * 0.006, -0.12, 0.12), j.giro * 0.1 * (1 + j.wobA) + tremor * 0.07, -p.b * (Math.abs(yaw) > 1.6 ? -1 : 1) + rol + (j.bat ? 0 : j.giro * (0.1 + 0.2 * j.wobA) + tremor * 0.11)); K.jeito.scale.set(esc / Math.sqrt(j.esc), esc * j.esc, esc / Math.sqrt(j.esc)); K.jeito.position.y = j.bat ? 0 : Math.abs(tremor) * 0.05;
      K.gira += (j.bat ? 14 : v) * dt / 0.265; K.re.rotation.x = K.gira; const vira = lim(k * 3.2 + tremor * 0.2, -0.5, 0.5); for (const r of [K.fe, K.fd]) r.rotation.set(K.gira, vira, 0); K.vol.rotation.z = -vira * 1.6;
      m.vx = j.giro * -6 + tremor * 3; m.vz = -lim(dv, -20, 20) * 0.18; m.ry = 0; const festa = j.festa || (j.fim != null && f - j.fim > 900 && f - j.fim < 2600); m.bracoE = festa ? 0.75 + Math.sin(t / 90) * 0.25 : j.bat ? 0.6 : j.ar ? 0.35 : -0.1; m.bracoD = festa ? 0.75 - Math.sin(t / 90) * 0.25 : m.bracoE;
      const rabo = (s, r, cor) => { const x = s + Math.random() * 0.3 - 0.15, c = Math.cos(p.a), n = Math.sin(p.a), d = 0.9 + Math.random() * 0.4; festim.sopro(p.x - n * d - c * x, p.y + 0.14 + Math.random() * 0.2, p.z - c * d + n * x, r * (0.45 + Math.random()), -c * s * 2 + Math.random() - 0.5, 0.3 + Math.random(), n * s * 2 + Math.random() - 0.5, cor); };
      if (j.sopra > f) for (const s of [-0.3, 0.3]) if (Math.random() < dt * 26) rabo(s, 0.17, Math.random() < 0.6 ? 0xffffff : PAL.sun);
      if (j.wobA > 0.3 && Math.random() < dt * 30 * j.wobA) rabo(Math.sign(k) * 0.5, 0.15);
      if (j === eue && j.wobA > 0.45 && t - (j.chia || 0) > 330) { j.chia = t; som('tire_squeal', { b: { id: j.i }, tom: 0.9 + 0.4 * j.wobA }); vibra(8); } const alt = p.y - chao; sm.rotation.set(-Math.atan2(P.alt(S + 0.5) - P.alt(S - 0.5), 1), p.a + yaw, -p.b); sm.scale.setScalar(1 + alt * 0.12); sm.material.uniforms.o.value = 0.7 / (1 + alt * 0.9);
    }
  }

  // ---- camera: behind and above, turns with the long bend of the track and not with the kart
  const olho = { S: LARGADA, fora: 0, lat: eue ? eue.lat * 0.22 : 0, pos: V(0, 0, 0), al: V(0, 0, 0), az: P.camA(LARGADA), novo: true }, A = V(0, 0, 0), B = V(0, 0, 0); let espect = null;
  function filma(dt, f) {
    if (!cam) return; const W = cv.clientWidth || 1, Ht = cv.clientHeight || 1, asp = W / Ht, alvo = eue || (espect = espect && f - espect.em < 4000 ? espect : { j: ordem()[0], em: f }).j, tg = Math.tan(FOV * Math.PI / 360), need = trilho.meia * 2 + 1.7 + q * 0.12, D = Math.max(14.4, need / (2 * tg * Math.min(asp, 1.1))), el = 0.67;
    const parado = alvo.fim != null ? suave((f - alvo.fim) / 1600) : 0, Dq = D * (1 + 0.32 * parado), Sq = Math.min(alvo.Sv ?? alvo.S, P.total + 5.4), d = Sq - olho.S; if (Math.abs(d) > 30) olho.S = Sq; else olho.S += d * (1 - Math.exp(-11 * dt)); olho.fora += ((alvo.bat ? alvo.bat.lado * 2.1 : 0) - olho.fora) * (1 - Math.exp(-4 * dt)); const lat = olho.lat + olho.fora, s = olho.S, a = P.camA(s), frente = 2.5 + (D - 14) * 0.2 + 1.6 * parado; A.set(P.camX(s) + Math.sin(a) * frente - Math.cos(a) * lat, P.camY(s) + 0.6, P.camZ(s) + Math.cos(a) * frente + Math.sin(a) * lat);
    B.set(A.x - Math.sin(a) * Math.cos(el) * Dq, A.y + Math.sin(el) * Dq, A.z - Math.cos(a) * Math.cos(el) * Dq);
    // before the start: the whole circuit, then one soft descent to the kart
    const e = suave((f + 3400) / 2900); if (e < 1) { const G2 = Math.max(62, 25 / (tg * asp)), cx = 0, cz = 0, ox = cx - Math.sin(a) * 0.75 * G2, oz = cz - Math.cos(a) * 0.75 * G2, h = 0.85 * G2; A.set(cx + (A.x - cx) * e, A.y * e - 4 * (1 - e), cz + (A.z - cz) * e); const g = 1 - Math.pow(1 - e, 1.6); B.set(ox + (B.x - ox) * g, h + (B.y - h) * g, oz + (B.z - oz) * g); }
    const v = jogo.visao; if (v) { B.set(...v.de); A.set(...v.para); }
    cam.fov = v ? v.fov : FOV; cam.aspect = asp; cam.position.copy(B); cam.lookAt(A); cam.updateProjectionMatrix(); cam.projectionMatrix.elements[9] = v ? 0 : -0.06; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
    const x = Math.round((v ? A.x : P.camX(s) + Math.sin(a) * 3) * 4) / 4, z = Math.round((v ? A.z : P.camZ(s) + Math.cos(a) * 3) * 4) / 4; luz.position.set(luz0.p.x + x, luz0.p.y, luz0.p.z + z); luz.target.position.set(x, 0, z); luz.target.updateMatrixWorld();
  }

  // ---- arrows painted on my lane before the next curve: mint = keep going, yellow = ease off, red = brake now
  const cOk = new THREE.Color(PAL.mint), cMeio = new THREE.Color(0xffa800), cNao = new THREE.Color(0xff2d55), cAgora = new THREE.Color(PAL.mint);
  function avisa(dt, f) {
    const u = trilho.U; u.uT.value = Math.max(0, f) / 1000 % 1000; if (!eue || eue.fim != null || acabou) { u.uF.value.y = 0; return; } const s = P.mod(eue.S); let c = null, m = 1e9; for (const o of P.curvas) { let d = P.rel(o.b, s); if (d < 0.5) d += d < -P.L / 2 ? P.L : 1e6; if (d < m) { m = d; c = o; } } if (!c || m > 60) { u.uF.value.y = 0; return; }
    const pou = P.rel(c.a, P.pouso), ini = c.a - (pou > 0 && pou < 15 ? Math.max(0, pou - 0.6) : 13), d = Math.max(0, P.rel(c.a + 1.5, s)), pode = Math.sqrt(c.min * c.min + 2 * FIS.freio * 0.8 * d), r = eue.v / pode, alvo = r < 0.93 ? cOk : r < 1.03 ? cMeio : cNao; cAgora.lerp(alvo, Math.min(1, dt * 14)); u.uFc.value.copy(cAgora); u.uF.value.set(P.mod(ini), c.b - ini, eus);
  }

  // ---- small live map and my position
  const caixa = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < P.N; i++) { caixa[0] = Math.min(caixa[0], P.X[i]); caixa[1] = Math.min(caixa[1], P.Z[i]); caixa[2] = Math.max(caixa[2], P.X[i]); caixa[3] = Math.max(caixa[3], P.Z[i]); }
  const MW = 66, esc = MW / (caixa[2] - caixa[0]), MH = (caixa[3] - caixa[1]) * esc, mx = (x) => (caixa[2] - x) * esc, my = (z) => (caixa[3] - z) * esc; let risco = ''; for (let i = 0; i <= P.N; i += 3) { const k = i % P.N; if (P.noVao(k * P.ds)) { risco += 'M'; continue; } risco += (risco === '' || risco.endsWith('M') ? (risco.endsWith('M') ? '' : 'M') : 'L') + mx(P.X[k]).toFixed(1) + ' ' + my(P.Z[k]).toFixed(1); } risco = risco.replace(/M+/g, 'M').replace(/M$/, '');
  const g0 = lugar(P, 0, 0, {}), mapa = document.createElement('div'); mapa.style.cssText = `position:absolute;right:20px;top:calc(var(--topo) + 74px);width:${MW}px;height:${MH.toFixed(0)}px;transition:opacity .4s;opacity:0`;
  mapa.innerHTML = `<svg width="${MW}" height="${MH.toFixed(0)}" style="overflow:visible;display:block" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${risco}" stroke="#2b1255" stroke-opacity=".55" stroke-width="12"/><path d="${risco}" stroke="#fff" stroke-width="7"/><path d="M${(mx(g0.x) - 5 * Math.cos(g0.a)).toFixed(1)} ${(my(g0.z) + 5 * Math.sin(g0.a)).toFixed(1)}L${(mx(g0.x) + 5 * Math.cos(g0.a)).toFixed(1)} ${(my(g0.z) - 5 * Math.sin(g0.a)).toFixed(1)}" stroke="#ff4f9a" stroke-width="5"/></svg>`;
  for (const j of J) { const e = document.createElement('img'), T = j === eue ? 27 : 21; e.src = `img/rosto-${jogadores[j.k].w}.jpg`; e.alt = ''; e.style.cssText = `position:absolute;left:${-T / 2}px;top:${-T / 2}px;width:${T}px;height:${T}px;border-radius:50%;border:${j === eue ? '3px solid #fff' : '2px solid #ffffffd0'};box-shadow:0 2px 5px #2b125566;z-index:${j === eue ? 2 : 1};background:#fff`; mapa.append(e); j.pino = e; }
  const placa = document.createElement('div'); placa.style.cssText = 'position:absolute;left:18px;top:calc(var(--topo) + 66px);display:grid;justify-items:start;gap:8px;transition:opacity .4s;opacity:0'; placa.innerHTML = '<div class="t-banner sol" style="animation:none;font-size:58px"></div><span class="t-hud"></span>'; const [lugarE, voltaE] = placa.children; hud.append(mapa); if (eue) hud.append(placa);
  const aviso = document.createElement('div'); aviso.className = 't-banner sol'; aviso.textContent = 'Última volta!'; aviso.style.cssText = 'position:absolute;left:0;right:0;top:calc(var(--topo) + 236px);text-align:center;font-size:clamp(34px,10.5vw,58px);opacity:0;transition:opacity .3s'; hud.append(aviso); // above the kart, the road ahead stays free
  let placarEm = 0, op = null;
  function painel(dt, f, t) {
    const on = f > -700 && !acabou ? '1' : '0'; if (on !== op) { op = on; mapa.style.opacity = placa.style.opacity = on; } if (!eue || eue.fim != null) placa.style.opacity = '0';
    for (const j of J) j.pino.style.transform = `translate(${mx(j.lug.x).toFixed(1)}px,${my(j.lug.z).toFixed(1)}px)`;
    if (t - placarEm > 350 && f > 0 && !acabou) { placarEm = t; ordem().forEach((j, k) => { if (j === eue && j.pos !== k && f > 1500) { lugarE.animate([{ scale: 0.6 }, { scale: 1.25 }, { scale: 1 }], { duration: 260 }); som('ui_pop'); } j.pos = k; }); mostra(); }
    if (eue) { const p = eue.pos + 1 + 'º', v = `${lim(Math.floor(eue.S / P.L) + 1, 1, VOLTAS)}/${VOLTAS}`; if (lugarE.textContent !== p) lugarE.textContent = p; if (voltaE.textContent !== v) voltaE.textContent = v; }
    for (const j of J) { const nome = f < 2600 && f > -700, chegada = j.fim != null && !acabou; const o = nome || chegada ? '1' : '0'; if (chegada && !j.rot) { j.rot = true; j.tag.className = 't-hud'; } if (chegada) { const x = ordem().indexOf(j) + 1 + 'º'; if (j.tag.textContent !== x) j.tag.textContent = x; } if (j.tag.style.opacity !== o) j.tag.style.opacity = o; if (o === '1' && cam) { const [x, y] = palco.naTela(j.lug.x, j.lug.y + 2.3, j.lug.z); j.tag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; } }
  }

  await palco.preparar(); let robM = 0.95, robC = null, festaT = 0;
  const jogo = {
    visao: null, pista: P, eu: () => eue || J[0], // `visao` = free camera, used to photograph the cover
    quadro(dt, f, t) {
      const f0 = ultF == null ? f : Math.max(ultF, f - 250), f1 = Math.max(f, f0); ultF = f1;
      if (f1 > 0 && !acabou) { if (joga && ligado) dirijo(Math.max(0, f0), f1); if (joga && eue && eue.fim == null) som('motor', { v: eue.v / 17, forca: eue.v > (eue.vAntes || 0) ? 1 : 0.3 }); if (eue) eue.vAntes = eue.v; for (const j of J) if (j !== eue) sigo(j, Math.max(0, f0), f1); if (f > 0) manda(); }
      else if (acabou) for (const j of J) if (j.fim == null) { j.v = Math.max(0, j.v - 14 * dt); j.S += j.v * dt; if (!j.ar) j.y = P.alt(j.S); else { j.ar = false; } }
      if (joga && !ligado && f > 0) { if (!pediu) pediu = t; else if (t - pediu > 5000) ligado = true; }
      posa(dt, f, t); filma(dt, f); avisa(dt, f); festim.passo(dt); painel(dt, f, t);
      enf.estrela.rotation.y = Math.sin(t / 900) * 0.5; enf.soltos.forEach((g, i) => { g.position.y = -1.2 + Math.sin(t / 1100 + i * 2) * 0.22; g.rotation.y = t / 4200 * (i ? -1 : 1); }); if (festaT && t < festaT && Math.random() < dt * 5) { const j = J.find(j => j.festa); if (j) festim.confete(j.lug.x, j.lug.y + 1.4, j.lug.z, 14, 6); }
      if (f > 0 && !acabou) { const fins = J.filter(j => j.fim != null); if (fins.length && (f > prazo() + 60 || (J.every(j => j.fim != null || !ctx.online(j.i)) && f > Math.max(...fins.map(j => j.fim)) + 2300))) ctx.acabar(); }
    },
    receber(de, d) { if (!d || typeof d !== 'object') return; const j = J.find(c => c.i === de); if (j && j !== eue) ouve(j, d); },
    pontos, texto(i) { const j = J.find(c => c.i === i); return !j ? '' : curto ? j.pos + 1 + 'º' : j.fim != null ? relogio(j.fim) : acabou ? Math.floor(100 * dist(j) / P.total) + '%' : j.pos + 1 + 'º'; },
    aoAcabar() { acabou = true; for (const j of J) if (j.fim == null) j.fixo ??= j.S; ordem().forEach((o, k) => { o.pos = k; }); if (!eue || !joga) return; const F = { ...estado(eue), F: Math.round(eue.fixo != null ? eue.fixo * 100 : P.total * 100) }; if (eue.fixo != null) eue.fixo = F.F / 100; for (const ms of [0, 90, 200, 300]) depois(() => { ctx.enviar(F); mostra(); }, ms); },
    festa(ids) { festaT = performance.now() + 3400; let n = 0; for (const j of J) if (ids.includes(j.i)) j.festa = true; else j.m.aperta(5); const pula = () => { for (const j of J) if (j.festa) { j.ve += 5; j.m.estica(6); som('jump_boing', { b: { id: j.i } }); } if (++n < 5) depois(pula, 640); }; pula(); },
    resumo: () => J.map(j => ({ ...estado(j) })),
    restaurar(l) { if (!Array.isArray(l)) return; l.forEach((d, k) => { const j = J[k]; if (j && d && typeof d === 'object') ouve(j, d, true); }); if (eue && !ligado) { ligado = true; ultF = null; } },
    robo(f, h = 1) { if (!eue) return; const s = P.mod(eue.S), c = P.curvas.find(o => P.rel(o.b, s) > 0 && P.rel(o.a, s) < 16); if (c !== robC) { robC = c; robM = 0.86 - 0.16 * (1 - h) + Math.random() * 0.13 + (Math.random() < 0.07 ? 0.2 : 0); } pilotoEm = f; piloto = f > 180 && eue.v < podeIr(eue, P, robM, 0.1); },
    fim() { morto = true; relogios.forEach(clearTimeout); for (const [k, f] of Object.entries(cedo)) window.removeEventListener(k, f); document.removeEventListener('visibilitychange', larga); for (const j of J) { j.tag.remove(); j.m.bracoE = j.m.bracoD = 0; } mapa.remove(); placa.remove(); aviso.remove(); nuvens.forEach(n => { n.visible = true; }); G.remove(enf.nuvens); luz.position.copy(luz0.p); luz.target.position.copy(luz0.t); luz.target.updateMatrixWorld(); [sc.left, sc.right, sc.top, sc.bottom] = luz0.s; sc.updateProjectionMatrix(); luz.shadow.radius = luz0.r; palco.fechar(); },
  };
  return jogo;
}
