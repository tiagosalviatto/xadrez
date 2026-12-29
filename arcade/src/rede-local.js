// rede-local.js: same face as rede.js, but between tabs of one browser (BroadcastChannel), with fake delay, jitter and loss.
// For tests (?local=1): costs nothing of the Supabase quota. ?atraso=ms&perda=0..1
export function criarRedeLocal({ codigo, eu, pagina, receber, mudou = () => {}, atraso = 90, perda = 0 }) {
  const R = { estado: 'ligando', enviadas: 0, recebidas: 0, perdidas: 0, quedas: 0, erro: '', motivo: async () => '' }, c = new BroadcastChannel('arcade-' + codigo); let vivo = true;
  c.onmessage = (x) => { const [ev, p] = x.data; if (Math.random() < perda) return; setTimeout(() => { if (vivo) { R.recebidas++; receber(ev, p, p._f, p._n); } }, atraso * (0.6 + Math.random() * 0.8) + (Math.random() < 0.03 ? 180 : 0)); };
  R.enviar = (ev, p) => { if (R.estado !== 'dentro') return false; R.enviadas++; c.postMessage([ev, JSON.parse(JSON.stringify({ ...p, _f: eu, _n: pagina }))]); return true; };
  R.fechar = () => { vivo = false; c.close(); }; setTimeout(() => { R.estado = 'dentro'; mudou('dentro'); }, 60); return R;
}
