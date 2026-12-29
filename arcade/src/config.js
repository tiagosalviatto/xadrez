// Same Supabase project as the chess game (rooms only use Realtime Broadcast; the topic prefix keeps them apart).
// The key is the PUBLISHABLE one: public by design. Never put a secret / service_role key here.
export const URL_BASE = 'https://jhhmjpgkovmlginxxtlw.supabase.co';
export const CHAVE = 'sb_publishable_3S39L1tRACnQqmsZ7UOFyQ_5Cv-Mi7V';
export const VERSAO = '0.1-sala';
export const JOGOS = { arena: 45000 }; // ms per match; only what can really be played
