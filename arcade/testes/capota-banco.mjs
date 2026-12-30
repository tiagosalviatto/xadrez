// capota-banco.mjs: Capotagem mounted on compasso.js for the tests in node, exactly as capota.js mounts it, and a model of people. Not a test by itself.
import { criarCompasso } from '../src/compasso.js';
import * as R from '../src/jogos/capota-regra.js';
export const capota = (q) => (eu, l) => criarCompasso({ ...R.compasso(q), eu, ...l });
/** A person: sees the screen late (180 to 280 ms) and decides 5 times a second. h 0..1. ve(state, step) once per step, then manda(k, step) -> command or null. */
export function pessoa(q, k, h, r) {
  const H = [], m = {}, atras = Math.round(20 - 9 * h); let prox = 0;
  return { ve(s, n) { H.push({ s: Float64Array.from(s), n }); if (H.length > atras + 1) H.shift(); }, manda(n) { if (n < prox || !H.length) return null; prox = n + Math.round(12 - 5 * h) + Math.floor(r() * 7); return R.limpa(R.planeja(H[0].s, q, k, H[0].n, h, m, r)); } };
}
