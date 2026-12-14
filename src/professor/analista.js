// analista.js — the professor's analyst Worker (module worker; plan 2.2 item 2, 2.3).
//
// Created by src/professor.js as
//   new Worker('src/professor/analista.js?v=<v>', { type: 'module' })
// Import maps do not apply inside a Worker, so analista-core.js is imported by
// relative path with THIS file's ?v= repeated (cache: a new version of the game
// never mixes an old core with a new worker). chess.js comes in through the
// core, by relative path to the immutable vendor/chess-1.4.0.js.
//
// Protocol (one message per hint):
//   in : { id, entrada: { fen?, moves, pvs: [{ lance, cp | mate, pv }], cor, ply, ultimaFrase? } }
//   out: { id, resultado: { lance: { de, para, promo, uci, san, sanPt, peca, captura },
//                           fatos, texto: { titulo, frase, id } | null, escolha } }
//        { id, erro: 'message' }
// The core's single entry point is analisar(entrada) (src/professor/analista-core.js).
// The core may CHOOSE another MultiPV line than the first (the one it can
// explain, plan 0/3.4): resultado.lance is the chosen move, escolha says why.
// Names normalized here: san = English SAN, sanPt = Portuguese (the core
// returns san in Portuguese + sanEn; an older core returned English san only).
// Anything slow (chess.js replays, opening book JSON) stays in here, off the
// main thread.

const v = new URL(import.meta.url).searchParams.get('v');
const nucleo = import('./analista-core.js' + (v ? '?v=' + encodeURIComponent(v) : ''));
nucleo.catch(() => {}); // reported per message below

const LIVRO_MS = 1200;
const PT = { K: 'R', Q: 'D', R: 'T', B: 'B', N: 'C' };
const sanPt = (san) => (typeof san === 'string' ? san.replace(/[KQRBN]/g, (c) => PT[c]) : san);

self.onmessage = async (ev) => {
  const d = ev.data || {};
  const id = d.id;
  try {
    const core = await nucleo;
    if (typeof core.analisar !== 'function') throw new Error('analista-core sem analisar()');
    // The opening book (assets/professor/aberturas-v1.json, ~92 KB gzip) starts
    // downloading when the core loads; the first hint waits for it a little
    // (the engine search usually covers it), never past LIVRO_MS (the page
    // gives the analyst 3 s): without it the hint just has no opening name.
    if (typeof core.prepararAberturas === 'function' && !(core.aberturasCarregadas && core.aberturasCarregadas())) {
      await Promise.race([core.prepararAberturas(), new Promise((r) => setTimeout(r, LIVRO_MS))]);
    }
    const r = await core.analisar(d.entrada);
    if (!r || !r.lance) throw new Error('analisar() sem lance');
    const l = r.lance;
    const lance = {
      de: l.de, para: l.para, promo: l.promo || null,
      uci: l.uci || (l.de + l.para + (l.promo || '')),
      san: l.sanEn || l.san,
      sanPt: l.sanPt || (l.sanEn ? l.san : sanPt(l.san)),
      peca: l.peca || null, captura: l.captura || null
    };
    const texto = r.texto && typeof r.texto.frase === 'string' && r.texto.frase
      ? { titulo: r.texto.titulo || null, frase: r.texto.frase, id: r.texto.id || null }
      : null;
    // Structured clone: plain data only.
    const resultado = JSON.parse(JSON.stringify({ lance, fatos: r.fatos || [], texto, escolha: r.escolha || null }));
    self.postMessage({ id, resultado });
  } catch (e) {
    self.postMessage({ id, erro: String((e && e.message) || e) });
  }
};
