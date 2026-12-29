// trombada.js: stars on a bouncy stage. Whoever touched a star first by the ROOM clock owns it, so nobody has to be the referee.
import { soft, PAL, mesh } from '../kit.js';
export async function criar(ctx) {
  const { THREE, arena, eu, joga, jogadores, q, som, vibra, fase } = ctx, R = ctx.semente(), peguei = new Map(), minhas = [], T = [];
  arena.turma(q); const passo = { 2: 1900, 3: 1550 }[q] || 1300, largada = { 2: 0, 3: 1.571 }[q] ?? 0.785;
  for (let t = 800; t < ctx.duracao - 2500; t += passo) { const a = R() * 6.283, d = Math.sqrt(R()) * (arena.raio - 0.7); T.push([Math.cos(a) * d, Math.sin(a) * d, t]); }
  arena.ids().forEach(i => jogadores.some(c => c.i === i) || arena.tirar(i));
  jogadores.forEach((c, k) => { const b = arena.por(c.i, c.w, k), a = k / q * 6.283 + largada, d = arena.raio * 0.58; b.x = Math.cos(a) * d; b.z = Math.sin(a) * d; b.y = 2.5; b.vx = b.vz = 0; b.pj = null; });
  const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + 1.571, r = i & 1 ? 0.17 : 0.36; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 6 }), mat = soft(PAL.sun, { fin: 'goma' }); geo.translate(0, 0, -0.05); const E = T.map(([x, z]) => { const m = mesh(geo, mat, x, 0.7, z); m.visible = false; arena.cena.add(m); return m; });
  arena.modo('jogo', [0.1, 0.96]);
  const pontos = (id) => { let n = 0; for (const o of peguei.values()) if (o.de === id) n++; return n; }, meu = () => arena.bolas.get(eu);
  const marca = (i, de, c) => { const o = peguei.get(i); if (!T[i]) return; if (!o || c < o.c || (c === o.c && de < o.de)) { peguei.set(i, { de, c }); if (!o) { som('collect_chime', { de }); if (de === eu) vibra(12); } ctx.placar(); } };
  ctx.toque({
    inicio(p) { p.d.ox = p.x; p.d.oy = p.y; p.d.l = 0; }, move(p) { const b = meu(), dx = p.x - p.d.ox, dy = p.y - p.d.oy, l = Math.hypot(dx, dy); p.d.l = Math.max(p.d.l, l); if (!b) return; const k = l < 8 ? 0 : Math.min(1, l / 55) / l; b.dx = dx * k; b.dz = dy * k; if (l > 80) { p.d.ox += dx * (1 - 80 / l); p.d.oy += dy * (1 - 80 / l); } },
    fim(p) { const b = meu(); if (p.ms < 260 && p.d.l < 14 && !p.cancelado) arena.pular(eu); if (b) b.dx = b.dz = 0; },
  });
  let fim = false;
  return {
    quadro(dt, f, t) {
      const b = meu(); E.forEach((m, i) => { const on = f > T[i][2] && !peguei.has(i) && !fim; m.visible = on; if (!on) return; const k = Math.min(1, (f - T[i][2]) / 300); m.scale.setScalar(k * (1 + 0.3 * Math.sin(k * 3.14))); m.position.y = 0.75 + Math.sin(t / 300 + i) * 0.12; m.rotation.y = t / 500 + i; if (joga && b && Math.hypot(b.x - T[i][0], b.z - T[i][1]) < 0.85 && b.y < 1.2) { const c = Math.round(f); minhas.push([i, c]); marca(i, eu, c); ctx.enviar({ g: minhas.slice(-4) }); } });
      if (joga && b && !fim && f > -1000) ctx.enviarFluxo({ m: [b.x, b.z, b.vx, b.vz].map(x => Math.round(x * 100) / 100).concat(b.pulos), g: minhas.slice(-4) });
    },
    receber(de, d, a) { if (Array.isArray(d.m) && d.m.length === 5 && d.m.every((v, i) => Number.isFinite(v) && Math.abs(v) < (i < 4 ? 60 : 1e5))) arena.remoto(de, d.m, a / 1000); if (Array.isArray(d.g)) for (const [i, c] of d.g.slice(0, 60)) if (Number.isFinite(c)) marca(i, de, c); },
    pontos, aoAcabar() { fim = true; if (joga) ctx.enviar({ g: minhas }); }, festa(ids) { ids.forEach(i => { let n = 0; const t = setInterval(() => { arena.pular(i); if (++n > 4) clearInterval(t); }, 750); }); },
    resumo: () => [...peguei].map(([i, o]) => [i, o.de, o.c]), restaurar(l) { for (const [i, de, c] of l) marca(i, de, c); },
    robo(f, h = 1) { const b = meu(), g = 0.55 + 0.45 * h; if (!b) return; const s = E.filter(m => m.visible).sort((p, r) => Math.hypot(p.position.x - b.x, p.position.z - b.z) - Math.hypot(r.position.x - b.x, r.position.z - b.z))[0]; if (s) { const x = s.position.x - b.x, z = s.position.z - b.z, l = Math.hypot(x, z) || 1; b.dx = x / l * g; b.dz = z / l * g; } else { b.dx *= 0.8; b.dz *= 0.8; } if (Math.random() < 0.1) arena.pular(eu); },
    fim() { E.forEach(m => arena.cena.remove(m)); geo.dispose(); mat.dispose(); const b = meu(); if (b) b.dx = b.dz = 0; },
  };
}
