// node arcade/testes/teto.mjs   4 real connections on the real project: what message rate survives? (~35 s, ~5 thousand billed messages)
import { criarRede, sorteio } from '../src/rede.js';
const cod = sorteio(6), lat = [], F = [], espera = (ms) => new Promise(r => setTimeout(r, ms)); let rec = 0;
for (let i = 0; i < 4; i++) F.push(criarRede({ codigo: cod, eu: 'f' + i, pagina: 'p', receber: (e, p) => { rec++; lat.push(performance.now() - p.t); } }));
const t0 = performance.now(); while (F.some(f => f.estado !== 'dentro') && performance.now() - t0 < 12000) await espera(50);
console.log('4 entraram em', Math.round(performance.now() - t0), 'ms', F.map(f => f.estado + f.erro).join(' '));
for (const [hz, s] of [[5, 8], [10, 10], [20, 8]]) {
  rec = 0; lat.length = 0; let env = 0; const q0 = F.reduce((a, f) => a + f.quedas, 0);
  const T = F.map(f => setInterval(() => { if (f.enviar('mv', { t: performance.now(), d: [1.234, 2.345, 0.12, 3.21, -1.23, 0, 1.57] })) env++; }, 1000 / hz));
  await espera(s * 1000); T.forEach(clearInterval); await espera(1200);
  lat.sort((a, b) => a - b); const p = (k) => Math.round(lat[Math.floor(lat.length * k)] ?? -1);
  console.log(`${hz}/s por celular: envios ${(env / s).toFixed(0)}/s, entregas ${(rec / s).toFixed(0)}/s, chegou ${(100 * rec / (env * 3)).toFixed(1)}%, atraso p50 ${p(.5)} p95 ${p(.95)} p99 ${p(.99)} ms, quedas ${F.reduce((a, f) => a + f.quedas, 0) - q0}, erro: ${F.map(f => f.erro).filter(Boolean)[0] || '-'}`);
}
F.forEach(f => f.fechar()); process.exit(0);
