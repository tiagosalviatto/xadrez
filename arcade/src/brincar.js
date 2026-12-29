// brincar.js: playing with the mascots while nobody is in a match. Tap mine: jump (again in the air: flip). Drag it: pick it up, let go: throw.
// Tap or drag the floor: it runs there. Tap a friend: poke. Each action is one tiny message; every phone runs the same physics (arena.js acao()).
const TAXA = 125; // ms between messages while a finger drags
export function criarBrincar({ cv, arena, ativo, eu, enviar, vibra }) {
  let d = null, usado = false, enviou = 0; const faz = (id, a, manda = true) => { const A = arena(); if (!A || !A.acao(id, a)) return; if (manda && eu()) enviar({ i: id, a }); };
  const fluxo = (id, a) => { const n = performance.now(), m = n - enviou > TAXA; if (m) enviou = n; faz(id, a, m); }, r2 = (v) => Math.round(v * 100) / 100;
  cv.addEventListener('pointerdown', (e) => { const A = arena(); if (d || !A || !ativo()) return; const id = A.quem(e.clientX, e.clientY); try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic */ } d = { p: e.pointerId, id, x: e.clientX, y: e.clientY, t: performance.now(), l: [], preso: false, meu: !!id && (!eu() || id === eu()) }; });
  cv.addEventListener('pointermove', (e) => {
    const A = arena(); if (!d || e.pointerId !== d.p || !A) return; if (!ativo()) return larga(); if (!d.anda && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) return; d.anda = true;
    if (d.meu) { const w = A.noAr(d.id, e.clientX, e.clientY); if (!w) return larga(); const n = performance.now(); if (!d.preso) { d.preso = usado = true; enviou = 0; vibra(15); } d.l.push([n, ...w]); while (d.l.length > 2 && n - d.l[0][0] > 90) d.l.shift(); fluxo(d.id, ['s', r2(w[0]), r2(w[1])]); }
    else if (!d.id && eu()) { const c = A.noChao(e.clientX, e.clientY); if (c) { usado = true; fluxo(eu(), ['v', r2(c[0]), r2(c[1])]); } }
  });
  function larga() { const q = d; d = null; if (!q || !q.preso) return; const a = q.l[0], b = q.l.at(-1), s = Math.max(0.03, (b[0] - a[0]) / 1000), velho = performance.now() - b[0] > 120; faz(q.id, ['l', b[1], b[2], velho ? 0 : (b[1] - a[1]) / s, velho ? 0 : (b[2] - a[2]) / s].map(v => (typeof v === 'number' ? r2(v) : v))); vibra(10); }
  cv.addEventListener('pointercancel', (e) => { if (d && e.pointerId === d.p) larga(); });
  cv.addEventListener('pointerup', (e) => {
    if (!d || e.pointerId !== d.p) return; const A = arena(); if (d.anda || !A || !ativo()) return larga(); const q = d; d = null;
    if (q.meu) { usado = true; faz(q.id, [A.bolas.get(q.id)?.y > 0.03 ? 'g' : 'p']); vibra(10); } else if (q.id) { faz(q.id, ['c', e.clientX < innerWidth / 2 ? 1 : -1]); vibra(12); } else if (eu()) { const c = A.noChao(e.clientX, e.clientY); if (c) faz(eu(), ['v', r2(c[0]), r2(c[1])]); }
  });
  setInterval(() => { const A = arena(); if (!usado && A && ativo() && !document.hidden) { const id = eu() || A.ids()[Math.floor(Math.random() * 4)]; if (id) A.acao(id, ['o']); } }, 4200); // a little hop says "touch me", until the first touch
  return { receber(de, m) { const A = arena(); if (!A || !m || typeof m.i !== 'string' || !Array.isArray(m.a) || (m.i !== de && m.a[0] !== 'c')) return; A.acao(m.i, m.a); } };
}
