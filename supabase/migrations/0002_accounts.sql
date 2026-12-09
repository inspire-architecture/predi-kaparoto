-- Акаунти и вход с еднократен линк по имейл. Пази се само SHA-256 на токена.
create table if not exists accounts (
  id text primary key,            -- същият owner_id като в orders/files/payments
  email text not null unique,
  doc jsonb not null
);

create table if not exists login_tokens (
  token_hash text primary key,
  email text not null,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  doc jsonb not null
);
create index if not exists login_tokens_email on login_tokens (email, created_at);

alter table accounts enable row level security;
alter table login_tokens enable row level security;

create or replace function consume_login_token(p_hash text, p_now timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  update login_tokens
     set used_at = p_now, doc = doc || jsonb_build_object('usedAt', to_jsonb(p_now))
   where token_hash = p_hash and used_at is null and expires_at >= p_now
  returning doc into d;
  return d;
end $$;

create or replace function reassign_owner(p_from text, p_to text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update orders set owner_id = p_to, doc = doc || jsonb_build_object('ownerId', p_to) where owner_id = p_from;
  update files set owner_id = p_to, doc = doc || jsonb_build_object('ownerId', p_to) where owner_id = p_from;
  update payments set owner_id = p_to, doc = doc || jsonb_build_object('ownerId', p_to) where owner_id = p_from;
  update reports set owner_id = p_to, doc = doc || jsonb_build_object('ownerId', p_to) where owner_id = p_from;
  update architect_requests set owner_id = p_to, doc = doc || jsonb_build_object('ownerId', p_to) where owner_id = p_from;
  update service_requests set owner_id = p_to, doc = doc || jsonb_build_object('ownerId', p_to) where owner_id = p_from;
  update properties set owner_id = p_to, doc = doc || jsonb_build_object('ownerId', p_to) where owner_id = p_from;
end $$;

revoke all on function consume_login_token(text, timestamptz) from public, anon, authenticated;
revoke all on function reassign_owner(text, text) from public, anon, authenticated;
