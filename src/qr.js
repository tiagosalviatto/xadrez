(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // QR codes for the pairing screen, built on the vendored qrcode-generator
  // (vendor/qrcode.js, global `qrcode`). The global is looked up at call
  // time so script order only matters once something is drawn.
  const QUIET = 4; // white border in modules; the QR spec asks for 4 and scanners struggle without it

  function lib() {
    return typeof qrcode === 'function' ? qrcode : null;
  }

  // The library's byte mode keeps only the low 8 bits of each UTF-16 unit, so
  // anything outside Latin-1 would be corrupted. Hand it UTF-8 bytes instead
  // (identical for plain ASCII URLs).
  function utf8Binary(text) {
    const bytes = new TextEncoder().encode(text);
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }

  // -> { size, dark(row, col) }. Throws if the library is missing or the text
  // does not fit in a version 40 code.
  function matrix(text) {
    const make = lib();
    if (!make) throw new Error('qrcode library not loaded');
    const qr = make(0, 'M'); // 0 = smallest version that fits; M = ~15% damage recovery
    qr.addData(utf8Binary(String(text)), 'Byte');
    try {
      qr.make();
    } catch (e) {
      throw new Error('QR encode failed: ' + e); // the library throws plain strings
    }
    return {
      size: qr.getModuleCount(),
      dark: (row, col) => qr.isDark(row, col)
    };
  }

  // Single-entry cache: the room screen asks for the same code again on re-entry.
  let cache = null; // { text, m, canvas }

  // -> offscreen canvas, black modules on white with the quiet zone included,
  // every module exactly m x m pixels. To keep it crisp, drawImage it at
  // integer coordinates, either 1:1 or with imageSmoothingEnabled = false.
  // Returns null if the library is missing.
  function bitmap(text, moduleSize) {
    if (!lib()) return null;
    text = String(text);
    const m = Math.max(1, Math.floor(moduleSize) || 1);
    if (cache && cache.text === text && cache.m === m) return cache.canvas;

    let q;
    try { q = matrix(text); } catch (e) { return null; } // too long: no QR rather than a throw every frame
    const px = (q.size + QUIET * 2) * m;
    if (cache) cache.canvas.width = cache.canvas.height = 0; // iOS frees canvas memory lazily
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, px, px);
    g.fillStyle = '#000';
    for (let r = 0; r < q.size; r++) {
      for (let c = 0; c < q.size; c++) {
        if (q.dark(r, c)) g.fillRect((c + QUIET) * m, (r + QUIET) * m, m, m);
      }
    }

    cache = { text, m, canvas };
    return canvas;
  }

  ns.qr = { matrix, bitmap };
})();
