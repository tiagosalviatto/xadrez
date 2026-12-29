// piao-banco.mjs: the spinning tops mounted on compasso.js for the tests in node, exactly as piao.js mounts them. Not a test by itself.
import { criarCompasso } from '../src/compasso.js';
import * as R from '../src/jogos/piao-regra.js';
export const piao = (q) => (eu, l) => criarCompasso({
  q, eu, inicio: () => R.inicio(q), passo: (s, c, n) => R.passo(s, q, c, n), copia: (a, b) => b.set(a), fecha: (s) => R.fecha(s, q), abre: (x, b, n) => R.abre(x, q, b, n),
  limpa: R.limpa, muda: R.muda, marco: R.marco, parado: R.NADA, saiu: R.SAIU, corpos: q, dim: 3, onde(s, i, out) { out[0] = s[i * R.P]; out[1] = s[i * R.P + 1]; out[2] = s[R.RODADA]; }, salto: (a, b) => a[2] !== b[2], ...l,
});
