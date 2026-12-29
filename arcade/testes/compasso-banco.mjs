// compasso-banco.mjs: fake phones around src/compasso.js: own clock error, own frame rate, delay, jitter and loss. Virtual time: a match runs in ms.
// Used by compasso.test.mjs and piao.test.mjs. Not a test by itself.
export const rng = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/**
 * q phones. monta(eu, links) -> compasso. links = { enviar, anfitriao, presente }.
 * atraso ms: each message takes 0.6 to 1.4 of it, and 3% take 180 ms more (same as rede-local.js). relogio: +- error of each clock, ms.
 */
export function banco({ q, monta, atraso = 120, perda = 0.02, relogio = 25, fps = 60, sem = 1, host = 0 }) {
  const R = rng(sem), B = { t: 0, host, fila: [], enviadas: new Array(q).fill(0), porSegundo: Array.from({ length: q }, () => ({})), bytes: 0 };
  B.fones = Array.from({ length: q }, (_, k) => ({ k, on: true, vivo: true, desvio: (R() * 2 - 1) * relogio, prox: R() * 16, passo: 1000 / fps, ult: 0 }));
  const fio = (de, d) => {
    B.enviadas[de]++; const s = JSON.stringify(d), seg = Math.floor(B.t / 1000); B.bytes += s.length; B.porSegundo[de][seg] = (B.porSegundo[de][seg] || 0) + 1;
    for (const p of B.fones) if (p.k !== de && R() >= perda) B.fila.push({ em: B.t + atraso * (0.6 + R() * 0.8) + (R() < 0.03 ? 180 : 0), para: p.k, de, d: JSON.parse(s) });
  };
  B.novo = (k) => { const p = B.fones[k]; p.c = monta(k, { enviar: (d) => fio(k, d), anfitriao: () => B.host === k, presente: (j) => B.fones[j].on }); return p.c; };
  B.fones.forEach(p => B.novo(p.k)); B.fase = (p) => B.t + p.desvio;
  /** Runs until `ate` ms. quadro(p, fase): called right after each frame of each phone. antes(p, fase): before it (the finger).
   *  toque(p, fase): every ms, for a finger that does not wait for the frames. */
  B.corre = (ate, { antes, quadro, toque } = {}) => {
    for (; B.t < ate; B.t += 1) {
      if (B.fila.length) B.fila = B.fila.filter(m => { if (m.em > B.t) return true; const p = B.fones[m.para]; if (p.vivo) p.c.receber(m.de, m.d, m.de === B.host); return false; });
      for (const p of B.fones) {
        if (!p.vivo || p.dorme > B.t) continue; if (toque) toque(p, B.fase(p)); if (B.t < p.prox) continue; const f = B.fase(p), dt = Math.min(0.05, (B.t - p.ult) / 1000); p.ult = B.t; p.prox += p.passo; if (p.prox < B.t) p.prox = B.t + p.passo;
        antes && antes(p, f); p.c.anda(f, dt); quadro && quadro(p, f);
      }
    }
  };
  return B;
}
