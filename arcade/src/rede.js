// rede.js: Supabase Realtime Broadcast for N phones (from the chess net.js, without the 2-player lock).
// Phoenix protocol vsn 1.0.0 over one WebSocket. Every message carries _f (person) and _n (page).
import { URL_BASE, CHAVE } from './config.js';
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
export const sorteio = (n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), v => ABC[v % ABC.length]).join('');
export const ehCodigo = (s) => typeof s === 'string' && /^[A-HJKMNP-Z2-9]{6}$/.test(s);
const BATIDA = 8000, PRAZO = 10000, MAX_FILA = 64 * 1024, ESCONDIDA = 3000;

export function criarRede({ codigo, eu, pagina, receber, mudou = () => {} }) {
  const topic = 'realtime:arcade-' + codigo, agora = () => performance.now();
  const R = { estado: 'ligando', enviadas: 0, recebidas: 0, perdidas: 0, quedas: 0, erro: '' };
  let ws = null, ref = 0, joinRef = '', hb = null, pendente = null, retry = null, prazo = null, espera = 500, vivo = true, falhas = 0, some = 0;
  const poe = (e) => { if (R.estado !== e) { if (R.estado === 'dentro') R.quedas++; R.estado = e; mudou(e); } };
  const cru = (o) => !!ws && ws.readyState === 1 && (ws.send(JSON.stringify(o)), true);
  const limpa = () => { clearTimeout(retry); clearTimeout(prazo); clearInterval(hb); pendente = null; };
  function solta() { if (ws) { ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null; try { ws.close(); } catch { /* already gone */ } ws = null; } }
  function religa() {
    if (!vivo) return; limpa(); solta(); falhas++; poe('religando');
    retry = setTimeout(abre, espera * (0.8 + Math.random() * 0.5)); espera = Math.min(4000, espera * 2);
  }
  function entra() {
    joinRef = String(++ref);
    cru({ topic, event: 'phx_join', ref: joinRef, join_ref: joinRef, payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '', enabled: false }, postgres_changes: [], private: false } } });
  }
  function abre() {
    if (!vivo) return; limpa(); solta();
    const s = ws = new WebSocket(URL_BASE.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(CHAVE) + '&vsn=1.0.0');
    prazo = setTimeout(religa, Math.min(PRAZO, 4000 + falhas * 2000)); // normal is ~0.3 s: give up early on a lost first try, be patient on a slow network
    s.onopen = () => { entra(); hb = setInterval(() => { if (pendente) return religa(); pendente = String(++ref); cru({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: pendente }); }, BATIDA); };
    s.onclose = religa; s.onerror = () => {};
    s.onmessage = (x) => {
      let m; try { m = JSON.parse(x.data); } catch { return; }
      if (m.topic === 'phoenix') { if (m.ref === pendente) pendente = null; return; }
      if (m.topic !== topic) return;
      if (m.event === 'phx_reply' && m.ref === joinRef) {
        if (m.payload?.status === 'ok') { clearTimeout(prazo); espera = 500; falhas = 0; R.erro = ''; poe('dentro'); }
        else { R.erro = String(m.payload?.response?.reason || 'recusado').slice(0, 90); clearTimeout(retry); retry = setTimeout(entra, 1200); }
      } else if (m.event === 'system' && m.payload?.status === 'error') R.erro = String(m.payload.message || '').slice(0, 90);
      else if (m.event === 'phx_error' || m.event === 'phx_close') { if (!m.join_ref || m.join_ref === joinRef) religa(); }
      else if (m.event === 'broadcast' && m.payload) { const p = m.payload.payload || {}; R.recebidas++; receber(m.payload.event, p, p._f, p._n); }
    };
  }
  R.enviar = (event, p) => {
    if (R.estado !== 'dentro') return false;
    if (ws.bufferedAmount > MAX_FILA) { R.perdidas++; return false; }
    const ok = cru({ topic, event: 'broadcast', ref: String(++ref), join_ref: joinRef, payload: { type: 'broadcast', event, payload: { ...p, _f: eu, _n: pagina } } });
    if (ok) R.enviadas++; return ok;
  };
  // Back from the background the socket may look open but be dead: open a fresh one.
  function vis() {
    if (document.hidden) { some = agora(); return; }
    if (!ws || ws.readyState > 1 || agora() - some > ESCONDIDA) { espera = 500; poe('religando'); abre(); }
  }
  R.fechar = () => {
    vivo = false; cru({ topic, event: 'phx_leave', ref: String(++ref), join_ref: joinRef, payload: {} }); limpa(); solta();
    if (globalThis.document) document.removeEventListener('visibilitychange', vis);
  };
  if (globalThis.document) document.addEventListener('visibilitychange', vis);
  // Why can't we get in? Asked by the UI; answers only after repeated failures.
  R.motivo = async () => {
    if (falhas < 3) return ''; if (navigator.onLine === false) return 'sem-internet';
    try { const r = await fetch(URL_BASE + '/rest/v1/', { headers: { apikey: CHAVE }, cache: 'no-store' }); return r.status >= 500 ? 'servidor-dormindo' : 'conexao-ruim'; } catch { return 'conexao-ruim'; }
  };
  abre(); return R;
}
