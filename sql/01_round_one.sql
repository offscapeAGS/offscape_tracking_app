-- ================== TABLES ==================
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text,
  credits    int not null default 10 check (credits >= 0),
  created_at timestamptz not null default now()
);

create table public.trips (
  id             uuid primary key default gen_random_uuid(),
  merchant_id    uuid not null references public.profiles(id) on delete cascade,
  rider_name     text not null check (char_length(rider_name) between 2 and 60),
  rider_phone    text not null check (rider_phone ~ '^\+?[0-9]{8,15}$'),
  order_ref      text check (char_length(order_ref) <= 40),
  drop_lat       double precision not null check (drop_lat between -90 and 90),
  drop_lng       double precision not null check (drop_lng between -180 and 180),
  drop_plus_code text,
  status         text not null default 'PENDING' check (status in ('PENDING','LIVE','DELIVERED')),
  write_token    uuid not null default gen_random_uuid() unique,   -- the RIDER link (can only write)
  read_token     uuid not null default gen_random_uuid() unique,   -- the CUSTOMER link (can only read)
  created_at     timestamptz not null default now(),
  started_at     timestamptz,
  delivered_at   timestamptz,
  expires_at     timestamptz not null default now() + interval '3 days'
);
create index on public.trips (merchant_id, created_at desc);

create table public.locations (
  id         bigint generated always as identity primary key,
  trip_id    uuid not null references public.trips(id) on delete cascade,
  lat        double precision not null,
  lng        double precision not null,
  speed      real,
  heading    real,
  created_at timestamptz not null default now()
);
create index on public.locations (trip_id, id desc);

-- ================== ROW LEVEL SECURITY ==================
alter table public.profiles  enable row level security;
alter table public.trips     enable row level security;
alter table public.locations enable row level security;

-- Merchants may only READ their own data. All writes go through the functions below.
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy trips_select_own on public.trips
  for select to authenticated using (merchant_id = auth.uid());
create policy locations_select_own on public.locations
  for select to authenticated
  using (exists (select 1 from public.trips t where t.id = trip_id and t.merchant_id = auth.uid()));

-- ================== HELPER ==================
create or replace function public.haversine_m(
  lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision
) returns double precision
language sql immutable as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  )))
$$;

-- ================== MERCHANT FUNCTIONS (signed in) ==================
create or replace function public.ensure_profile(p_name text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.profiles (id, full_name)
  values (auth.uid(), left(trim(coalesce(p_name, '')), 100))
  on conflict (id) do nothing;
end $$;

-- Creates a trip and uses one free trip credit, atomically (both happen or neither does)
create or replace function public.create_trip(
  p_rider_name text, p_rider_phone text, p_order_ref text,
  p_drop_lat double precision, p_drop_lng double precision, p_plus_code text
) returns table (out_trip_id uuid, out_write_token uuid, out_read_token uuid)
language plpgsql security definer set search_path = public as $$
declare v_phone text := regexp_replace(coalesce(p_rider_phone, ''), '[^0-9+]', '', 'g');
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;

  update public.profiles set credits = credits - 1
   where id = auth.uid() and credits > 0;
  if not found then raise exception 'No free trips left'; end if;

  return query
    insert into public.trips (merchant_id, rider_name, rider_phone, order_ref, drop_lat, drop_lng, drop_plus_code)
    values (auth.uid(), trim(p_rider_name), v_phone, nullif(trim(coalesce(p_order_ref, '')), ''),
            p_drop_lat, p_drop_lng, p_plus_code)
    returning trips.id, trips.write_token, trips.read_token;
end $$;

create or replace function public.get_dashboard_stats()
returns table (live_trips bigint, delivered_trips bigint, credits_left int)
language sql stable security definer set search_path = public as $$
  select
    (select count(*) from public.trips where merchant_id = auth.uid() and status = 'LIVE'),
    (select count(*) from public.trips where merchant_id = auth.uid() and status = 'DELIVERED'),
    (select credits from public.profiles where id = auth.uid())
$$;

-- ================== RIDER FUNCTIONS (no login, write token only) ==================
create or replace function public.get_trip_for_rider(p_write_token uuid)
returns table (id uuid, rider_name text, order_ref text, drop_lat double precision, drop_lng double precision, status text)
language sql stable security definer set search_path = public as $$
  select t.id, t.rider_name, t.order_ref, t.drop_lat, t.drop_lng, t.status
    from public.trips t
   where t.write_token = p_write_token
     and t.status <> 'DELIVERED'
     and t.expires_at > now()
$$;

-- Saves a GPS point. Rejects impossible jumps (spoof or glitch defence).
-- Returns 'ok' or 'ignored'. Raises an error if the link is dead.
create or replace function public.push_location(
  p_write_token uuid, p_lat double precision, p_lng double precision,
  p_speed real default null, p_heading real default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  t      public.trips;
  lp     public.locations;
  v_dist double precision;
  v_dt   double precision;
begin
  if p_lat is null or p_lng is null
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Invalid coordinates';
  end if;

  select * into t from public.trips where write_token = p_write_token for update;
  if not found or t.status = 'DELIVERED' or t.expires_at <= now() then
    raise exception 'Link no longer active';
  end if;

  select * into lp from public.locations where trip_id = t.id order by id desc limit 1;
  if found then
    v_dt := extract(epoch from (now() - lp.created_at));
    if v_dt < 2 then return 'ignored'; end if;                       -- too frequent
    if v_dt < 120 then                                               -- after 2 minutes, accept as a new baseline
      v_dist := public.haversine_m(lp.lat, lp.lng, p_lat, p_lng);
      if v_dist / greatest(v_dt, 1) > 55 then return 'ignored'; end if;      -- faster than about 200 km/h
      if v_dist > 5000 and v_dt < 10 then return 'ignored'; end if;          -- big jump in a blink
    end if;
  end if;

  insert into public.locations (trip_id, lat, lng, speed, heading)
  values (t.id, p_lat, p_lng, p_speed, p_heading);

  if t.status = 'PENDING' then
    update public.trips set status = 'LIVE', started_at = now() where id = t.id;
  end if;
  return 'ok';
end $$;

-- Completes using the LAST SAVED GPS point (not a number the phone claims), within 100 m of the pin
create or replace function public.complete_delivery(p_write_token uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  t  public.trips;
  lp public.locations;
begin
  select * into t from public.trips where write_token = p_write_token for update;
  if not found or t.status = 'DELIVERED' or t.expires_at <= now() then
    raise exception 'Link no longer active';
  end if;

  select * into lp from public.locations where trip_id = t.id order by id desc limit 1;
  if not found or lp.created_at < now() - interval '2 minutes' then
    raise exception 'Waiting for a fresh GPS position';
  end if;

  if public.haversine_m(lp.lat, lp.lng, t.drop_lat, t.drop_lng) > 100 then
    raise exception 'You are not within 100 m of the drop-off yet';
  end if;

  update public.trips set status = 'DELIVERED', delivered_at = now() where id = t.id;
  return 'delivered';
end $$;

-- ================== CUSTOMER FUNCTION (no login, read token only) ==================
create or replace function public.get_trip_view(p_read_token uuid)
returns table (
  rider_name text, rider_phone text, status text,
  drop_lat double precision, drop_lng double precision,
  last_lat double precision, last_lng double precision,
  last_at timestamptz, last_speed real, delivered_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select t.rider_name, t.rider_phone, t.status, t.drop_lat, t.drop_lng,
         l.lat, l.lng, l.created_at, l.speed, t.delivered_at
    from public.trips t
    left join lateral (
      select lat, lng, created_at, speed from public.locations
       where trip_id = t.id order by id desc limit 1
    ) l on true
   where t.read_token = p_read_token
     and (
       (t.status <> 'DELIVERED' and t.expires_at > now())
       or (t.status = 'DELIVERED' and t.delivered_at > now() - interval '24 hours')
     )
$$;

-- ================== PERMISSIONS ==================
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public;
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on public.profiles, public.trips, public.locations to authenticated;

grant execute on function
  public.ensure_profile(text),
  public.create_trip(text, text, text, double precision, double precision, text),
  public.get_dashboard_stats()
to authenticated;

grant execute on function
  public.get_trip_for_rider(uuid),
  public.push_location(uuid, double precision, double precision, real, real),
  public.complete_delivery(uuid),
  public.get_trip_view(uuid)
to anon, authenticated;


