(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Match history / scoreboard (F2): table public.partidas in Supabase
  // (supabase/partidas.sql), written through PostgREST with the publishable
  // key. Only the HOST writes (it has the official record), once per game,
  // at the end (ns.match calls record()). No game is lost:
  //
  // - record(entry) puts the row in a queue in localStorage
  //   ('xadrez-historico-fila') and tries to send it. A row leaves the queue
  //   only when the server took it (201/204, or 409 / 23505 = it was already
  //   there: gid is the primary key and the POST asks for ignore-duplicates).
  //   Network errors, 5xx, 404 (the table doesn't exist yet: PGRST205),
  //   401/403/429 keep it, and it is tried again a minute later (tick ->
  //   flush({auto:true})) and on the browser's 'online' event. A row the
  //   database refuses as invalid (400 with a Postgres 22xxx/23xxx code)
  //   would fail forever: it leaves the queue and stays in the cache marked
  //   'rejeitada'.
  // - list() and headToHead() read the server; offline (or before the
  //   table exists) they answer from a local cache ('xadrez-historico-cache':
  //   rows read from the server, rows sent from here, and what the guest saw,
  //   via remember()) plus the rows still queued (marked pendente: true).
  //
  // The key is the PUBLISHABLE one (sb_publishable_...), which is not a JWT:
  // it goes only as the apikey header. A legacy anon key (eyJ...) is a JWT
  // and also goes as Authorization: Bearer.

  const QUEUE_KEY = 'historico-fila';   // ns.store adds the 'xadrez-' prefix
  const CACHE_KEY = 'historico-cache';
  const RETRY_MS = 60 * 1000;           // after a failure, automatic tries wait this long
  const TIMEOUT_MS = 15000;
  const QUEUE_MAX = 300;
  const CACHE_MAX = 200;
  const H2H_MAX = 1000;                 // rows read for a head-to-head
  const COLS = 'gid,room,white_name,black_name,white_set,black_set,winner,reason,plies,moves,started_at,ended_at,duration_s,app_version';
  const REASONS = ['mate', 'stalemate', 'insufficient', 'threefold', 'fifty', 'resign', 'agreement', 'abandoned'];

  const fns = [];
  let flushing = null;   // promise of the flush in progress
  let again = false;     // record() during a flush: flush once more at the end
  const stat = {
    lastTryAt: 0,        // Date.now() of the last POST attempt
    lastOkAt: 0,
    lastError: '',
    failures: 0,         // consecutive failed flushes
    sent: 0,
    rejected: 0
  };

  function log(msg) { if (ns.diag) ns.diag.log(msg); }
  function now() { return Date.now(); }

  // -- Storage ------------------------------------------------------------------

  function readList(key) {
    let v = null;
    if (ns.store && typeof ns.store.getJSON === 'function') v = ns.store.getJSON(key, null);
    else { try { v = JSON.parse(window.localStorage.getItem('xadrez-' + key) || 'null'); } catch (e) { v = null; } }
    return Array.isArray(v) ? v.filter(r => r && typeof r === 'object' && typeof r.gid === 'string') : [];
  }

  function writeList(key, list) {
    if (ns.store && typeof ns.store.setJSON === 'function') return ns.store.setJSON(key, list.length ? list : null);
    try {
      if (list.length) window.localStorage.setItem('xadrez-' + key, JSON.stringify(list));
      else window.localStorage.removeItem('xadrez-' + key);
      return true;
    } catch (e) { return false; }
  }

  function changed() {
    const st = status();
    for (const fn of fns.slice()) { try { fn(st); } catch (e) { console.error(e); } }
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    fns.push(fn);
    return () => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); };
  }

  // -- Rows -----------------------------------------------------------------------

  function cleanName(s) {
    const n = ns.store && ns.store.cleanName ? ns.store.cleanName(s) : String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 16);
    return n || '?';
  }

  function isoOf(v) {
    const d = typeof v === 'number' ? new Date(v) : new Date(String(v || ''));
    const t = d.getTime();
    return isFinite(t) ? d.toISOString() : null;
  }

  function clip(s, n) { return s == null ? null : String(s).slice(0, n); }

  // A row exactly as the table takes it (supabase/partidas.sql checks), or null.
  function normalize(e) {
    if (!e || typeof e !== 'object') return null;
    const gid = typeof e.gid === 'string' ? e.gid.trim() : '';
    if (gid.length < 3 || gid.length > 40) return null;
    if (REASONS.indexOf(e.reason) < 0) return null;
    const winner = e.winner === 'w' || e.winner === 'b' ? e.winner : null;
    const moves = Array.isArray(e.moves) ? e.moves.join(' ') : String(e.moves || '').trim();
    if (moves.length > 12000) return null;
    const plies = Number.isInteger(e.plies) ? e.plies : (moves ? moves.split(/\s+/).length : 0);
    if (plies < 0 || plies > 2000) return null;
    const ended = isoOf(e.ended_at) || new Date(now()).toISOString();
    const started = isoOf(e.started_at) || ended;
    let dur = Number.isFinite(e.duration_s) ? Math.round(e.duration_s)
      : Math.round((Date.parse(ended) - Date.parse(started)) / 1000);
    if (!(dur >= 0)) dur = 0;
    if (dur > 864000) dur = 864000;
    return {
      gid,
      room: clip(e.room, 12),
      white_name: cleanName(e.white_name),
      black_name: cleanName(e.black_name),
      white_set: clip(e.white_set, 16),
      black_set: clip(e.black_set, 16),
      winner,
      reason: e.reason,
      plies,
      moves,
      started_at: started,
      ended_at: ended,
      duration_s: dur,
      app_version: clip(e.app_version != null ? e.app_version : (ns.config && ns.config.VERSION), 24)
    };
  }

  // Only the table's columns (local marks like pendente/local stay here).
  function tableRow(r) {
    const out = {};
    for (const k of COLS.split(',')) out[k] = r[k] === undefined ? null : r[k];
    return out;
  }

  function byEndedDesc(a, b) {
    const ta = Date.parse(a.ended_at) || 0, tb = Date.parse(b.ended_at) || 0;
    return tb - ta || (a.gid < b.gid ? -1 : a.gid > b.gid ? 1 : 0);
  }

  // Upsert by gid into a stored list (newest first, capped).
  function upsert(key, row, max) {
    const list = readList(key).filter(r => r.gid !== row.gid);
    list.push(row);
    list.sort(byEndedDesc);
    writeList(key, list.slice(0, max));
  }

  function removeFromQueue(gid) {
    const q = readList(QUEUE_KEY);
    const left = q.filter(r => r.gid !== gid);
    if (left.length !== q.length) writeList(QUEUE_KEY, left);
  }

  // -- Server -------------------------------------------------------------------------

  function cfg() { return ns.config || {}; }

  function configured() {
    const c = cfg();
    return !!(c.supabaseUrl && c.supabaseAnonKey && String(c.supabaseUrl).indexOf('SEUPROJETO') < 0);
  }

  function fetcher() {
    const h = ns.history;
    if (h && typeof h.fetch === 'function') return h.fetch; // tests
    if (typeof window.fetch === 'function') return window.fetch.bind(window);
    return null;
  }

  function headers(extra) {
    const key = String(cfg().supabaseAnonKey || '');
    const h = { apikey: key };
    if (/^eyJ/.test(key)) h.Authorization = 'Bearer ' + key; // legacy anon key: a JWT
    return Object.assign(h, extra || {});
  }

  function endpoint(query) {
    return String(cfg().supabaseUrl).replace(/\/+$/, '') + '/rest/v1/partidas' + (query ? '?' + query : '');
  }

  // fetch with a timeout. Resolves to { status, body } (body: parsed JSON or
  // text or null); rejects only on a network error / timeout.
  function request(method, query, body, extraHeaders) {
    const f = fetcher();
    if (!f) return Promise.reject(new Error('sem fetch'));
    const opts = { method, headers: headers(extraHeaders), cache: 'no-store' };
    if (body !== undefined) opts.body = JSON.stringify(body);
    let timer = null;
    let ctrl = null;
    try { if (typeof AbortController === 'function') { ctrl = new AbortController(); opts.signal = ctrl.signal; } } catch (e) { ctrl = null; }
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => { try { if (ctrl) ctrl.abort(); } catch (e) { /* ignore */ } reject(new Error('tempo esgotado')); }, TIMEOUT_MS);
    });
    const go = Promise.resolve().then(() => f(endpoint(query), opts)).then((res) => {
      return Promise.resolve(res.text ? res.text() : '').catch(() => '').then((text) => {
        let parsed = null;
        if (text) { try { parsed = JSON.parse(text); } catch (e) { parsed = text; } }
        return { status: res.status, body: parsed };
      });
    });
    return Promise.race([go, timeout]).then(
      (r) => { clearTimeout(timer); return r; },
      (e) => { clearTimeout(timer); throw e; });
  }

  function pgCode(body) { return body && typeof body === 'object' && typeof body.code === 'string' ? body.code : ''; }

  // 'ok' (the server has it), 'drop' (refused as invalid: would fail forever)
  // or 'keep' (try again later).
  function classify(res) {
    const code = pgCode(res.body);
    if (res.status >= 200 && res.status < 300) return 'ok';
    if (res.status === 409 || code === '23505') return 'ok'; // already there
    if (res.status === 400 && /^2[23]/.test(code)) return 'drop';
    return 'keep';
  }

  function errText(res) {
    const code = pgCode(res.body);
    const msg = res.body && typeof res.body === 'object' && res.body.message ? String(res.body.message) : '';
    if (code === 'PGRST205' || (res.status === 404 && /partidas/.test(msg))) return 'tabela partidas não existe (rode supabase/partidas.sql)';
    return 'HTTP ' + res.status + (code ? ' ' + code : '') + (msg ? ': ' + msg.slice(0, 80) : '');
  }

  // -- API ------------------------------------------------------------------------------

  // Host, at the end of every game (ns.match). true = queued.
  function record(entry) {
    const row = normalize(entry);
    if (!row) { log('histórico: partida inválida, não gravada'); return false; }
    const q = readList(QUEUE_KEY).filter(r => r.gid !== row.gid);
    q.push(row);
    q.sort(byEndedDesc);
    writeList(QUEUE_KEY, q.slice(0, QUEUE_MAX));
    log('histórico: partida ' + row.gid + ' na fila (' + row.reason + ')');
    changed();
    const p = flush();
    if (p && typeof p.catch === 'function') p.catch(() => {});
    return true;
  }

  // Guest (and anyone): keep a finished game in the local cache only.
  function remember(entry) {
    const row = normalize(entry);
    if (!row) return false;
    const cached = readList(CACHE_KEY).find(r => r.gid === row.gid);
    if (cached && !cached.local) return true; // the server's copy is already here
    upsert(CACHE_KEY, Object.assign(row, { local: true }), CACHE_MAX);
    changed();
    return true;
  }

  // Sends the queue, one row at a time, oldest first; stops at the first
  // failure. opts.auto (the tick): skipped for a minute after a failure.
  // Resolves to { sent, left, error?, skipped? }.
  function flush(opts) {
    if (flushing) { again = true; return flushing; }
    const q = readList(QUEUE_KEY);
    if (!q.length) return Promise.resolve({ sent: 0, left: 0 });
    if (!configured()) return Promise.resolve({ sent: 0, left: q.length, error: 'supabase não configurado' });
    if (!fetcher()) return Promise.resolve({ sent: 0, left: q.length, error: 'sem fetch' });
    if (opts && opts.auto && stat.failures && now() - stat.lastTryAt < RETRY_MS) {
      return Promise.resolve({ sent: 0, left: q.length, skipped: true });
    }
    stat.lastTryAt = now();
    again = false;
    const rows = q.slice().sort((a, b) => -byEndedDesc(a, b)); // oldest first
    let sent = 0;
    let error = null;
    const step = (i) => {
      if (i >= rows.length) return Promise.resolve();
      const row = rows[i];
      return request('POST', 'on_conflict=gid', tableRow(row), {
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates,return=minimal'
      }).then((res) => {
        const what = classify(res);
        if (what === 'keep') { error = errText(res); return null; }
        removeFromQueue(row.gid);
        if (what === 'ok') {
          sent++;
          stat.sent++;
          upsert(CACHE_KEY, tableRow(row), CACHE_MAX);
          log('histórico: partida ' + row.gid + ' gravada no servidor');
        } else {
          stat.rejected++;
          upsert(CACHE_KEY, Object.assign(tableRow(row), { rejeitada: true }), CACHE_MAX);
          log('histórico: partida ' + row.gid + ' recusada pelo banco (' + errText(res) + '): fica só no aparelho');
        }
        changed();
        return step(i + 1);
      }, (e) => { error = 'rede: ' + ((e && e.message) || e); });
    };
    flushing = step(0).then(() => {
      if (error) {
        stat.failures++;
        stat.lastError = error;
        log('histórico: envio falhou (' + error + '), nova tentativa em 1 min');
      } else {
        stat.failures = 0;
        stat.lastError = '';
        stat.lastOkAt = now();
      }
      flushing = null;
      changed();
      const left = readList(QUEUE_KEY).length;
      // record() during this flush, and this one went fine: once more.
      if (again && !error && left) { again = false; return flush(); }
      again = false;
      return error ? { sent, left, error } : { sent, left };
    });
    return flushing;
  }

  // Rows of the cache not on the server yet (remember()) and the queue.
  function localExtras(serverGids) {
    const out = [];
    for (const r of readList(QUEUE_KEY)) if (!serverGids[r.gid]) out.push(Object.assign({}, r, { pendente: true }));
    for (const r of readList(CACHE_KEY)) {
      if (serverGids[r.gid] || out.some(x => x.gid === r.gid)) continue;
      out.push(r.local ? Object.assign({}, r, { pendente: true }) : Object.assign({}, r));
    }
    return out;
  }

  // Last games, newest first. Promise of an array; the array also says where
  // it came from: .source = 'server' | 'cache' (.offline = true, .error).
  function list(opts) {
    let limit = opts && Number.isInteger(opts.limit) ? opts.limit : 30;
    limit = Math.max(1, Math.min(200, limit));
    const fromServer = configured() && fetcher()
      ? request('GET', 'select=' + COLS + '&order=ended_at.desc&limit=' + limit).then((res) => {
        if (res.status !== 200 || !Array.isArray(res.body)) throw new Error(errText(res));
        return res.body;
      })
      : Promise.reject(new Error(configured() ? 'sem fetch' : 'supabase não configurado'));
    return fromServer.then((rows) => {
      const seen = Object.create(null);
      const clean = [];
      for (const r of rows) { const n = normalize(r); if (n && !seen[n.gid]) { seen[n.gid] = true; clean.push(n); } }
      // Keep what the server said (for offline later); a local copy of the
      // same game gives way to it.
      if (clean.length) {
        const cache = readList(CACHE_KEY).filter(r => !seen[r.gid]).concat(clean);
        cache.sort(byEndedDesc);
        writeList(CACHE_KEY, cache.slice(0, CACHE_MAX));
      }
      const out = clean.concat(localExtras(seen).filter(r => r.pendente));
      out.sort(byEndedDesc);
      const res = out.slice(0, limit);
      res.source = 'server';
      res.offline = false;
      return res;
    }, (e) => {
      const out = localExtras(Object.create(null));
      out.sort(byEndedDesc);
      const res = out.slice(0, limit);
      res.source = 'cache';
      res.offline = true;
      res.error = String((e && e.message) || e);
      return res;
    });
  }

  // PostgREST value, double-quoted (names may hold , . ( ) or quotes).
  function pgValue(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }

  // Score between two names: Promise of { a, b, empates, total, source }
  // (a = wins of nameA). Games ended without result ('abandoned') don't count.
  function headToHead(nameA, nameB) {
    const A = cleanName(nameA), B = cleanName(nameB);
    const count = (rows, source) => {
      const out = { a: 0, b: 0, empates: 0, total: 0, source };
      const seen = Object.create(null);
      for (const r of rows) {
        if (!r || seen[r.gid] || r.reason === 'abandoned' || r.rejeitada) continue;
        const wA = r.white_name === A && r.black_name === B;
        const wB = r.white_name === B && r.black_name === A;
        if (!wA && !wB) continue;
        seen[r.gid] = true;
        if (r.winner == null) out.empates++;
        else if ((r.winner === 'w') === wA) out.a++;
        else out.b++;
      }
      out.total = out.a + out.b + out.empates;
      return out;
    };
    if (A === '?' || B === '?' || A === B) return Promise.resolve({ a: 0, b: 0, empates: 0, total: 0, source: 'none' });
    const filter = '(and(white_name.eq.' + pgValue(A) + ',black_name.eq.' + pgValue(B) + '),' +
      'and(white_name.eq.' + pgValue(B) + ',black_name.eq.' + pgValue(A) + '))';
    const q = 'select=gid,white_name,black_name,winner,reason,ended_at&or=' + encodeURIComponent(filter) +
      '&order=ended_at.desc&limit=' + H2H_MAX;
    const fromServer = configured() && fetcher()
      ? request('GET', q).then((res) => {
        if (res.status !== 200 || !Array.isArray(res.body)) throw new Error(errText(res));
        return res.body;
      })
      : Promise.reject(new Error('offline'));
    return fromServer.then((rows) => {
      const seen = Object.create(null);
      for (const r of rows) if (r && typeof r.gid === 'string') seen[r.gid] = true;
      return count(rows.concat(localExtras(seen)), 'server');
    }, () => count(localExtras(Object.create(null)), 'cache'));
  }

  function status() {
    return {
      fila: readList(QUEUE_KEY).length,
      cache: readList(CACHE_KEY).length,
      enviando: !!flushing,
      falhas: stat.failures,
      erro: stat.lastError,
      ultimaTentativa: stat.lastTryAt,
      ultimoOk: stat.lastOkAt,
      enviadas: stat.sent,
      recusadas: stat.rejected
    };
  }

  // Back online: send what is waiting.
  try {
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('online', () => { const p = flush(); if (p && p.catch) p.catch(() => {}); });
    }
  } catch (e) { /* no window events (tests) */ }

  ns.history = {
    record, remember, flush, list, headToHead, onChange, status,
    pending: () => readList(QUEUE_KEY),
    cached: () => readList(CACHE_KEY),
    normalize,
    RETRY_MS,
    fetch: null // tests may put a fake fetch(url, opts) here
  };
})();
