-- Listings sent in by owners/agencies. Private until reviewed by an admin.
create table if not exists listing_submissions (
  id text primary key,
  owner_id text not null,
  status text not null check (status in ('pending_review','published','rejected')),
  created_at timestamptz not null,
  doc jsonb not null
);
create index if not exists listing_submissions_owner_idx on listing_submissions (owner_id);
create index if not exists listing_submissions_status_idx on listing_submissions (status, created_at desc);

-- Same policy as every other table: no client access, service role only.
alter table listing_submissions enable row level security;
revoke all on listing_submissions from public, anon, authenticated;
