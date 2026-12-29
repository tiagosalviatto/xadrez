-- Arcade (Inflados): results and scoreboard.
--
-- Rodar uma vez no Supabase: SQL Editor > New query > colar > Run. Pode rodar de novo sem problema (não apaga nada).
--
-- É um placar entre amigos, não uma competição: sem login, quem está na sala conseguiria mandar um resultado falso.
-- A tabela é fechada: a chave pública não lê nem escreve nela. Só existem duas portas, as funções abaixo.
-- arcade_placar só responde sobre quem já se conhece: é preciso saber os ids (aleatórios) das pessoas.

create table if not exists public.arcade_partidas (
  k          text primary key check (char_length(k) between 4 and 24),
  jogo       text not null check (jogo ~ '^[a-z]{3,16}$'),
  sala       text not null check (sala ~ '^[A-HJKMNP-Z2-9]{6}$'),
  versao     text check (char_length(versao) <= 24),
  criada_em  timestamptz not null default now()
);
create table if not exists public.arcade_pontos (
  k        text not null references public.arcade_partidas (k) on delete cascade,
  id       text not null check (char_length(id) between 6 and 16),
  nome     text not null check (char_length(nome) between 1 and 12),
  mascote  text not null check (mascote in ('bolota', 'faisca', 'onda', 'broto')),
  pontos   int  not null check (pontos between -100000 and 1000000),
  venceu   boolean not null,
  primary key (k, id)
);
create index if not exists arcade_pontos_id_idx on public.arcade_pontos (id);

alter table public.arcade_partidas enable row level security;
alter table public.arcade_pontos enable row level security;
revoke all on public.arcade_partidas, public.arcade_pontos from anon, authenticated;

-- One finished match: {k, g, sala, v, j: [{i, n, w, p}]}. Sending it twice changes nothing.
create or replace function public.arcade_gravar(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare topo int; qtd int; novas int;
begin
  if jsonb_typeof(p -> 'j') is distinct from 'array' then raise exception 'jogadores' using errcode = '22023'; end if;
  qtd := jsonb_array_length(p -> 'j');
  if qtd < 2 or qtd > 4 then raise exception 'jogadores' using errcode = '22023'; end if;
  insert into public.arcade_partidas (k, jogo, sala, versao) values (p ->> 'k', p ->> 'g', p ->> 'sala', p ->> 'v') on conflict (k) do nothing;
  get diagnostics novas = row_count;
  if novas = 0 then return; end if;
  select max((x ->> 'p')::int) into topo from jsonb_array_elements(p -> 'j') x;
  insert into public.arcade_pontos (k, id, nome, mascote, pontos, venceu)
  select p ->> 'k', x ->> 'i', left(x ->> 'n', 12), x ->> 'w', (x ->> 'p')::int, (x ->> 'p')::int = topo from jsonb_array_elements(p -> 'j') x;
end $$;

-- Per game and person: wins, matches and record, only in matches where at least two of these ids played.
create or replace function public.arcade_placar(ids text[]) returns table (jogo text, id text, vitorias int, partidas int, recorde int)
language sql stable security definer set search_path = '' as $$
  with juntos as (
    select q.k from public.arcade_pontos q where q.id = any (ids[1:4]) group by q.k having count(*) >= 2
  )
  select m.jogo, q.id, (count(*) filter (where q.venceu))::int, count(*)::int, max(q.pontos)::int
  from juntos join public.arcade_pontos q on q.k = juntos.k join public.arcade_partidas m on m.k = q.k
  where q.id = any (ids[1:4]) group by m.jogo, q.id;
$$;

revoke all on function public.arcade_gravar(jsonb), public.arcade_placar(text[]) from public;
grant execute on function public.arcade_gravar(jsonb), public.arcade_placar(text[]) to anon;
