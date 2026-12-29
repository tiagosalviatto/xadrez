// nativo.js: the Android app (window.ArcadeNative). In a browser everything here does nothing.
const b = window.ArcadeNative || null; let url = null, em = -1e9, nfc = 'none', nfcEm = -1e9;
const chama = (f, ...a) => { try { return b && typeof b[f] === 'function' ? String(b[f](...a)) : null; } catch { return null; } };
export const nativo = {
  noApp: !!b || /ArcadeApp\//.test(navigator.userAgent), versao: () => chama('version') || '',
  convidar(u) { if (!b) return; const n = performance.now(); if (u === url && n - em < 650) return; url = u; em = n; chama('setInvite', u); }, // the app drops an invite after 3 s: call it on every tick
  calar() { if (b && url) { url = null; chama('clearInvite'); } },
  nfc() { if (!b) return 'none'; const n = performance.now(); if (n - nfcEm > 1000) { nfcEm = n; nfc = chama('nfcState') || 'none'; } return nfc; },
  ajustes() { nfcEm = -1e9; chama('openNfcSettings'); },
};
