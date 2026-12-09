-- Преди капарото: схема за Supabase.
-- Модел: indexed columns for constraints/queries + `doc` jsonb with the full domain object.
-- Всички таблици са с RLS и БЕЗ политики за anon/authenticated: достъпът е само от сървъра
-- със service role; проверката за собственост е в приложния слой (lib/access.ts).

create table if not exists sources (
  id text primary key,
  enabled boolean not null default false,
  doc jsonb not null
);

create table if not exists properties (
  id text primary key,
  owner_id text,                 -- null = публичен (от източник); иначе ръчно добавен, частен
  cadastral_id text,
  doc jsonb not null
);
create index if not exists properties_cadastral on properties (cadastral_id) where owner_id is null;

create table if not exists listings (
  id text primary key,
  property_id text not null references properties(id),
  source_id text not null references sources(id),
  external_id text not null,
  status text not null check (status in ('active','removed')),
  doc jsonb not null,
  unique (source_id, external_id)
);

create table if not exists possible_duplicates (
  id text primary key,
  listing_a text not null references listings(id),
  listing_b text not null references listings(id),
  doc jsonb not null,
  unique (listing_a, listing_b)
);

create table if not exists import_runs (
  id text primary key,
  at timestamptz not null,
  doc jsonb not null
);

create table if not exists orders (
  id text primary key,
  owner_id text not null,
  status text not null,
  updated_at timestamptz not null default now(),
  doc jsonb not null
);
create index if not exists orders_owner on orders (owner_id);

create table if not exists files (
  id text primary key,
  owner_id text not null,
  order_id text not null references orders(id),
  doc jsonb not null
);

create table if not exists payments (
  id text primary key,
  order_id text not null references orders(id),
  owner_id text not null,
  status text not null check (status in ('pending','paid')),
  doc jsonb not null
);

create table if not exists processed_events (
  event_id text primary key,     -- Stripe event id; повторено събитие = конфликт
  payment_id text,
  at timestamptz not null default now()
);

create table if not exists reports (
  id text primary key,
  order_id text not null unique references orders(id),  -- един доклад на поръчка
  owner_id text not null,
  doc jsonb not null
);

create table if not exists architect_requests (
  order_id text primary key references orders(id),
  owner_id text not null,
  doc jsonb not null
);

create table if not exists service_requests (
  id text primary key,
  owner_id text not null,
  doc jsonb not null
);

create table if not exists analytics_events (
  id bigserial primary key,
  name text not null check (name in ('search','property_saved','check_started','report_paid','architect_requested')),
  at timestamptz not null          -- закръглено до час; без потребител, IP или user agent
);

create table if not exists app_flags (
  name text primary key,
  value boolean not null
);

-- RLS: включен навсякъде, без политики => anon/authenticated нямат достъп.
do $$
declare t text;
begin
  foreach t in array array['sources','properties','listings','possible_duplicates','import_runs','orders','files',
    'payments','processed_events','reports','architect_requests','service_requests','analytics_events','app_flags']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Атомарно отбелязване на плащане (идемпотентно спрямо повторени webhook събития).
create or replace function claim_payment(p_payment_id text, p_event_id text)
returns text language plpgsql security definer set search_path = public as $$
declare updated int;
begin
  begin
    insert into processed_events (event_id, payment_id) values (p_event_id, p_payment_id);
  exception when unique_violation then
    return 'duplicate_event';
  end;
  if not exists (select 1 from payments where id = p_payment_id) then
    return 'not_found';
  end if;
  update payments
     set status = 'paid',
         doc = doc || jsonb_build_object('status','paid','paidAt', to_jsonb(now()))
   where id = p_payment_id and status = 'pending';
  get diagnostics updated = row_count;
  if updated = 0 then return 'already_paid'; end if;
  return 'first';
end $$;

create or replace function transition_order(p_id text, p_from text[], p_to text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  update orders
     set status = p_to, updated_at = now(),
         doc = doc || jsonb_build_object('status', p_to, 'updatedAt', to_jsonb(now()))
   where id = p_id and status = any(p_from)
  returning doc into d;
  return d;
end $$;

revoke all on function claim_payment(text, text) from public, anon, authenticated;
revoke all on function transition_order(text, text[], text) from public, anon, authenticated;

-- Частен bucket за планове и снимки. Без публичен достъп; файловете се отдават през сървъра.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('buyer-files', 'buyer-files', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
