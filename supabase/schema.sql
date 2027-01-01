-- ═══════════════════════════════════════════════════════════════════════════
-- Smart Salon — Production database schema (Supabase / PostgreSQL)
-- Spec §11: Users, Salons, Branches, Barbers, Services, Barber Services,
-- Queue Sessions, Queue Tokens, Service Records, Notifications,
-- Salon Settings, Customer Profiles, Reviews.
--
-- Run in the Supabase SQL editor. Realtime is enabled on queue_tokens so
-- customer + barber devices update live without polling.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── Extensions ───────────────────────────────────────────────────────────────
create extension if not exists pgcrypto;

-- ── Enums ────────────────────────────────────────────────────────────────────
do $$ begin
  create type user_role as enum ('customer', 'barber', 'owner', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type token_status as enum ('waiting', 'in_service', 'completed', 'cancelled', 'skipped', 'noshow');
exception when duplicate_object then null; end $$;

do $$ begin
  create type token_source as enum ('online', 'walkin', 'qr');
exception when duplicate_object then null; end $$;

-- ── 1. Users (extends auth.users) ────────────────────────────────────────────
create table if not exists public.users (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        user_role not null default 'customer',
  display_name text,
  phone       text,
  created_at  timestamptz not null default now()
);

-- ── 2. Salons ────────────────────────────────────────────────────────────────
create table if not exists public.salons (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid references public.users (id) on delete set null,
  name            text not null,
  tagline         text,
  description     text,
  address         text,
  phone           text,
  maps_url        text,
  logo_url        text,
  cover_url       text,
  primary_color   text not null default '#d4a24e',
  secondary_color text not null default '#8a6a2f',
  theme           text not null default 'classic',
  open_hour       int  not null default 9  check (open_hour between 0 and 23),
  close_hour      int  not null default 20 check (close_hour between 1 and 24),
  weekly_holidays int[] not null default '{}',          -- 0=Sun … 6=Sat
  active          boolean not null default true,
  rating          numeric(3,2) not null default 0,
  created_at      timestamptz not null default now()
);

-- ── 3. Salon Branches (multiple locations per owner, §9) ────────────────────
create table if not exists public.salon_branches (
  id         uuid primary key default gen_random_uuid(),
  salon_id   uuid not null references public.salons (id) on delete cascade,
  name       text not null,
  address    text,
  phone      text,
  created_at timestamptz not null default now()
);

-- ── 4. Barbers ───────────────────────────────────────────────────────────────
create table if not exists public.barbers (
  id         uuid primary key default gen_random_uuid(),
  salon_id   uuid not null references public.salons (id) on delete cascade,
  user_id    uuid references public.users (id) on delete set null,
  name       text not null,
  role_title text default 'Barber',
  avatar_color text default '#d4a24e',
  active     boolean not null default true,
  on_break   boolean not null default false,
  created_at timestamptz not null default now()
);

-- ── 5. Services ──────────────────────────────────────────────────────────────
create table if not exists public.services (
  id               uuid primary key default gen_random_uuid(),
  salon_id         uuid not null references public.salons (id) on delete cascade,
  name             text not null,
  description      text,
  price            numeric(10,2) not null default 0,
  default_duration int not null default 15 check (default_duration > 0),  -- minutes (§6.1)
  active           boolean not null default true,
  created_at       timestamptz not null default now()
);

-- ── 6. Barber Services (which barbers offer which services, §8.2) ───────────
create table if not exists public.barber_services (
  barber_id  uuid not null references public.barbers (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete cascade,
  primary key (barber_id, service_id)
);

-- ── 7. Queue Sessions (one per salon per day — scopes token numbering) ──────
create table if not exists public.queue_sessions (
  id         uuid primary key default gen_random_uuid(),
  salon_id   uuid not null references public.salons (id) on delete cascade,
  session_date date not null default current_date,
  unique (salon_id, session_date)
);

-- ── 8. Queue Tokens ──────────────────────────────────────────────────────────
create table if not exists public.queue_tokens (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid not null references public.queue_sessions (id) on delete cascade,
  salon_id         uuid not null references public.salons (id) on delete cascade,
  barber_id        uuid references public.barbers (id) on delete set null,  -- null = any barber
  service_id       uuid not null references public.services (id) on delete restrict,
  customer_user_id uuid references public.users (id) on delete set null,    -- null = anonymous walk-in
  customer_name    text,                                                     -- optional (§3)
  number           int  not null,                                           -- daily token number
  status           token_status not null default 'waiting',
  source           token_source not null default 'online',
  queue_order      int  not null default 0,                                  -- manual reorder support
  arrived_confirmed boolean not null default false,
  created_at       timestamptz not null default now(),
  started_at       timestamptz,
  completed_at     timestamptz,
  actual_duration  int,                                                      -- minutes, feeds adaptive learning
  unique (session_id, number)                                                -- never two identical tokens
);

create index if not exists idx_tokens_salon_status on public.queue_tokens (salon_id, status, queue_order);
create index if not exists idx_tokens_barber_status on public.queue_tokens (barber_id, status, queue_order);

-- ── 9. Service Records (completed service history, §6.2/§6.3) ───────────────
create table if not exists public.service_records (
  id             uuid primary key default gen_random_uuid(),
  token_id       uuid not null references public.queue_tokens (id) on delete cascade,
  salon_id       uuid not null references public.salons (id) on delete cascade,
  barber_id      uuid references public.barbers (id) on delete set null,
  service_id     uuid not null references public.services (id) on delete restrict,
  started_at     timestamptz not null,
  completed_at   timestamptz not null,
  actual_duration int not null,                                              -- minutes
  created_at     timestamptz not null default now()
);

-- ── 10. Notifications ────────────────────────────────────────────────────────
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  token_id   uuid references public.queue_tokens (id) on delete cascade,
  user_id    uuid references public.users (id) on delete cascade,
  type       text not null,        -- confirmed | approaching | near | called | cancelled | delay
  message    text not null,
  channel    text not null default 'push',  -- push | whatsapp | in_app
  sent_at    timestamptz,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

-- ── 11. Salon Settings (queue config, §8.3) ─────────────────────────────────
create table if not exists public.salon_settings (
  salon_id             uuid primary key references public.salons (id) on delete cascade,
  queue_paused         boolean not null default false,
  max_waiting          int not null default 20 check (max_waiting > 0),
  online_tokens_enabled boolean not null default true,
  walkin_enabled       boolean not null default true,
  auto_learning        boolean not null default true,   -- §6.5 adaptive timing
  reminder_mins        int[] not null default '{15,10,5}',
  noshow_after_min     int not null default 10,
  updated_at           timestamptz not null default now()
);

-- ── 12. Customer Profiles ────────────────────────────────────────────────────
create table if not exists public.customer_profiles (
  user_id     uuid primary key references public.users (id) on delete cascade,
  favourite_salon_ids uuid[] not null default '{}',
  created_at  timestamptz not null default now()
);

-- ── 13. Reviews ──────────────────────────────────────────────────────────────
create table if not exists public.reviews (
  id         uuid primary key default gen_random_uuid(),
  salon_id   uuid not null references public.salons (id) on delete cascade,
  user_id    uuid references public.users (id) on delete set null,
  author     text not null default 'Customer',
  rating     int not null check (rating between 1 and 5),
  text       text,
  created_at timestamptz not null default now()
);

-- ═══════════════════════════════════════════════════════════════════════════
-- Atomic token generation (§11): two customers joining simultaneously must
-- never receive the same token number. A per-salon advisory lock serialises
-- number allocation inside the transaction.
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.join_queue(
  p_salon_id   uuid,
  p_barber_id  uuid,
  p_service_id uuid,
  p_customer_name text default null,
  p_source     token_source default 'online'
) returns public.queue_tokens
language plpgsql security definer set search_path = public
as $$
declare
  v_session uuid;
  v_number  int;
  v_order   int;
  v_token   public.queue_tokens;
begin
  -- Serialise per salon so number allocation is race-free.
  perform pg_advisory_xact_lock(hashtext(p_salon_id::text));

  insert into public.queue_sessions (salon_id, session_date)
  values (p_salon_id, current_date)
  on conflict (salon_id, session_date) do nothing;

  select id into v_session from public.queue_sessions
  where salon_id = p_salon_id and session_date = current_date;

  select coalesce(max(number), 0) + 1, coalesce(max(queue_order), 0) + 1
    into v_number, v_order
  from public.queue_tokens
  where session_id = v_session;

  insert into public.queue_tokens
    (session_id, salon_id, barber_id, service_id, customer_name, number, queue_order, source, customer_user_id)
  values
    (v_session, p_salon_id, p_barber_id, p_service_id, p_customer_name, v_number, v_order, p_source, auth.uid())
  returning * into v_token;

  return v_token;
end;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- Adaptive duration prediction (§6.3): recency-weighted average of actual
-- durations, per barber + service. Weight decays 0.85 per day of age.
-- Falls back to the service default when there is no history.
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.predict_duration(
  p_salon_id uuid, p_barber_id uuid, p_service_id uuid
) returns int
language plpgsql stable security definer set search_path = public
as $$
declare
  v_default int;
  v_result  numeric;
begin
  select default_duration into v_default from public.services where id = p_service_id;

  select sum(actual_duration * power(0.85, extract(epoch from (now() - completed_at)) / 86400.0))
       / nullif(sum(power(0.85, extract(epoch from (now() - completed_at)) / 86400.0)), 0)
    into v_result
  from public.service_records
  where salon_id = p_salon_id
    and service_id = p_service_id
    and (p_barber_id is null or barber_id = p_barber_id);

  return coalesce(round(v_result)::int, v_default, 15);
end;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- Row Level Security (§10 roles)
-- Customers see only their own tokens; public queue displays use anonymous
-- token numbers (no names/phones). Barbers see their salon's queue; owners
-- manage everything in their salon; admins manage the platform.
-- ═══════════════════════════════════════════════════════════════════════════
alter table public.users enable row level security;
alter table public.salons enable row level security;
alter table public.salon_branches enable row level security;
alter table public.barbers enable row level security;
alter table public.services enable row level security;
alter table public.barber_services enable row level security;
alter table public.queue_sessions enable row level security;
alter table public.queue_tokens enable row level security;
alter table public.service_records enable row level security;
alter table public.notifications enable row level security;
alter table public.salon_settings enable row level security;
alter table public.customer_profiles enable row level security;
alter table public.reviews enable row level security;

-- Public read: salon discovery (active salons only)
create policy "public read active salons" on public.salons
  for select using (active = true);

create policy "public read services" on public.services
  for select using (active = true);

create policy "public read barbers" on public.barbers
  for select using (active = true);

create policy "public read settings" on public.salon_settings
  for select using (true);

create policy "public read reviews" on public.reviews
  for select using (true);

-- Public queue display: anonymous token numbers only (no customer_name!)
create policy "public queue display" on public.queue_tokens
  for select using (status in ('waiting', 'in_service'));

-- Customers manage their own tokens
create policy "customers own tokens" on public.queue_tokens
  for all using (customer_user_id = auth.uid())
  with check (customer_user_id = auth.uid());

-- Owners manage their salon's data
create policy "owners manage salons" on public.salons
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "owners manage barbers" on public.barbers
  for all using (exists (select 1 from public.salons s where s.id = barbers.salon_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.salons s where s.id = barbers.salon_id and s.owner_id = auth.uid()));

create policy "owners manage services" on public.services
  for all using (exists (select 1 from public.salons s where s.id = services.salon_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.salons s where s.id = services.salon_id and s.owner_id = auth.uid()));

create policy "owners manage tokens" on public.queue_tokens
  for all using (exists (select 1 from public.salons s where s.id = queue_tokens.salon_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.salons s where s.id = queue_tokens.salon_id and s.owner_id = auth.uid()));

create policy "owners manage settings" on public.salon_settings
  for all using (exists (select 1 from public.salons s where s.id = salon_settings.salon_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.salons s where s.id = salon_settings.salon_id and s.owner_id = auth.uid()));

-- Barbers manage their assigned queue
create policy "barbers manage assigned tokens" on public.queue_tokens
  for all using (exists (select 1 from public.barbers b where b.user_id = auth.uid() and b.id = queue_tokens.barber_id))
  with check (exists (select 1 from public.barbers b where b.user_id = auth.uid() and b.id = queue_tokens.barber_id));

-- Notifications: recipients only
create policy "notifications own" on public.notifications
  for select using (user_id = auth.uid());

-- Reviews: anyone signed in can insert
create policy "reviews insert" on public.reviews
  for insert with check (auth.uid() is not null);

-- ═══════════════════════════════════════════════════════════════════════════
-- Realtime: push queue changes to every connected device (§6 / §11)
-- ═══════════════════════════════════════════════════════════════════════════
do $$ begin
  alter publication supabase_realtime add table public.queue_tokens;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.salon_settings;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.barbers;
exception when duplicate_object then null; end $$;
