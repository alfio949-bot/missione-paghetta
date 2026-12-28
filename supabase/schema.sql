-- ============================================================
--  Missione Paghetta · Schema Supabase
--  Incolla tutto questo file nell'SQL Editor di Supabase e premi RUN.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. Tabelle
-- ------------------------------------------------------------
create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  parent_user_id uuid not null references auth.users(id) on delete cascade,
  family_name text not null default 'La mia famiglia',
  family_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_at timestamptz not null default now()
);

create table if not exists public.children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  nickname text not null,
  pin_code text not null check (pin_code ~ '^[0-9]{4}$'),
  avatar_emoji text not null default '🦊',
  coins_balance integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  child_id uuid references public.children(id) on delete cascade,
  title text not null,
  emoji text not null default '⭐',
  coins_reward integer not null default 10 check (coins_reward >= 0),
  frequency text not null default 'one_time' check (frequency in ('daily','one_time')),
  status text not null default 'todo' check (status in ('todo','pending_approval','completed')),
  created_at timestamptz not null default now()
);

create table if not exists public.rewards (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  emoji text not null default '🎁',
  coins_cost integer not null default 50 check (coins_cost >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.redemptions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  reward_id uuid references public.rewards(id) on delete set null,
  reward_title text not null,
  coins_spent integer not null default 0,
  status text not null default 'pending_delivery' check (status in ('pending_delivery','delivered')),
  redeemed_at timestamptz not null default now()
);

-- Sessioni dei bambini (nessuna email): il token viene creato dalla funzione child_login
create table if not exists public.child_sessions (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 days'
);

create index if not exists families_parent_idx on public.families(parent_user_id);
create index if not exists children_family_idx on public.children(family_id);
create index if not exists missions_family_idx on public.missions(family_id);
create index if not exists rewards_family_idx on public.rewards(family_id);
create index if not exists redemptions_family_idx on public.redemptions(family_id);
create index if not exists sessions_token_idx on public.child_sessions(token);

-- ------------------------------------------------------------
-- 2. Row Level Security
-- ------------------------------------------------------------
alter table public.families       enable row level security;
alter table public.children       enable row level security;
alter table public.missions       enable row level security;
alter table public.rewards        enable row level security;
alter table public.redemptions    enable row level security;
alter table public.child_sessions enable row level security;

-- Famiglie dell'utente collegato (security definer: evita la ricorsione delle policy)
create or replace function public.my_family_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.families where parent_user_id = auth.uid();
$$;

drop policy if exists families_owner on public.families;
create policy families_owner on public.families
  for all to authenticated
  using (parent_user_id = auth.uid())
  with check (parent_user_id = auth.uid());

drop policy if exists children_owner on public.children;
create policy children_owner on public.children
  for all to authenticated
  using (family_id in (select public.my_family_ids()))
  with check (family_id in (select public.my_family_ids()));

drop policy if exists missions_owner on public.missions;
create policy missions_owner on public.missions
  for all to authenticated
  using (family_id in (select public.my_family_ids()))
  with check (family_id in (select public.my_family_ids()));

drop policy if exists rewards_owner on public.rewards;
create policy rewards_owner on public.rewards
  for all to authenticated
  using (family_id in (select public.my_family_ids()))
  with check (family_id in (select public.my_family_ids()));

drop policy if exists redemptions_owner on public.redemptions;
create policy redemptions_owner on public.redemptions
  for all to authenticated
  using (family_id in (select public.my_family_ids()))
  with check (family_id in (select public.my_family_ids()));

-- child_sessions: nessuna policy = nessun accesso diretto.
-- Si usa solo tramite le funzioni security definer qui sotto.

-- ------------------------------------------------------------
-- 3. Funzioni per il genitore
-- ------------------------------------------------------------

-- Crea la famiglia al primo accesso e la riempie con esempi pronti da provare
create or replace function public.bootstrap_family(p_family_name text default 'La mia famiglia')
returns json language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  fam public.families;
begin
  if uid is null then return json_build_object('ok', false, 'error', 'Devi accedere'); end if;
  select * into fam from public.families where parent_user_id = uid limit 1;
  if fam.id is null then
    insert into public.families(parent_user_id, family_name)
      values (uid, coalesce(nullif(trim(p_family_name), ''), 'La mia famiglia'))
      returning * into fam;
    insert into public.missions(family_id, title, emoji, coins_reward, frequency) values
      (fam.id, 'Rifare il letto', '🛏️', 10, 'daily'),
      (fam.id, 'Finire i compiti', '📚', 20, 'daily'),
      (fam.id, 'Mettere in ordine i giochi', '🧸', 15, 'daily');
    insert into public.rewards(family_id, title, emoji, coins_cost) values
      (fam.id, '30 min extra di videogiochi', '🎮', 50),
      (fam.id, 'Scegli la pizza del sabato', '🍕', 100);
  end if;
  return json_build_object('ok', true, 'family', row_to_json(fam));
end $$;

create or replace function public.parent_approve_mission(p_mission_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare m public.missions;
begin
  select * into m from public.missions
   where id = p_mission_id and family_id in (select public.my_family_ids())
   for update;
  if m.id is null then return json_build_object('ok', false, 'error', 'Missione non trovata'); end if;
  if m.status <> 'pending_approval' then return json_build_object('ok', false, 'error', 'La missione non è in attesa'); end if;
  update public.missions set status = 'completed' where id = m.id;
  if m.child_id is not null then
    update public.children set coins_balance = coins_balance + m.coins_reward where id = m.child_id;
  else
    update public.children set coins_balance = coins_balance + m.coins_reward where family_id = m.family_id;
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.parent_reject_mission(p_mission_id uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  update public.missions set status = 'todo'
   where id = p_mission_id
     and family_id in (select public.my_family_ids())
     and status = 'pending_approval';
  if not found then return json_build_object('ok', false, 'error', 'Missione non trovata'); end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.parent_reset_daily()
returns json language plpgsql security definer set search_path = public as $$
declare quanti integer;
begin
  update public.missions set status = 'todo'
   where frequency = 'daily' and family_id in (select public.my_family_ids());
  get diagnostics quanti = row_count;
  return json_build_object('ok', true, 'reset', quanti);
end $$;

-- ------------------------------------------------------------
-- 4. Funzioni per il bambino (senza email, con token di sessione)
-- ------------------------------------------------------------

create or replace function public.child_login(p_family_code text, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare
  fam public.families;
  bamb public.children;
  quanti integer;
  tok uuid;
begin
  select * into fam from public.families where upper(family_code) = upper(trim(coalesce(p_family_code, '')));
  if fam.id is null then return json_build_object('ok', false, 'error', 'Codice famiglia non trovato'); end if;
  select count(*) into quanti from public.children where family_id = fam.id and pin_code = trim(coalesce(p_pin, ''));
  if quanti = 0 then return json_build_object('ok', false, 'error', 'PIN non valido'); end if;
  if quanti > 1 then return json_build_object('ok', false, 'error', 'Questo PIN è usato da più bambini: chiedi a mamma o papà di cambiarlo'); end if;
  select * into bamb from public.children where family_id = fam.id and pin_code = trim(p_pin);
  insert into public.child_sessions(child_id, family_id) values (bamb.id, fam.id) returning token into tok;
  return json_build_object('ok', true, 'token', tok, 'family_code', fam.family_code, 'family_name', fam.family_name,
    'child', json_build_object('id', bamb.id, 'nickname', bamb.nickname, 'avatar_emoji', bamb.avatar_emoji, 'coins_balance', bamb.coins_balance));
end $$;

create or replace function public.child_state(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  s public.child_sessions;
  c public.children;
  ms json;
  rw json;
  rd json;
begin
  select * into s from public.child_sessions where token = p_token and expires_at > now();
  if s.id is null then return json_build_object('ok', false, 'error', 'Sessione scaduta'); end if;
  select * into c from public.children where id = s.child_id;
  if c.id is null then return json_build_object('ok', false, 'error', 'Profilo non trovato'); end if;
  select coalesce(json_agg(x order by x.created_at), '[]'::json) into ms from (
    select id, title, emoji, coins_reward, frequency, status, child_id, created_at
      from public.missions
     where family_id = s.family_id and (child_id is null or child_id = s.child_id)
  ) x;
  select coalesce(json_agg(y order by y.coins_cost), '[]'::json) into rw from (
    select id, title, emoji, coins_cost from public.rewards
     where family_id = s.family_id and is_active
  ) y;
  select coalesce(json_agg(z order by z.redeemed_at desc), '[]'::json) into rd from (
    select id, reward_title, coins_spent, status, redeemed_at from public.redemptions
     where child_id = s.child_id order by redeemed_at desc limit 20
  ) z;
  return json_build_object('ok', true,
    'child', json_build_object('id', c.id, 'nickname', c.nickname, 'avatar_emoji', c.avatar_emoji, 'coins_balance', c.coins_balance),
    'missions', ms, 'rewards', rw, 'redemptions', rd);
end $$;

create or replace function public.child_complete_mission(p_token uuid, p_mission_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare s public.child_sessions;
begin
  select * into s from public.child_sessions where token = p_token and expires_at > now();
  if s.id is null then return json_build_object('ok', false, 'error', 'Sessione scaduta'); end if;
  update public.missions set status = 'pending_approval'
   where id = p_mission_id and family_id = s.family_id
     and (child_id is null or child_id = s.child_id)
     and status = 'todo';
  if not found then return json_build_object('ok', false, 'error', 'Missione non disponibile'); end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.child_redeem(p_token uuid, p_reward_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  s public.child_sessions;
  c public.children;
  r public.rewards;
  saldo integer;
begin
  select * into s from public.child_sessions where token = p_token and expires_at > now();
  if s.id is null then return json_build_object('ok', false, 'error', 'Sessione scaduta'); end if;
  select * into r from public.rewards where id = p_reward_id and family_id = s.family_id and is_active;
  if r.id is null then return json_build_object('ok', false, 'error', 'Premio non disponibile'); end if;
  select * into c from public.children where id = s.child_id for update;
  if c.coins_balance < r.coins_cost then return json_build_object('ok', false, 'error', 'Monete insufficienti'); end if;
  saldo := c.coins_balance - r.coins_cost;
  update public.children set coins_balance = saldo where id = c.id;
  insert into public.redemptions(family_id, child_id, reward_id, reward_title, coins_spent, status)
    values (s.family_id, c.id, r.id, r.title, r.coins_cost, 'pending_delivery');
  return json_build_object('ok', true, 'coins_balance', saldo);
end $$;

create or replace function public.child_logout(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
begin
  delete from public.child_sessions where token = p_token;
  return json_build_object('ok', true);
end $$;

-- ------------------------------------------------------------
-- 5. Permessi di esecuzione
-- ------------------------------------------------------------
grant execute on function public.bootstrap_family(text)              to authenticated;
grant execute on function public.parent_approve_mission(uuid)        to authenticated;
grant execute on function public.parent_reject_mission(uuid)         to authenticated;
grant execute on function public.parent_reset_daily()                to authenticated;
grant execute on function public.my_family_ids()                     to authenticated;

grant execute on function public.child_login(text, text)             to anon, authenticated;
grant execute on function public.child_state(uuid)                   to anon, authenticated;
grant execute on function public.child_complete_mission(uuid, uuid)  to anon, authenticated;
grant execute on function public.child_redeem(uuid, uuid)            to anon, authenticated;
grant execute on function public.child_logout(uuid)                  to anon, authenticated;
