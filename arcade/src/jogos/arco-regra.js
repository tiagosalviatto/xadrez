// arco-regra.js: rounds, clock and score of the archery game. No drawing, no network: the same facts give the same answer on every phone.
export const N = 5, GRACA = 450, BALAO = 8;
const suave = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
// Target units: 1 = outer edge of the target of that round. World offsets (wind, movement) are in units of the full size radius.
export function rodadas(R) {
  const s = R() < 0.5 ? -1 : 1, f = R() * 6.283;
  return [
    { esc: 1, vento: 0, ax: 0, ay: 0, per: 1, f: 0, baloes: [] },
    { esc: 1, vento: s * (0.34 + R() * 0.1), ax: 0, ay: 0, per: 1, f: 0, baloes: [], nome: 'Vento!' },
    { esc: 1, vento: 0, ax: 0.32, ay: 0, per: 4.2, f, baloes: [], nome: 'Ele foge!' },
    { esc: 0.72, vento: 0, ax: 0, ay: 0, per: 1, f: 0, baloes: [{ x: -0.98, y: 0.34 + R() * 0.3, r: 0.25 }, { x: 0.98, y: 0.34 + R() * 0.3, r: 0.25 }], nome: 'Balões!' },
    { esc: 1, vento: -s * (0.24 + R() * 0.1), ax: 0.3, ay: 0.09, per: 4.6, f: f + 2, baloes: [], ouro: true, nome: 'Em dobro!' },
  ];
}
// Where the target is `s` seconds into the round, `r` seconds after the reveal began (it calms down to be seen).
export function lugar(o, s, r = 0) { const k = suave(s / 0.8) * (1 - suave(r / 0.9)), a = s / o.per * 6.283 + o.f; return [Math.sin(a) * o.ax * k, Math.sin(a * 2) * o.ay * k]; }
export const anel = (d) => (d < 200 ? 10 : d < 400 ? 8 : d < 600 ? 6 : d < 800 ? 4 : d <= 1000 ? 2 : 0);
export const furou = (o, [x, y]) => o.baloes.findIndex(b => Math.hypot(x / 1000 - b.x, y / 1000 - b.y) < b.r);
// tiros: Map id -> [x, y, c]. Returns Map id -> { d, base, perto, balao, p }
export function apura(o, tiros) {
  const r = new Map(); let menor = Infinity; for (const [i, t] of tiros) { const d = Math.round(Math.hypot(t[0], t[1])), b = furou(o, t); r.set(i, { d, base: anel(d), balao: b, perto: false, p: 0 }); if (d <= 1000) menor = Math.min(menor, d); }
  for (const e of r.values()) { e.perto = e.d === menor; e.p = (e.base + (e.balao >= 0 ? BALAO : 0) + (e.perto ? 1 : 0)) * (o.ouro ? 2 : 1); } return r;
}
// Clock. A round: aim for up to MIRA, everybody's arrows fly at `rev` (all have shot, or time up, plus a grace for messages in the air),
// show for REV. Once rev has passed it is locked; the host's word about it wins, so nobody is left on another timetable.
export function relogio(duracao) {
  const REV = Math.min(5000, Math.max(3800, duracao / 15)), MIRA = (duracao - 600) / N - REV - GRACA, dito = [], trava = [];
  const rev = (n, ini, c) => dito[n] ?? trava[n] ?? (c != null ? Math.min(Math.max(c, ini) + GRACA, ini + MIRA + GRACA) : ini + MIRA + GRACA);
  return { REV, MIRA, trava, dito,
    ouve(l) { l.slice(0, N).forEach((v, n) => { if (Number.isFinite(v) && v >= 0 && v <= duracao) dito[n] = v; }); },
    // ultimo(n): room time of the last shot of round n when nobody is missing, else null
    agora(f, ultimo) { let ini = 0; for (let n = 0; ; n++) { const r = rev(n, ini, ultimo(n)); if (f < r) return { n, ini, rev: r, tau: f - r, mirando: true }; trava[n] = r; if (f < r + REV || n === N - 1) return { n, ini, rev: r, tau: f - r, mirando: false }; ini = r + REV; } } };
}
