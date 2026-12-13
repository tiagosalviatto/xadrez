-- Xadrez 3D: the only table of the Supabase project.
--
-- The game itself uses only Realtime Broadcast (rooms), which does not count
-- as database activity. A Free-tier project without database activity for
-- about a week gets paused, and then every invite fails. This table exists
-- only so a scheduled GitHub Action (.github/workflows/keepalive.yml) can run
-- a real query against it every 3 days. It holds no game data.
--
-- Run once in the Supabase dashboard: SQL Editor > New query > paste > Run.

create table if not exists public.keepalive (
  id int primary key,
  touched_at timestamptz not null default now()
);

insert into public.keepalive (id) values (1)
on conflict (id) do nothing;

-- Row Level Security on: the anon key can only read, never write.
alter table public.keepalive enable row level security;

drop policy if exists "keepalive: anon can read" on public.keepalive;
create policy "keepalive: anon can read"
  on public.keepalive
  for select
  to anon
  using (true);

-- Explicit grant: newer projects may not grant table access to anon by default.
grant select on public.keepalive to anon;
