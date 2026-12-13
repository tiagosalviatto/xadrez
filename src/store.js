(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Small localStorage wrapper. Every key gets the "xadrez-" prefix so this
  // game never collides with axis-invaders served from the same origin
  // (tiagosalviatto.github.io). Storage can throw (private mode, quota,
  // blocked cookies): reads then return the default and writes are dropped.
  const PREFIX = 'xadrez-';

  function get(key, def) {
    try {
      const v = window.localStorage.getItem(PREFIX + key);
      return v === null ? def : v;
    } catch (e) { return def; }
  }

  function set(key, value) {
    try {
      if (value == null) window.localStorage.removeItem(PREFIX + key);
      else window.localStorage.setItem(PREFIX + key, String(value));
      return true;
    } catch (e) { return false; }
  }

  // JSON values (the saved game, the history queue/cache). A corrupt value
  // reads as the default.
  function getJSON(key, def) {
    const v = get(key, null);
    if (v === null) return def;
    try { return JSON.parse(v); } catch (e) { return def; }
  }

  function setJSON(key, value) {
    if (value == null) return set(key, null);
    let text;
    try { text = JSON.stringify(value); } catch (e) { return false; }
    return set(key, text);
  }

  const NAME_MAX = 16;

  function cleanName(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  }

  ns.store = {
    get, set, getJSON, setJSON, cleanName, NAME_MAX,
    get name() { return cleanName(get('name', '')); },
    set name(v) { set('name', cleanName(v) || null); }
  };
})();
