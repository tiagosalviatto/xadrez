// placar.js: scoreboard. Every phone keeps its own matches (works offline and before the Supabase part exists);
// every player also sends the result to Supabase (the first one counts, so nobody leaving loses it), where the score of these people is read back. SQL: supabase/arcade.sql.
import { URL_BASE, CHAVE } from './config.js';
const MAX = 400, cab = { apikey: CHAVE, 'content-type': 'application/json' };
export function criarPlacar({ ler, gravar, local = false }) {
  const meus = () => ler('partidas') || []; let remoto = null, motivo = '';
  const rpc = async (f, corpo) => { const r = await fetch(`${URL_BASE}/rest/v1/rpc/${f}`, { method: 'POST', headers: cab, body: JSON.stringify(corpo) }); if (!r.ok) throw new Error(r.status === 404 ? 'sem-tabela' : 'erro ' + r.status); const t = await r.text(); return t ? JSON.parse(t) : null; };
  async function enviarFila() { if (local) return; const f = ler('fila') || []; while (f.length) { try { await rpc('arcade_gravar', { p: f[0] }); motivo = ''; } catch (e) { motivo = e.message; if (/erro 4(00|22)/.test(motivo)) { f.shift(); gravar('fila', f); continue; } return; } f.shift(); gravar('fila', f); } }
  // p = { k, g, sala, v, j: [{ i, n, w, p }] } (p = points)
  function registrar(p, enviar) { const l = meus(); if (!l.some(x => x.k === p.k)) { l.push({ ...p, em: Date.now() }); gravar('partidas', l.slice(-MAX)); } if (enviar) { const f = ler('fila') || []; f.push(p); gravar('fila', f.slice(-50)); enviarFila(); } }
  const vence = (p) => { const m = Math.max(...p.j.map(x => x.p)); return p.j.filter(x => x.p === m).map(x => x.i); };
  // Wins of these people in matches among them: { total: {id: n}, jogos: { g: { id: { v, r, n } } } }  (v wins, r record, n matches)
  function resumo(ids) {
    const s = { total: {}, jogos: {} }, poe = (g, i, v, r, n) => { const q = ((s.jogos[g] ??= {})[i] ??= { v: 0, r: null, n: 0 }); q.v += v; q.n += n; if (r != null) q.r = q.r == null ? r : Math.max(q.r, r); s.total[i] = (s.total[i] || 0) + v; };
    if (remoto && remoto.ids === ids.slice().sort().join()) for (const x of remoto.linhas) poe(x.jogo, x.id, x.vitorias, x.recorde, x.partidas);
    else for (const p of meus()) { const d = p.j.filter(x => ids.includes(x.i)); if (d.length < 2) continue; const v = vence(p); for (const x of d) poe(p.g, x.i, v.includes(x.i) ? 1 : 0, x.p, 1); }
    return s;
  }
  async function atualizar(ids) { if (local || ids.length < 2) return; await enviarFila(); try { remoto = { ids: ids.slice().sort().join(), linhas: await rpc('arcade_placar', { ids }) }; motivo = ''; } catch (e) { remoto = null; motivo = e.message; } }
  // People this phone knows, me first, then the most recent.
  const conhecidos = (eu) => { const m = new Map(); for (const p of meus().slice().reverse()) for (const x of p.j) if (!m.has(x.i)) m.set(x.i, { i: x.i, n: x.n, w: x.w }); const l = [...m.values()]; return l.some(x => x.i === eu) ? [m.get(eu), ...l.filter(x => x.i !== eu)].slice(0, 4) : []; };
  return { conhecidos, registrar, resumo, atualizar, enviarFila, vence, get motivo() { return motivo; }, esquecer() { remoto = null; } };
}
