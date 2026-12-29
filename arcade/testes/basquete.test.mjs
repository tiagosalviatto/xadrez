// node arcade/testes/basquete.test.mjs : rule of the basketball game: gesture, flight, score, whole simulated matches, proofs of the plan's "Risco".
import * as B from '../src/jogos/basquete-regra.js';
let falhas = 0; const ok = (c, t) => { console.log((c ? '  ok  ' : ' FALHA ') + t); if (!c) falhas++; }, D = 45000;
export const sorte = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (R) => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.2832 * R()), pc = (v) => (v * 100).toFixed(0) + '%';
// The screen of a 393 x 852 phone: ball at y 600, hoop at y 262, 54 px per unit at the depth of the hoop (measured by basquete-tela.mjs).
const TELA = { bx: 196.5, by: 600, hy: 291, ppu: 60.8, cx: 196.5 };

/** A finger: line of `len` px in `ms`, with a curve, a brake at the end and the shake of a touch screen. */
function dedo(R, dir, v, { curva = 0, len = 150, hz = 60, freia = 0.25, x0 = 200, y0 = 650 } = {}) {
  const P = [], ms = len / v, n = Math.max(3, Math.round(ms / (1000 / hz))); for (let i = 0; i <= n; i++) { const u = i / n, s = u < 1 ? u * (1 + freia * (1 - u)) : 1, a = dir + curva * (s - 0.6); P.push([i * ms / n, x0 + Math.sin(a) * len * s + (R() - 0.5), y0 - Math.cos(a) * len * s + (R() - 0.5)]); } return P;
}
// People. ang = error of direction (degrees), vel = error of speed (log), ritmo = ms between throws, lag = how old the hoop they aim at is, lead = how much of its walk they learn to compensate, pace = their natural speed against ours.
export const GENTE = {
  'criança': { ang: 12, vel: 0.42, ritmo: 1500, lag: 260, lead: 0, curva: 0.35, vies: 6 }, 'iniciante': { ang: 8.5, vel: 0.32, ritmo: 1150, lag: 220, lead: 0.05, curva: 0.25, vies: 4 },
  'comum': { ang: 6, vel: 0.24, ritmo: 950, lag: 180, lead: 0.15, curva: 0.18, vies: 2.5 }, 'bom': { ang: 4.2, vel: 0.17, ritmo: 820, lag: 150, lead: 0.3, curva: 0.12, vies: 1.5 },
  'craque': { ang: 2.8, vel: 0.12, ritmo: 700, lag: 130, lead: 0.45, curva: 0.1, vies: 0.8 }, 'afobado': { ang: 13, vel: 0.45, ritmo: 300, lag: 260, lead: 0, curva: 0.3, vies: 5 },
};
export function partida(R, g, jeito) {
  // jeito: { x0: where the finger lands beside the ball, lado: true = flicks beside the line of the ball instead of at the hoop, cego: never looks at the hoop }
  const J = B.criarJogador(D), pulso = B.criarPulso(), habito = B.criarHabito(), pace = Math.exp(gauss(R) * 0.3), vies = gauss(R) * g.vies; let t = 700 + R() * 500; const { x0 = 0, lado, cego } = jeito || {};
  while (t < D) {
    const c0 = B.cesta(t - g.lag, D), c1 = B.cesta(t, D), x = cego ? 0 : c0[0] + (c1[0] - c0[0]) / g.lag * 1000 * g.lead, alvo = { ...TELA, hx: TELA.cx + c1[0] * TELA.ppu, hy: TELA.hy - (c1[1] - B.ARO_Y) * TELA.ppu }, sx = TELA.bx + x0 + gauss(R) * 6, sy = 690 + gauss(R) * 15;
    const dir = Math.atan2(TELA.cx + x * TELA.ppu - (lado ? TELA.bx : sx), (lado ? TELA.by : sy) - alvo.hy) + (vies + gauss(R) * g.ang) * Math.PI / 180, v = B.RITMO * pace * Math.exp(gauss(R) * g.vel);
    const q = B.gesto(dedo(R, dir, v, { curva: g.curva * gauss(R), len: 90 + R() * 140, freia: R() * 0.5, x0: sx, y0: sy })); if (q) { J.poe([Math.round(t), B.mira(habito({ dir: q.dir, sx, sy }, alvo)), B.forca(q.v, pulso.v)]); pulso.ouve(q.v); }
    t += Math.max(B.RECARGA, g.ritmo * (0.75 + R() * 0.5));
  }
  return J;
}
function tabela(nome, n = 250) {
  const R = sorte(7 + nome.length), g = GENTE[nome], m = B.marcos(D), F = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], pts = [], js = []; let quente = 0, tiros = 0, melhor = 0; const mot = { curto: 0, longo: 0, lado: 0 };
  for (let k = 0; k < n; k++) { const J = partida(R, g); js.push(J); pts.push(J.pontos()); let a = 0; for (const e of J.feitos) { const t = e.t, f = F[t < m.anda ? 0 : t < m.sobe ? 1 : 2]; f[0]++; if (e.v.caiu) { f[1]++; a++; if (e.v.limpo) f[2]++; } else { const [, x, s] = J.lista[e.i]; if (Math.abs(s) / 1000 > 1.2) mot[s < 0 ? 'curto' : 'longo']++; else mot.lado++; } tiros++; if (e.quente) quente++; } melhor = Math.max(melhor, a / J.feitos.length); }
  pts.sort((a, b) => a - b); const p = F.map(f => f[1] / f[0]); console.log('       ' + nome.padEnd(10), 'acerto parado / anda / sobe', p.map(pc).join(' / ').padEnd(16), '| limpas', pc(F.reduce((s, f) => s + f[2], 0) / F.reduce((s, f) => s + f[1], 0)), '| quente', pc(quente / tiros), '| pontos', pts[n >> 1], `(${pts[n / 10 | 0]} a ${pts[n * 9 / 10 | 0]})`, '| arremessos', Math.round(tiros / n)); return { p, med: pts[n >> 1], js, melhor };
}
if (process.argv[1]?.endsWith('basquete.test.mjs')) {
  const r = Object.fromEntries(Object.keys(GENTE).map(n => [n, tabela(n)]));
  ok(['iniciante', 'comum'].every(n => r[n].p[0] >= 0.45 && r[n].p[0] <= 0.65), 'gente comum acerta de 45 a 65% com a cesta parada');
  ok(['comum', 'bom', 'craque'].every(n => r[n].p[0] - r[n].p[1] >= 0.1) && r.iniciante.p[0] - r.iniciante.p[2] >= 0.03, 'a cesta andando tira ao menos 10 pontos de acerto (iniciante, menos)');
  ok(r.craque.p[0] <= 0.85, 'o melhor não passa de 85%'); ok(r.afobado.med < r.comum.med && r.afobado.med < r.iniciante.med, 'sair jogando sem mirar perde');
  ok(r['criança'].med < r.iniciante.med && r.iniciante.med < r.comum.med && r.comum.med < r.bom.med && r.bom.med < r.craque.med, 'quem erra menos faz mais pontos');
  // Who beats whom, with the comeback of the last seconds
  const vence = (A, C, n = 100) => { let v = 0; for (const a of A.slice(0, n)) for (const c of C.slice(0, n)) { const [x, y] = B.virada([a, c]); v += x > y ? 1 : x === y ? 0.5 : 0; } return v / Math.min(n, A.length) / Math.min(n, C.length); }, par = [['iniciante', 'criança'], ['comum', 'iniciante'], ['bom', 'comum'], ['craque', 'bom'], ['iniciante', 'afobado']].map(([a, b]) => [a, b, vence(r[a].js, r[b].js)]); console.log('       ' + par.map(([a, b, v]) => `${a} vence ${b} ${pc(v)}`).join(' | ')); ok(par.slice(1, 4).every(p => p[2] >= 0.6 && p[2] <= 0.9), 'um degrau acima vence quase sempre, não sempre');
  { const R = sorte(8), para = (de) => { let v = 0; for (let i = 0; i < 300; i++) { const a = partida(R, GENTE.comum), c = B.criarJogador(D); for (const x of partida(R, GENTE.comum).lista) if (x[0] < de || x[0] > 35000) c.poe(x); const [x, y] = B.virada([a, c]); v += y > x ? 1 : x === y ? 0.5 : 0; } return v / 300; }, p = [25000, 30000].map(para); ok(p.every(v => v < 0.5), `esperar atrás para ganhar mais no fim não compensa (vence ${p.map(pc).join(' e ')})`); }
  { const R = sorte(12), g = GENTE.comum, taxa = (jeito) => { let c = 0, t = 0; for (let i = 0; i < 90; i++) for (const e of partida(R, g, jeito).feitos) if (e.t < 15000) { t++; if (e.v.caiu) c++; } return c / t; }, X = [-120, -80, -55, -30, 0, 30, 55, 80, 120], A = X.map(x0 => taxa({ x0 })), C = X.map(x0 => taxa({ x0, lado: true })), abre = (L) => Math.max(...L) - Math.min(...L); console.log('       início do dedo (px)', X.join(' / ')); console.log('       mira na cesta      ', A.map(pc).join(' / ')); console.log('       paralelo à bola    ', C.map(pc).join(' / ')); ok(abre(A) < 0.09 && abre(C) < 0.12, 'começar ao lado da bola não muda o acerto'); }
  { const R = sorte(13), v = Object.keys(GENTE).slice(1, 5).map(n => { const m = (j) => Array.from({ length: 150 }, () => partida(R, GENTE[n], j).pontos()).sort((a, b) => a - b)[75]; return [n, m({}), m({ cego: true })]; }); console.log('       mirando / sempre reto:', v.map(x => x.join(' ')).join(' | ')); }
  // Computer against computer
  const R = sorte(3), robo = (h) => { const J = B.criarJogador(D), mem = {}; for (let t = 0; t < D; t += 125) { const a = B.pensa(t, D, h, mem, R); if (a) J.poe([t, B.mira(a.x), B.forca(a.v, B.RITMO)]); } return J; }, duelo = (a, b) => vence(Array.from({ length: 100 }, () => robo(a)), Array.from({ length: 100 }, () => robo(b)));
  for (const h of [0, 0.45, 1]) { const L = Array.from({ length: 200 }, () => robo(h)), T = L.flatMap(J => J.feitos); console.log('       robô', h, 'acerto', pc(T.filter(e => e.v.caiu).length / T.length), 'pontos', L.map(J => J.pontos()).sort((a, b) => a - b)[100], 'arremessos', T.length / 200 | 0); }
  const a = duelo(1, 0.45), b = duelo(0.45, 0); console.log('       1 x 0,45:', pc(a), '| 0,45 x 0:', pc(b)); ok(a > 0.6 && a < 0.85 && b > 0.6 && b < 0.85, 'escada do computador perto de 70%');
  // Gestures
  const G = (dir, v, o) => B.gesto(dedo(sorte(5), dir, v, { curva: 0, ...o })), perto = (q, d, tol = 0.09) => q && Math.abs(q.dir - d) < tol;
  ok(perto(G(0, 1.5), 0) && perto(G(0.4, 1.5), 0.4) && perto(G(-0.4, 0.4), -0.4) && perto(G(0.2, 3, { len: 50 }), 0.2), 'gesto reto, diagonal, lento e curtinho saem na direção certa'); ok(perto(G(0, 1.5, { curva: 0.5 }), 0, 0.2), 'gesto curvo sai quase reto'); ok(!B.gesto([[0, 200, 600], [80, 201, 598]]) && !B.gesto([[0, 200, 600], [50, 200, 680], [90, 200, 760]]) && B.gesto([[0, 200, 600], [100, 200, 500], [200, 200, 480], [320, 200, 478]]), 'toque e gesto para baixo não arremessam; parar antes de soltar ainda arremessa');
  { const P = [[0, 200, 650], [40, 200, 590], [80, 200, 530], [120, 200, 470], [133, 200, 450]], solta = (ms) => B.forca(B.gesto([...P, [133 + ms, 200.4, 450.3]]).v, B.RITMO); ok([0, 100, 250, 600, 2000].every(ms => Math.abs(solta(ms)) < 50), 'segurar antes de soltar não enfraquece'); ok(B.forca(B.gesto(dedo(sorte(2), 0, 0.28)).v, B.RITMO) >= -850 && B.voa([1000, 0, -850], D).ev[0][1] === B.TIPOS.aro, 'o arrasto mais lento ainda chega ao aro'); }
  // Facts
  const J1 = partida(sorte(9), GENTE.bom), n = J1.lista.length, J2 = B.criarJogador(D), ordem = [...Array(n).keys()].sort((a, b) => (a * 7919) % n - (b * 7919) % n); for (const i of ordem) J2.poe(J1.lista[i]); ok(J1.pontos() === J2.pontos() && J1.pontos(20000) === J2.pontos(20000), `mesma conta com a lista fora de ordem (${J1.pontos()} pontos em ${n} arremessos)`);
  { const J = B.criarJogador(D); for (const a of J1.lista.slice(20)) J.poe(a); for (const a of J1.lista) J.poe(a); ok(J.pontos() === J1.pontos() && J.lista.length === n, 'arremessos novos antes da lista antiga: juntam-se todos'); }
  const J3 = B.criarJogador(D), lixo = [null, [1, 2], [NaN, 0, 0], [-5, 0, 0], [100, 1e9, 0], [1.5, 0, 0], ['1', 0, 0], [D + 1, 0, 0]]; ok(lixo.every(a => !J3.poe(a)) && J3.poe([1000, 0, 0]) && !J3.poe([1000, 5, 0]) && !J3.poe([1100, 0, 0]) && J3.poe([1250, 0, 0]) && !J3.poe([1130, 0, 0]), 'lixo, repetição e arremesso rápido demais são recusados');
  const reta = B.voa([1000, 0, 0], D); ok(reta.limpo && Math.abs(reta.caiu - B.VOO * 1000) < 40, `arremesso perfeito: chuá em ${reta.caiu} ms`); let duro = 0, lento = 0, max = 0; const R4 = sorte(4); for (let k = 0; k < 4000; k++) { const v = B.voa([Math.floor(R4() * D), Math.round((R4() - 0.5) * 6000), Math.round((R4() - 0.5) * 5000)], D); max = Math.max(max, v.fim); if (v.fim > 2000) lento++; if (v.fim > 3000 || v.p.some(x => !Number.isFinite(x))) duro++; } ok(!duro, `nenhuma bola fica presa (decisão mais lenta ${max} ms; ${lento} de 4000 passam de 2 s)`);
  { const t = performance.now(); for (let k = 0; k < 1000; k++) B.voa([k * 40, (k % 9 - 4) * 200, (k % 7 - 3) * 200], D); console.log('       um voo custa', ((performance.now() - t) / 1000).toFixed(3), 'ms'); }
  console.log(falhas ? falhas + ' FALHAS' : 'TUDO OK'); process.exit(falhas ? 1 : 0);
}
