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
  //
  // F4c: "this phone's games" only. The table holds everybody's games (and
  // the automated tests'); list() and headToHead() used to read the latest
  // rows / every row with the two names, so a new phone showed strangers'
  // games and the score added up other pairs that used the same names. Now
  // the phone keeps the set of game ids it played ('xadrez-historico-meus':
  // {gid, room, c = my colour, w, b, t}, newest first, MINE_MAX), marked by
  // the UI when a game starts (mark()) and by record()/remember() at the end,
  // and the server is asked only for those (gid=in.(...), MINE_BATCH a
  // request). A row whose room differs from the one marked is someone else's
  // game with the same gid (gids are "<n>.<4 random chars>") and is dropped.
  // Games from before this version: once (MIGRATED_KEY), the upload queue,
  // what the guest remembered (local) or the database refused, and the
  // cached rows that have this phone's name in them become "mine" (the old
  // cache also holds strangers' rows read by the old list()).
  // The table itself stays readable by anyone holding the publishable key
  // (names, moves): RLS without login can't tell phones apart.

  const QUEUE_KEY = 'historico-fila';   // ns.store adds the 'xadrez-' prefix
  const CACHE_KEY = 'historico-cache';
  const RETRY_MS = 60 * 1000;           // after a failure, automatic tries wait this long
  const TIMEOUT_MS = 15000;
  const QUEUE_MAX = 300;
  const CACHE_MAX = 200;
  const H2H_MAX = 1000;                 // rows read for a head-to-head
  const MINE_KEY = 'historico-meus';    // F4c: the games this phone played
  const MIGRATED_KEY = 'historico-meus-v';
  const MINE_MAX = 1000;
  const MINE_BATCH = 60;                // gids per gid=in.(...) request (~600 chars of URL)
  const LIST_GIDS = 3;                  // list(limit) asks for the newest limit*LIST_GIDS gids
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

  // -- This phone's games (F4c) -------------------------------------------------------

  function readMine() {
    let v = null;
    if (ns.store && typeof ns.store.getJSON === 'function') v = ns.store.getJSON(MINE_KEY, null);
    else { try { v = JSON.parse(window.localStorage.getItem('xadrez-' + MINE_KEY) || 'null'); } catch (e) { v = null; } }
    return Array.isArray(v) ? v.filter(m => m && typeof m === 'object' && typeof m.gid === 'string' && m.gid) : [];
  }

  function writeMine(list) { writeList(MINE_KEY, list.slice(0, MINE_MAX)); }

  function myName() {
    try { return ns.store ? String(ns.store.name || '') : ''; } catch (e) { return ''; }
  }

  function sameName(a, b) { return !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase(); }

  // My colour in a row by this phone's name ('w' | 'b' | null when it is
  // not there or both players have it).
  function colorByName(w, b) {
    const me = myName();
    if (!me) return null;
    const iw = sameName(w, me), ib = sameName(b, me);
    return iw && !ib ? 'w' : ib && !iw ? 'b' : null;
  }

  // Marks a game as played here. info: {room, color ('w'|'b'), white_name,
  // black_name}; what is missing keeps what was there. Newest first.
  function mark(gid, info) {
    gid = typeof gid === 'string' ? gid.trim() : '';
    if (gid.length < 3 || gid.length > 40) return false;
    const i = info && typeof info === 'object' ? info : {};
    const list = readMine();
    const k = list.findIndex(m => m.gid === gid);
    const old = k >= 0 ? list[k] : null;
    // A new entry is dated now (game start), or by the game's end when it is
    // marked from a row (record/remember/migration): the migration marks
    // hundreds at once, and list() asks for the newest gids by this date.
    const t0 = Number(i.t) > 0 ? Number(i.t) : now();
    const m = Object.assign({ gid, t: t0 }, old || {});
    if (i.room) m.room = clip(i.room, 12);
    if (i.color === 'w' || i.color === 'b') m.c = i.color;
    if (i.white_name) m.w = cleanName(i.white_name);
    if (i.black_name) m.b = cleanName(i.black_name);
    if (!m.c && m.w && m.b) { const c = colorByName(m.w, m.b); if (c) m.c = c; }
    if (old && JSON.stringify(old) === JSON.stringify(m)) return true;
    if (k >= 0) list.splice(k, 1);
    list.unshift(m);
    list.sort((a, b) => (b.t || 0) - (a.t || 0));
    writeMine(list);
    return true;
  }

  function markRow(row) {
    const v = row.ended_at || row.started_at || '';
    const t = typeof v === 'number' ? v : Date.parse(String(v));
    return mark(row.gid, { room: row.room, white_name: row.white_name, black_name: row.black_name, t: t > 0 ? t : 0 });
  }

  // Once: the games of the versions before this one (see the top).
  function migrate() {
    const st = ns.store;
    const done = st && typeof st.get === 'function' ? st.get(MIGRATED_KEY, null) : null;
    if (done) return;
    try {
      for (const r of readList(QUEUE_KEY)) markRow(r);
      for (const r of readList(CACHE_KEY)) {
        if (r.local || r.rejeitada || colorByName(r.white_name, r.black_name)) markRow(r);
      }
    } catch (e) { console.error(e); }
    if (st && typeof st.set === 'function') st.set(MIGRATED_KEY, '1');
  }

  function mineMap() {
    migrate();
    const map = Object.create(null);
    for (const m of readMine()) if (!map[m.gid]) map[m.gid] = m;
    return map;
  }

  // Is this row one of my games? (same gid; same room when both are known)
  function isMine(map, r) {
    const m = r && map[r.gid];
    if (!m) return false;
    return !(m.room && r.room && m.room !== r.room);
  }

  // My colour in a game: the one marked, else by this phone's name, else null.
  function colorIn(map, r) {
    if (!r || typeof r.gid !== 'string') return null;
    const m = isMine(map, r) ? map[r.gid] : null;
    if (m && (m.c === 'w' || m.c === 'b')) return m.c;
    return m ? colorByName(r.white_name, r.black_name) : null;
  }
  function colorOf(r) { return colorIn(mineMap(), r); }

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
    markRow(row);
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
    markRow(row);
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

  // Rows of the cache not on the server yet (remember()) and the queue; F4c:
  // only this phone's games (map = mineMap()).
  function localExtras(serverGids, map) {
    const out = [];
    for (const r of readList(QUEUE_KEY)) if (!serverGids[r.gid]) out.push(Object.assign({}, r, { pendente: true }));
    for (const r of readList(CACHE_KEY)) {
      if (serverGids[r.gid] || out.some(x => x.gid === r.gid) || !isMine(map, r)) continue;
      out.push(r.local ? Object.assign({}, r, { pendente: true }) : Object.assign({}, r));
    }
    return out;
  }

  // PostgREST value, double-quoted (names may hold , . ( ) or quotes).
  function pgValue(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }

  // Rows of these gids from the server, MINE_BATCH gids a request (in
  // parallel), only those that are mine (isMine). Rejects on any failure.
  function serverRows(cols, gids, map) {
    if (!configured()) return Promise.reject(new Error('supabase não configurado'));
    if (!fetcher()) return Promise.reject(new Error('sem fetch'));
    const batches = [];
    for (let i = 0; i < gids.length; i += MINE_BATCH) batches.push(gids.slice(i, i + MINE_BATCH));
    return Promise.all(batches.map((b) => {
      const q = 'select=' + cols + '&gid=in.' + encodeURIComponent('(' + b.map(pgValue).join(',') + ')') +
        '&order=ended_at.desc&limit=' + b.length;
      return request('GET', q).then((res) => {
        if (res.status !== 200 || !Array.isArray(res.body)) throw new Error(errText(res));
        return res.body;
      });
    })).then((parts) => {
      const out = [];
      for (const p of parts) for (const r of p) if (r && typeof r.gid === 'string' && isMine(map, r)) out.push(r);
      return out;
    });
  }

  // My games, newest first (F4c: only gids this phone played). Promise of an
  // array; the array also says where it came from: .source = 'server' |
  // 'cache' (.offline = true, .error) | 'none' (no game marked here: nothing
  // to ask). .mine = how many games this phone has marked.
  function list(opts) {
    let limit = opts && Number.isInteger(opts.limit) ? opts.limit : 30;
    limit = Math.max(1, Math.min(200, limit));
    const map = mineMap();
    const mine = readMine();
    const gids = mine.slice(0, Math.min(MINE_MAX, limit * LIST_GIDS)).map(m => m.gid);
    const done = (rows, source, extra) => {
      rows.sort(byEndedDesc);
      const res = rows.slice(0, limit);
      // F4c: my colour in each game (the UI colours the result by it).
      for (const r of res) { const c = colorIn(map, r); if (c) r.minha = c; }
      res.source = source;
      res.offline = source === 'cache';
      res.mine = mine.length;
      if (extra) Object.assign(res, extra);
      return res;
    };
    if (!gids.length) return Promise.resolve(done(localExtras(Object.create(null), map), 'none'));
    return serverRows(COLS, gids, map).then((rows) => {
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
      return done(clean.concat(localExtras(seen, map).filter(r => r.pendente)), 'server');
    }, (e) => done(localExtras(Object.create(null), map), 'cache', { error: String((e && e.message) || e) }));
  }

  // Score between two names: Promise of { a, b, empates, total, source }
  // (a = wins of nameA). Games ended without result ('abandoned') don't count.
  // F4c: only games this phone played (and, of those, the ones between these
  // two names); the server is asked only for those gids.
  function headToHead(nameA, nameB) {
    const A = cleanName(nameA), B = cleanName(nameB);
    const map = mineMap();
    const count = (rows, source) => {
      const out = { a: 0, b: 0, empates: 0, total: 0, source };
      const seen = Object.create(null);
      for (const r of rows) {
        if (!r || seen[r.gid] || r.reason === 'abandoned' || r.rejeitada || !isMine(map, r)) continue;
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
    // The marked games of this pair (names unknown = maybe).
    const pair = (m) => !m.w || !m.b || (m.w === A && m.b === B) || (m.w === B && m.b === A);
    const gids = readMine().filter(pair).slice(0, H2H_MAX).map(m => m.gid);
    if (!gids.length) return Promise.resolve(count(localExtras(Object.create(null), map), 'none'));
    return serverRows('gid,room,white_name,black_name,winner,reason,ended_at', gids, map).then((rows) => {
      const seen = Object.create(null);
      for (const r of rows) seen[r.gid] = true;
      return count(rows.concat(localExtras(seen, map)), 'server');
    }, () => count(localExtras(Object.create(null), map), 'cache'));
  }

  function status() {
    return {
      fila: readList(QUEUE_KEY).length,
      cache: readList(CACHE_KEY).length,
      meus: readMine().length,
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
    mark, colorOf,
    mine: () => { migrate(); return readMine(); },
    pending: () => readList(QUEUE_KEY),
    cached: () => readList(CACHE_KEY),
    normalize,
    RETRY_MS,
    fetch: null // tests may put a fake fetch(url, opts) here
  };
})();
