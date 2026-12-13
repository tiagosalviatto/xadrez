-- Xadrez 3D: histórico de partidas (placar).
--
-- Uma linha por partida terminada, gravada só pelo anfitrião (que tem o
-- registro oficial). gid é a chave: um reenvio da mesma partida não duplica.
-- A chave pública (publishable) pode inserir e ler; ninguém altera nem apaga.
--
-- Rodar uma vez no Supabase: SQL Editor > New query > colar > Run.
-- Pode rodar de novo sem problema (não apaga nada).

create table if not exists public.partidas (
  gid          text primary key check (char_length(gid) between 3 and 40),
  room         text check (char_length(room) <= 12),
  white_name   text not null check (char_length(white_name) between 1 and 16),
  black_name   text not null check (char_length(black_name) between 1 and 16),
  white_set    text check (char_length(white_set) <= 16),
  black_set    text check (char_length(black_set) <= 16),
  winner       text check (winner in ('w', 'b')),          -- null = empate
  reason       text not null check (reason in ('mate', 'stalemate', 'insufficient',
                 'threefold', 'fifty', 'resign', 'agreement', 'abandoned')),
  plies        int  not null check (plies between 0 and 2000),
  moves        text not null default '' check (char_length(moves) <= 12000), -- UCI separados por espaço
  started_at   timestamptz not null,
  ended_at     timestamptz not null,
  duration_s   int  not null check (duration_s between 0 and 864000),
  app_version  text check (char_length(app_version) <= 24),
  created_at   timestamptz not null default now()
);

create index if not exists partidas_ended_at_idx on public.partidas (ended_at desc);

alter table public.partidas enable row level security;

drop policy if exists "partidas: anon le" on public.partidas;
create policy "partidas: anon le"
  on public.partidas for select to anon using (true);

drop policy if exists "partidas: anon insere" on public.partidas;
create policy "partidas: anon insere"
  on public.partidas for insert to anon with check (true);

-- Sem policy de update/delete: ninguém altera nem apaga pela chave pública.
grant select, insert on public.partidas to anon;
