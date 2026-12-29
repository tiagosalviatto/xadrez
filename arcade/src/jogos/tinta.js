// tinta.js: paint the floor. Each phone rules its own path: one point every 60 ms of room time, as small integers. Everybody
// paints the same strips from the same points; a cell belongs to the latest stamp, so the order of arrival never matters.
// Files: tinta-chao.js (grid + paint shader), tinta-rolo.js (roller, balloon, drops).
import { V, PAL, WHO, soft, puff, tube, mesh } from '../kit.js';
import { criarChao, ANG, COS, SEN, SUB } from './tinta-chao.js';
import { criarRolo, criarBalao, criarGotas, FRENTE, RAIO } from './tinta-rolo.js';
const PASSO = 60, UN = 64, VEL = 4.35, LARG = 0.5, GROSSO = 0.27, ESTOURO = 450, REDE = 16; // ms per point; steps per unit; speed; roller half length, reach; ms from touching a balloon to the burst; points per message
const CAMPO = { 2: [6, 13], 3: [7, 16], 4: [8, 18] }; // 36 to 39 units of floor per player
const SAIDA = { 2: [[-0.22, 0.24], [0.22, -0.24]], 3: [[-0.26, 0.2], [0.26, 0.2], [0, -0.28]], 4: [[-0.25, 0.25], [0.25, 0.25], [-0.25, -0.25], [0.25, -0.25]] };
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', lim = (v, a, b) => Math.max(a, Math.min(b, v)), volta = (a) => Math.atan2(Math.sin(a), Math.cos(a)), int = Number.isInteger;

export async function criar(ctx) {
  const { THREE, arena, eu, joga, jogadores, q, som, vibra } = ctx, R = ctx.semente(), palco = arena.palcoDeJogo(), G = palco.grupo, [W, H] = CAMPO[q] || CAMPO[4], N = Math.floor(ctx.duracao / PASSO), eus = jogadores.findIndex(c => c.i === eu), cores = jogadores.map(c => WHO[c.w].c), relogios = [], hud = ctx.hud || document.getElementById('hud');
  let morto = false, acabou = false, congelado = false, agora = ctx.fase(), refazendo = false; const depois = (f, ms) => relogios.push(setTimeout(() => { if (!morto) f(); }, ms));

  // ---- stage
  const luz = palco.luz, sc = luz.shadow.camera, sombra = [sc.left, sc.right, sc.top, sc.bottom], S = H / 2 + 0.6; Object.assign(sc, { left: -S, right: S, top: S, bottom: -S }); sc.updateProjectionMatrix(); const raioS = luz.shadow.radius; luz.shadow.radius = 2;
  const chao = criarChao(THREE, W, H, cores, new THREE.Vector2(-0.79, 0.61)), anel = soft(PAL.violet, { c2: 0xffffff, pat: 'aa(sin(vMapUv.x*3.14159265))', map: branco(THREE) });
  G.add(chao.malha, mesh(puff(W + 1.75, 1.7, H + 1.75, 0.8, 12), soft(PAL.sky), 0, -1.0, 0), mesh(puff(W * 0.82, 1.6, H * 0.85, 0.8, 10), soft(PAL.violet), 0, -2.5, 0), mesh(borda(THREE, W, H), anel));
  const gotas = criarGotas(THREE); G.add(gotas.malha);
  const X = W / 2 + 0.95, Z = H / 2 + 0.95, quina = []; for (const x of [-X, X]) for (const z of [-Z, Z]) quina.push(V(x, 0.45, z), V(x, z > 0 ? -1.2 : 0.45, z)); const camera = () => palco.camera({ pontos: quina, el: 59, faixa: [0.13, 0.93], margem: 0.985 }); camera();

  // ---- players. P = path in 1/64 units + heading in 1/64 turns
  const J = jogadores.map((c, k) => {
    const [a, b] = SAIDA[q][k], m = palco.mascote(c.w, 1), r = criarRolo(THREE, cores[k]); G.add(r.g); Object.assign(m, { x: a * W, z: b * H, y: 4 + k * 0.7, ry: 0, bracoE: 0, bracoD: 0 });
    return { k, i: c.i, cor: cores[k], m, r, x: m.x, z: m.z, ry: 0, vx: 0, vz: 0, px: new Int16Array(N + 1), pz: new Int16Array(N + 1), pa: new Uint8Array(N + 1), tem: new Uint8Array(N + 1), feito: new Uint8Array(N + 1), max: -1, cur: 0, atraso: 300, pior: 150, gira: 0, ox: 0, oz: 0, ovx: 0, ovz: 0, toca: 0, pede: 0, respingo: 0, tag: etiqueta(c) };
  });
  const eue = J[eus]; let ligado = agora < 1500; // a page that reloaded waits for its own path before moving
  function etiqueta(c) { const e = document.createElement('span'); e.className = 't-nome'; e.style.cssText = 'position:absolute;left:0;top:0;transition:opacity .4s'; e.textContent = c.i === eu ? 'Você' : c.n; hud.append(e); return e; }
  const ponto = (j, n, x, z, a) => { if (n < 0 || n > N || j.tem[n]) return; j.px[n] = x; j.pz[n] = z; j.pa[n] = a; j.tem[n] = 1; if (n > j.max) j.max = n; if (n < j.cur) { faixaDe(j, n); faixaDe(j, n + 1); } };
  // Paint the strip from point n-1 to point n (n = 0: just the starting spot).
  function faixaDe(j, n) {
    if (n > N || j.feito[n] || !j.tem[n] || (n && !j.tem[n - 1])) return; j.feito[n] = 1; const o = n ? n - 1 : 0, x0 = j.px[o], z0 = j.pz[o], a0 = j.pa[o], dx = j.px[n] - x0, dz = j.pz[n] - z0, da = ((j.pa[n] - a0 + 96) & 63) - 32, meia = refazendo ? null : THREE.DataUtils.toHalfFloat(Math.max(0, agora / 1000));
    for (let s = 1; s <= SUB; s++) { const a = (a0 * SUB + da * s + ANG) % ANG; chao.rolo(j.k, x0 * 4 + dx * s + Math.round(SEN[a] * FRENTE / 4), z0 * 4 + dz * s + Math.round(COS[a] * FRENTE / 4), a, LARG * 256, GROSSO * 256, n * SUB + s, meia); }
  }
  const b64 = (v) => ABC[v], pacote = (j, a, b) => { while (a < b && !j.tem[a]) a++; if (!j.tem[a]) return null; let s = ''; for (let n = a + 1; n <= b && j.tem[n]; n++) s += b64(j.px[n] - j.px[n - 1] + 32) + b64(j.pz[n] - j.pz[n - 1] + 32) + b64(j.pa[n]); return [j.k, a, j.px[a], j.pz[a], j.pa[a], s]; };
  function abre(v) { if (!Array.isArray(v)) return; const [k, n0, x0, z0, a0, s] = v, j = J[k]; if (!j || ![n0, x0, z0, a0].every(int) || typeof s !== 'string' || n0 < 0 || a0 < 0 || a0 > 63) return; let x = x0, z = z0, n = n0; ponto(j, n, x, z, a0); for (let i = 0; i + 2 < s.length && n < N; i += 3) { const dx = ABC.indexOf(s[i]), dz = ABC.indexOf(s[i + 1]), a = ABC.indexOf(s[i + 2]); if (dx < 0 || dz < 0 || a < 0) return; x += dx - 32; z += dz - 32; ponto(j, ++n, x, z, a); } }

  // ---- paint balloons. The first touch by the room clock owns it; it bursts 450 ms later, when every phone already knows who.
  const cada = { 2: 9500, 3: 8000, 4: 6800 }[q] || 8000, bal = []; for (let t = 5000; t < ctx.duracao - 5500; t += cada) { let x, z, n = 0; do { x = (R() - 0.5) * (W - 3.4); z = (R() - 0.5) * (H - 3.4); } while (n++ < 20 && bal.length && Math.hypot(x - bal.at(-1).x, z - bal.at(-1).z) < H * 0.35); const l = [[0, 0, 1.55]]; for (let i = 0; i < 11; i++) { const a = Math.floor((i + R() * 0.7) / 11 * ANG) % ANG, d = 1.35 + R() * 0.5; l.push([COS[a] / 1024 * d, SEN[a] / 1024 * d, 0.34 + R() * 0.36]); } for (let i = 0; i < 6; i++) { const a = Math.floor(R() * ANG), d = 2.35 + R() * 0.55; l.push([COS[a] / 1024 * d, SEN[a] / 1024 * d, 0.16 + R() * 0.14]); }
    const g = criarBalao(THREE, cores); G.add(g); bal.push({ x: Math.round(x * 256), z: Math.round(z * 256), wx: x, wz: z, t, g, l: l.map(o => o.map(v => Math.round(v * 256))), dono: -1, c: 1e9, pintou: 0, estourou: false, s: 1, vs: 0 }); }
  function marca(i, k, c) { const b = bal[i]; if (!b || !J[k] || !int(c) || c < b.t || c > ctx.duracao || c > b.c || (c === b.c && k >= b.dono)) return; const novo = b.dono < 0, troca = b.pintou > 0; b.dono = k; b.c = c; b.g.userData.uCor.value.set(J[k].cor); if (novo) { som('collect_chime', { de: J[k].i }); b.vs = -7; if (k === eus) vibra(15); } if (troca) refaz(); }
  function mancha(b, e) { const s = Math.floor((b.c + ESTOURO) / PASSO * SUB), meia = refazendo ? null : THREE.DataUtils.toHalfFloat(Math.max(0, agora / 1000)); for (const [x, z, r] of b.l) chao.disco(b.dono, b.x + x, b.z + z, r, s, meia, b.x, b.z, e * 840); b.pintou = e; }
  function refaz() { refazendo = true; chao.limpa(); for (const j of J) { j.feito.fill(0); for (let n = 0; n < j.cur; n++) faixaDe(j, n); } for (const b of bal) if (b.pintou) mancha(b, 1); refazendo = false; }
  const reivindica = () => bal.flatMap((b, i) => (b.dono >= 0 ? [[i, b.dono, b.c]] : []));

  // ---- my mascot
  const guia = { x: 0, z: 0, on: false }, dirige = (x, z) => { const l = Math.hypot(x, z); if (l > 1e-3) { guia.x = x / l; guia.z = z / l; guia.on = true; } };
  const pau = document.createElement('div'); pau.style.cssText = 'position:absolute;left:0;top:0;width:104px;height:104px;margin:-52px;border-radius:50%;background:#ffffff2e;box-shadow:inset 0 0 0 4px #ffffff80;opacity:0;transition:opacity .15s'; const bola = document.createElement('div'); bola.style.cssText = 'position:absolute;left:28px;top:28px;width:48px;height:48px;border-radius:50%;background:#fff;box-shadow:0 5px 0 #2b125530,inset 0 -5px 0 #e6dcff'; pau.append(bola); if (joga) hud.append(pau);
  ctx.toque({
    inicio(p) { p.d.ox = p.x; p.d.oy = p.y; p.d.vale = true; pau.style.opacity = 1; pau.style.transform = `translate(${p.x}px,${p.y}px)`; bola.style.transform = ''; },
    move(p) { let dx = p.x - p.d.ox, dy = p.y - p.d.oy, l = Math.hypot(dx, dy); if (l > 7) dirige(dx, dy); if (l > 56) { p.d.ox += dx * (1 - 56 / l); p.d.oy += dy * (1 - 56 / l); dx *= 56 / l; dy *= 56 / l; pau.style.transform = `translate(${p.d.ox}px,${p.d.oy}px)`; } bola.style.transform = `translate(${dx * 0.6}px,${dy * 0.6}px)`; },
    fim() { pau.style.opacity = 0; },
  });
  let antes = null; const lado = (a) => [Math.cos(a), Math.sin(a)];
  function ando(dt, f) {
    const j = eue; if (!j || !ligado) return; const v = VEL * (f > ctx.duracao - 10000 ? 1.14 : 1), on = guia.on && f > 0, k = 1 - Math.exp(-10 * dt); antes = { x: j.x, z: j.z, ry: j.ry, f: antes ? antes.ate : f };
    if (on) j.ry = volta(j.ry + volta(Math.atan2(guia.x, guia.z) - j.ry) * (1 - Math.exp(-11 * dt)));
    j.vx += ((on ? guia.x * v : 0) - j.vx) * k; j.vz += ((on ? guia.z * v : 0) - j.vz) * k; j.x += j.vx * dt; j.z += j.vz * dt;
    const [c, s] = lado(j.ry), ex = Math.abs(c) * LARG + GROSSO, ez = Math.abs(s) * LARG + GROSSO, x0 = j.x, z0 = j.z; // the whole roller stays inside, so does the body
    j.x = lim(j.x, Math.max(-W / 2 + 0.55, -W / 2 + ex - s * FRENTE), Math.min(W / 2 - 0.55, W / 2 - ex - s * FRENTE)); j.z = lim(j.z, Math.max(-H / 2 + 0.55, -H / 2 + ez - c * FRENTE), Math.min(H / 2 - 0.55, H / 2 - ez - c * FRENTE));
    if (dt > 0) { const kx = j.x !== x0, kz = j.z !== z0, b = (kx ? Math.abs(j.vx) : 0) + (kz ? Math.abs(j.vz) : 0); if (b > 2.6 && f - (j.muro || -1e9) > 700) { j.muro = f; j.m.empurra(kx ? -Math.sign(j.vx) : 0, kz ? -Math.sign(j.vz) : 0, 2.4); j.m.aperta(2.5); som('bumper_bounce', { b: { id: j.i }, v: 2.4 }); vibra(8); } if (kx) j.vx *= 0.2; if (kz) j.vz *= 0.2; }
    antes.ate = f;
    // points on the 60 ms grid, between the last frame and this one; rounding never accumulates
    for (let n = Math.max(0, j.max + 1); n * PASSO <= f && n <= N; n++) { const u = lim((n * PASSO - antes.f) / Math.max(1, f - antes.f), 0, 1), x = Math.round((antes.x + (j.x - antes.x) * u) * UN), z = Math.round((antes.z + (j.z - antes.z) * u) * UN), a = Math.round((antes.ry + volta(j.ry - antes.ry) * u) / 6.283185 * 64) & 63, o = j.max >= 0 && j.tem[n - 1]; ponto(j, n, o ? j.px[n - 1] + lim(x - j.px[n - 1], -31, 31) : x, o ? j.pz[n - 1] + lim(z - j.pz[n - 1], -31, 31) : z, a); }
    if (f > 0 && !acabou) bal.forEach((b, i) => { if (b.dono < 0 && f > b.t + 250 && (Math.hypot(j.x - b.wx, j.z - b.wz) < 0.95 || Math.hypot(j.x + s * FRENTE - b.wx, j.z + c * FRENTE - b.wz) < 0.85)) { marca(i, eus, Math.round(f)); manda(); } });
  }
  const manda = () => { if (!eue || eue.max < 0) return; const v = pacote(eue, Math.max(0, eue.max - REDE), eue.max); if (v) ctx.enviar({ v: [v], b: reivindica() }); };

  // ---- the others: played back a little late, always between two known points
  function sigo(j, dt, f) {
    j.atraso += (lim(j.pior + 150, 190, 650) - j.atraso) * Math.min(1, dt * 3); j.pior = Math.max(60, (j.pior || 150) - dt * 25); const t = lim((f - j.atraso) / PASSO, 0, N), n = Math.min(Math.floor(t), j.max); if (j.max < 0) return;
    let a = n; while (a >= 0 && !j.tem[a]) a--; if (a < 0) return; let b = n + 1; while (b < j.max && !j.tem[b]) b++; let x = j.px[a], z = j.pz[a], r = j.pa[a]; if (b <= j.max && j.tem[b]) { const u = lim((t - a) / (b - a), 0, 1); x += (j.px[b] - x) * u; z += (j.pz[b] - z) * u; r += (((j.pa[b] - r + 96) & 63) - 32) * u; } else if (a > 0 && j.tem[a - 1]) { const u = Math.min(3, t - a) * 0.7; x += (x - j.px[a - 1]) * u; z += (z - j.pz[a - 1]) * u; }
    x /= UN; z /= UN; const k = 1 - Math.exp(-22 * dt), ox = j.x, oz = j.z; if (Math.hypot(x - j.x, z - j.z) > 2) { j.x = x; j.z = z; } else { j.x += (x - j.x) * k; j.z += (z - j.z) * k; } j.ry = volta(j.ry + volta(r / 64 * 6.283185 - j.ry) * k);
    if (dt > 0.001) { const s = 1 - Math.exp(-14 * dt); j.vx += ((j.x - ox) / dt - j.vx) * s; j.vz += ((j.z - oz) / dt - j.vz) * s; }
  }
  function pinta(f, tudo) {
    for (const j of J) { const ate = tudo ? N : Math.floor((j === eue ? f : f - j.atraso) / PASSO); chao.roubo.fill(0); while (j.cur <= ate && j.cur <= N && (j.cur <= j.max || tudo)) { faixaDe(j, j.cur); j.cur++; } if (tudo) continue;
      const tot = chao.roubo[0] + chao.roubo[1] + chao.roubo[2] + chao.roubo[3]; if (!tot) continue; j.respingo += tot; const [c, s] = lado(j.ry), rx = j.m.x + s * (FRENTE + 0.2), rz = j.m.z + c * (FRENTE + 0.2);
      while (j.respingo > 9) { j.respingo -= 9; const v = chao.roubo.indexOf(Math.max(...chao.roubo)), u = Math.random() * 1.3 - 0.65; gotas.solta(rx + c * u, 0.12, rz - s * u, Math.random() < 0.7 ? J[v].cor : j.cor, 0.9, 0.085, j.vx * 0.45, j.vz * 0.45); }
      if (tot > 14 && f - (j.sp || -1e9) > 480) { j.sp = f; som('land_squish', { b: { id: j.i }, v: 3.4 }); if (j === eue) vibra(6); } }
  }
  function baloes(dt, f, t) {
    for (const b of bal) {
      const g = b.g; if (b.estourou || f < b.t || acabou && b.dono < 0) { g.visible = false; continue; } g.visible = true; const k = f - b.t, cai = Math.max(0, 1 - k / 520);
      b.vs += ((1 - b.s) * 210 - 9 * b.vs) * dt; b.s = lim(b.s + b.vs * dt, 0.5, 1.6); if (cai > 0) b.caiu = false; else if (!b.caiu) { b.caiu = true; b.vs = -8; som('land_squish', { v: 4 }); }
      const pego = b.dono >= 0 ? lim((f - b.c) / ESTOURO, 0, 1) : 0, inc = 1 + pego * pego * 0.42 + (pego ? Math.sin(t / 22) * 0.05 * pego : 0); g.userData.uDono.value = Math.min(1, pego * 3); g.position.set(b.wx, cai * cai * 9 + (cai ? 0 : 0.05 + Math.max(0, Math.sin(t / 330)) * 0.09), b.wz); g.rotation.set(-0.62 + Math.sin(t / 420) * 0.07, Math.sin(t / 700) * 0.5, 0.2 + Math.sin(t / 510) * 0.08); g.scale.set(inc / Math.sqrt(b.s), inc * b.s, inc / Math.sqrt(b.s));
      if (pego >= 1) { b.estourou = true; b.nasce = f; g.visible = false; const c = J[b.dono]; for (let i = 0; i < 46; i++) gotas.solta(b.wx, 0.5, b.wz, i % 6 ? c.cor : 0xffffff, 3.1, 0.13); som('paint_splat'); som('land_squish', { v: 9 }); if (c === eue) vibra([25, 25, 60]); for (const j of J) { const dx = j.m.x - b.wx, dz = j.m.z - b.wz, d = Math.hypot(dx, dz) || 1; if (d < 3) { j.m.empurra(dx / d, dz / d, 5); j.m.estica(5); } } }
    }
    for (const b of bal) if (b.estourou && b.pintou < 1) { const e = f - b.nasce > 170 ? 1 : 0.45 + 0.5 * (f - b.nasce) / 170; mancha(b, Math.max(e, b.pintou)); }
  }

  // ---- pose: soft push between mascots, bounce of the run, bar following the hands
  let festejam = null, festaEm = 0;
  function posa(dt, f, t) {
    for (let i = 0; i < q; i++) for (let k = i + 1; k < q; k++) { const a = J[i], b = J[k], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-3; if (d > 1.25 || f < 0) continue; const p = (1.25 - d) * 26 * dt; a.ovx -= dx / d * p; a.ovz -= dz / d * p; b.ovx += dx / d * p; b.ovz += dz / d * p; if (t - Math.max(a.toca, b.toca) > 650) { a.m.empurra(-dx / d, -dz / d, 3); b.m.empurra(dx / d, dz / d, 3); a.m.aperta(2.4); b.m.aperta(2.4); som('bean_bump', { b: { id: i === eus || k === eus ? eu : a.i }, v: 2.5 }); if (i === eus || k === eus) vibra(10); } a.toca = b.toca = t; }
    for (const j of J) {
      const m = j.m; j.ovx += (-60 * j.ox - 11 * j.ovx) * dt; j.ovz += (-60 * j.oz - 11 * j.ovz) * dt; j.ox += j.ovx * dt; j.oz += j.ovz * dt;
      if (m.y > 0 || m.vy) { m.vy -= 19 * dt; m.y += m.vy * dt; if (m.y <= 0) { if (m.vy < -2.5) { m.vs += m.vy * 1.1; som('land_squish', { b: { id: j.i }, v: -m.vy }); } m.y = 0; m.vy = 0; } }
      const vv = Math.hypot(j.vx, j.vz), sp = Math.min(1, vv / 4), ph = m.ph; m.vx = j.vx; m.vz = j.vz; m.x = j.x + j.ox; m.z = j.z + j.oz; m.ry = j.ry; m.ph += dt * (vv > 0.3 ? 5 + vv * 2.6 : 0); if (vv > 0.8 && m.y <= 0 && Math.floor(m.ph / Math.PI) !== Math.floor(ph / Math.PI)) som('footstep_bean', { b: { id: j.i }, v: vv * 0.6 });
      const solto = m.y > 0.02, balanco = Math.sin(m.ph * 2) * (0.08 + sp * 0.3), firme = solto ? 0 : balanco; m.bracoE = -firme; m.bracoD = firme;
      const sobe = solto ? Math.min(1.1, m.y) : Math.abs(Math.sin(m.ph)) * 0.09 * sp + 0.66 * (m.s - 1), g = j.r.g; g.position.set(m.x + Math.sin(m.ry) * FRENTE, 0, m.z + Math.cos(m.ry) * FRENTE); g.rotation.y = m.ry; j.r.cabo.rotation.x = Math.atan2(sobe, FRENTE); j.gira += (j.vx * Math.sin(j.ry) + j.vz * Math.cos(j.ry)) * dt / RAIO; j.r.rolo.rotation.x = j.gira; const e = 1 + Math.sin(m.ph * 2) * 0.03 * sp; j.r.rolo.scale.set(1, e, 1 / e); g.visible = !(f < 0 && m.y > 2.2);
      if (vv > 2 && !acabou && f > 0 && Math.random() < dt * 5) { const [c, s] = lado(m.ry), u = Math.random() * 1.2 - 0.6; gotas.solta(g.position.x + c * u, 0.25, g.position.z - s * u, j.cor, 0.5, 0.05, j.vx * 0.5, j.vz * 0.5); }
      const o = f < 2400 && f > -3000 ? 1 : 0; if (j.tag.style.opacity !== String(o)) j.tag.style.opacity = o; if (o || f < 3000) { const [x, y] = palco.naTela(m.x, m.y + 2.3, m.z); j.tag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; }
    }
    if (festejam) { const k = (t - festaEm) / 1000; for (const j of festejam) { if (j.m.y <= 0 && Math.random() < dt * 5) { j.m.vy = 5.6; j.m.y = 0.03; j.m.estica(6); som('jump_boing', { b: { id: j.i } }); } j.ry = volta(j.ry + volta(-j.ry) * Math.min(1, dt * 5)); if (k < 3.6 && Math.random() < dt * 26) gotas.solta(j.m.x + Math.random() - 0.5, 1 + Math.random(), j.m.z + Math.random() - 0.5, Math.random() < 0.75 ? j.cor : PAL.sun, 2.1, 0.1); } }
  }

  // ---- score
  const pontos = (i) => { const j = J.find(c => c.i === i); return j ? chao.conta[j.k] : 0; }; let placarEm = 0, buracoEm = 0, enviouEm = 0, aviso = false, sirene = -1; const corA = new THREE.Color(PAL.violet), corB = new THREE.Color(PAL.coral);
  function urgencia(f) { const r = ctx.duracao - f, u = r < 10000 && r > 0 && !acabou; if (u && !aviso) { aviso = true; if (r > 9000) { ctx.faixa('10!', '', true, 800); vibra([40, 50, 40]); } } const s = Math.ceil(r / 1000); if (u && s !== sirene) { sirene = s; if (s <= 5) { som('ui_pop'); vibra(12); } for (const j of J) j.m.aperta(1.2); } const p = u ? Math.pow(0.5 + 0.5 * Math.cos((r % 1000) / 1000 * 6.283), 1.5) : 0; anel.color.lerpColors(corA, corB, p); anel.emissive.setRGB(0.25 * p, 0.03 * p, 0); }

  // ---- closing: one judge (the host) freezes the match and sends every path, so the count is the same cell by cell
  const juiz = () => { const h = jogadores.find(c => c.i === ctx.idAnfitriao); return h ? h.i : (jogadores.find(c => ctx.online(c.i)) || {}).i; }, tudoMeu = () => ({ v: J.map(j => pacote(j, 0, N)).filter(Boolean), b: reivindica() });
  function fecha(d) { if (congelado || !Array.isArray(d.v) || !Array.isArray(d.b)) return; congelado = true; for (const j of J) { j.tem.fill(0); j.max = -1; j.cur = 0; } d.v.forEach(abre); for (const b of bal) { b.dono = -1; b.c = 1e9; b.pintou = 0; } for (const x of d.b) if (Array.isArray(x)) marca(...x); for (const j of J) j.cur = N + 1; for (const b of bal) if (b.dono >= 0) { b.pintou = 1; b.estourou = true; } refaz(); ctx.placar(); }
  function pedeBuracos(f) { for (const j of J) { if (j === eue && ligado) continue; let n = 0; const ate = j.max; while (n <= ate && j.tem[n]) n++; if (n < ate && (j.pn !== n || j.pede < 8)) { j.pede = j.pn === n ? j.pede + 1 : 1; j.pn = n; ctx.enviar({ q: [j.k, n] }); } } if (!ligado && eue) { if (f > 1500 && !eue.pediu) eue.pediu = f; else if (f - eue.pediu > 4000) comecaAqui(); else ctx.enviar({ q: [eus, 0] }); } }
  function comecaAqui() { if (!eue || ligado) return; ligado = true; const j = eue; if (j.max >= 0) { j.x = j.px[j.max] / UN; j.z = j.pz[j.max] / UN; j.ry = j.pa[j.max] / 64 * 6.283185; } else j.max = Math.max(-1, Math.floor(agora / PASSO) - 1); antes = null; }
  await palco.preparar();

  return {
    quadro(dt, f, t) {
      agora = f; if (f > 0 && !congelado) { if (!acabou) ando(dt, Math.min(f, ctx.duracao)); else if (eue) { eue.vx *= 0.85; eue.vz *= 0.85; } for (const j of J) if (j !== eue) sigo(j, dt, Math.min(f, ctx.duracao + 400)); pinta(Math.min(f, ctx.duracao)); }
      else if (congelado) for (const j of J) { j.vx *= 0.85; j.vz *= 0.85; } if (!congelado || bal.some(b => !b.estourou)) baloes(dt, f, t); posa(dt, f, t); gotas.passo(dt); urgencia(f); chao.envia(Math.max(0, f) / 1000);
      if (f > 0 && !acabou) { if (joga && ligado && t - enviouEm >= 1000 / ctx.hz) { enviouEm = t; manda(); } if (t - placarEm > 900) { placarEm = t; ctx.placar(); } if (joga && t - buracoEm > 700) { buracoEm = t; pedeBuracos(f); } }
    },
    receber(de, d) {
      if (!d || typeof d !== 'object') return; if (d.F) { if (de === juiz()) fecha(d.F); return; } if (congelado) return;
      if (Array.isArray(d.v)) for (const v of d.v.slice(0, 4)) { abre(v); const j = Array.isArray(v) && J[v[0]]; if (j && j.i === de && j.max >= 0) j.pior = Math.max(j.pior || 0, Math.min(500, ctx.fase() - j.max * PASSO)); if (j && j === eue && !ligado) comecaAqui(); }
      if (Array.isArray(d.b)) for (const x of d.b.slice(0, 20)) if (Array.isArray(x)) marca(...x);
      if (Array.isArray(d.q) && joga) { const [k, n] = d.q, j = J[k]; if (!j || !int(n) || n < 0) return; const quem = j.i !== de ? j.i : (jogadores.find(c => c.i !== de && ctx.online(c.i)) || {}).i; if (quem !== eu) return; const v = pacote(j, n > 0 ? n - 1 : 0, N); if (v) ctx.enviar({ v: [v], b: reivindica() }); }
    },
    pontos, texto: (i) => Math.round(100 * pontos(i) / chao.total) + '%',
    aoAcabar() {
      acabou = true; pau.style.opacity = 0; const v = () => eue && !congelado && ctx.enviar({ v: [pacote(eue, Math.max(0, eue.max - 45), N)].filter(Boolean), b: reivindica() }); v(); depois(v, 90); depois(v, 180);
      depois(() => { if (congelado || juiz() !== eu) return; const F = tudoMeu(); fecha(F); ctx.enviar({ F }); depois(() => ctx.enviar({ F }), 90); depois(() => ctx.enviar({ F }), 200); }, 320); depois(() => { if (!congelado) { pinta(ctx.duracao, true); ctx.placar(); } }, 860);
    },
    festa(ids) { festejam = J.filter(j => ids.includes(j.i)); festaEm = performance.now(); for (const j of J) { j.vx = j.vz = 0; if (!festejam.includes(j)) j.m.aperta(5); } },
    resumo: tudoMeu, restaurar(d) { if (!d || !Array.isArray(d.v)) return; d.v.forEach(abre); for (const x of d.b || []) if (Array.isArray(x)) marca(...x); comecaAqui(); },
    robo(f, h = 1) {
      const j = eue; if (!j || !ligado) return; const u = this.alvo; if (!u || f > u.ate || Math.hypot(u.x - j.x, u.z - j.z) < 1) { let m = -1e9; for (let i = 0; i < 1 + 25 * h * h; i++) { const x = (Math.random() - 0.5) * (W - 1.6), z = (Math.random() - 0.5) * (H - 1.6), d = Math.hypot(x - j.x, z - j.z); if (d < 1.6) continue; let n = 0; for (let k = 1; k <= 10; k++) { const a = Math.floor((j.x + (x - j.x) * k / 10 + W / 2) * 8), b = Math.floor((j.z + (z - j.z) * k / 10 + H / 2) * 8), o = chao.dono[b * chao.nx + a]; n += o === 0 ? 1 : o === eus + 1 ? 0 : 1.15; } const v = n * Math.min(1, d / 5) - Math.abs(volta(Math.atan2(x - j.x, z - j.z) - j.ry)) * 0.7; if (v > m) { m = v; this.alvo = { x, z, ate: f + 1500 }; } }
        const b = bal.find(b => b.dono < 0 && f > b.t + 300 && Math.hypot(b.wx - j.x, b.wz - j.z) < H * 0.6); if (b && Math.random() < 0.3 + 0.7 * h) this.alvo = { x: b.wx, z: b.wz, ate: f + 700 }; }
      const a = this.alvo; if (a) dirige(a.x - j.x, a.z - j.z);
    },
    fim() { morto = true; relogios.forEach(clearTimeout); J.forEach(j => { j.tag.remove(); j.m.bracoE = j.m.bracoD = 0; }); pau.remove(); [sc.left, sc.right, sc.top, sc.bottom] = sombra; luz.shadow.radius = raioS; sc.updateProjectionMatrix(); chao.solta(); palco.fechar(); },
  };
}

function branco(THREE) { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; }
// Inflatable ring: fat tube, candy stripes (uv.x counts stripes), a pinch at each seam.
function borda(THREE, w, h) {
  const r = 0.44, y = 0.12, k = 1.05, s = new THREE.CurvePath(), x = w / 2 + 0.41, z = h / 2 + 0.41, L = (a, b) => s.add(new THREE.LineCurve3(a, b)), Q = (a, b, c) => s.add(new THREE.QuadraticBezierCurve3(a, b, c));
  L(V(-x + k, y, -z), V(x - k, y, -z)); Q(V(x - k, y, -z), V(x, y, -z), V(x, y, -z + k)); L(V(x, y, -z + k), V(x, y, z - k)); Q(V(x, y, z - k), V(x, y, z), V(x - k, y, z)); L(V(x - k, y, z), V(-x + k, y, z)); Q(V(-x + k, y, z), V(-x, y, z), V(-x, y, z - k)); L(V(-x, y, z - k), V(-x, y, -z + k)); Q(V(-x, y, -z + k), V(-x, y, -z), V(-x + k, y, -z));
  const c = s.getLength(), n = Math.round(c / 1.45 / 2) * 2, g = tube(s, (t) => r * (0.9 + 0.1 * Math.pow(Math.abs(Math.sin(t * n * Math.PI)), 0.45)), n * 16, 24), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) / c * n); return g;
}
