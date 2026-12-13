(function () {
  const ns = (window.Xadrez = window.Xadrez || {});

  // Supabase connection (Realtime Broadcast only: the rooms).
  // The xadrez's own Supabase project (not the axis-invaders one), created
  // 2026-12-12. The key is the PUBLISHABLE key (sb_publishable_...): legacy
  // anon keys (JWT "eyJ...") are retired in early 2027. It is not a JWT, so
  // net.js sends it only as the socket's apikey, never as access_token.
  // Public by design (it ships in every client); NEVER put a secret /
  // service_role key here. With supabaseUrl empty, the room screen shows
  // "SUPABASE NÃO CONFIGURADO" and the rest still works.
  ns.config = {
    supabaseUrl: 'https://jhhmjpgkovmlginxxtlw.supabase.co',
    supabaseAnonKey: 'sb_publishable_3S39L1tRACnQqmsZ7UOFyQ_5Cv-Mi7V',
    PROTO: 4,          // wire protocol: phones with a different PROTO don't pair (2 = F1 chess messages, 3 = F2 resume: hello/welcome carry gid+ply, 'abandon', start.t; 4 = F3 sets: lobby {set, ld}, start.sets {w, b})
    VERSION: '0.5-f4b'  // shown on the menu footer and in the diagnostics panel
  };
})();
