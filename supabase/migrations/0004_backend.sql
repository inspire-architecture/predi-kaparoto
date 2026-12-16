-- Backend for paid analyses: queue, provider events, consent, CRM outbox, costs, audit.
-- All times are UTC (timestamptz). Money is in euro cents inside the documents.
-- Access model: RLS is on with NO policies, so the anon and authenticated roles
-- can read nothing. Only the server (service role) talks to these tables and it
-- checks ownership and roles itself (lib/access.ts, lib/roles.ts).

alter table payments drop constraint if exists payments_status_check;
alter table payments add constraint payments_status_check
  check (status in ('pending','paid','failed','expired','partially_refunded','refunded'));
create index if not exists payments_order on payments (order_id);
create index if not exists orders_status on orders (status);

do $$
declare t text;
begin
  foreach t in array array['consent_events','webhook_events','jobs','expert_reviews','activity_events','cost_entries',
                           'crm_outbox','crm_contacts','audit_log','ai_runs','service_tasks','rate_limits']
  loop
    execute format($f$
      create table if not exists %I (
        id uuid primary key default gen_random_uuid(),
        owner_id text,
        order_id text references orders(id) on delete set null,
        uniq text unique,                 -- repeated events / jobs collide here
        status text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        data jsonb not null default '{}'::jsonb
      )$f$, t);
    execute format('create index if not exists %I on %I (owner_id)', t || '_owner', t);
    execute format('create index if not exists %I on %I (order_id)', t || '_order', t);
    execute format('create index if not exists %I on %I (status, created_at)', t || '_status', t);
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
  end loop;
end $$;

-- The audit log is append-only, also for the service role's normal API calls.
create or replace function pk_audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'audit_log is append-only'; end $$;
drop trigger if exists audit_log_immutable on audit_log;
create trigger audit_log_immutable before update or delete on audit_log for each row execute function pk_audit_immutable();

create or replace function pk_cas_row(p_table text, p_id uuid, p_from text[], p_to text, p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if p_table not in ('consent_events','webhook_events','jobs','expert_reviews','activity_events','cost_entries',
                     'crm_outbox','crm_contacts','ai_runs','service_tasks') then
    raise exception 'table not allowed';
  end if;
  execute format($f$
    with u as (
      update %I set status = $1, updated_at = now(), data = data || $2
       where id = $3 and coalesce(status,'') = any($4) returning *
    ) select to_jsonb(u) from u$f$, p_table)
  into r using p_to, coalesce(p_patch, '{}'::jsonb), p_id, p_from;
  return r;
end $$;

create or replace function pk_claim_jobs(p_now timestamptz, p_limit int, p_lock_seconds int)
returns setof jobs language sql security definer set search_path = public as $$
  update jobs j
     set status = 'running', updated_at = now(),
         data = j.data || jsonb_build_object(
           'attempts', coalesce((j.data->>'attempts')::int, 0) + 1,
           'lockedUntil', to_jsonb(p_now + make_interval(secs => p_lock_seconds)))
   where j.id in (
     select id from jobs
      where (status = 'queued' and coalesce((data->>'runAfter')::timestamptz, created_at) <= p_now)
         or (status = 'running' and (data->>'lockedUntil')::timestamptz < p_now)
      order by created_at
      limit p_limit
      for update skip locked)
  returning j.*;
$$;

-- Event + payment + order + one job, in a single transaction.
create or replace function pk_confirm_payment(p_payment_id text, p_event_id text, p_event_type text,
                                              p_payment_intent text, p_job_uniq text, p_job_data jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare pay payments%rowtype;
begin
  select * into pay from payments where id = p_payment_id for update;
  begin
    insert into webhook_events (uniq, order_id, status, data)
    values (p_event_id, pay.order_id, 'processed', jsonb_build_object('type', p_event_type, 'paymentId', p_payment_id));
  exception when unique_violation then
    return 'duplicate_event';
  end;
  if pay.id is null then return 'not_found'; end if;
  if pay.status = 'paid' then return 'already_paid'; end if;
  if pay.status <> 'pending' then return 'not_payable'; end if;
  update payments
     set status = 'paid',
         doc = doc || jsonb_build_object('status','paid','paidAt', to_jsonb(now()))
                   || case when p_payment_intent is null then '{}'::jsonb else jsonb_build_object('paymentIntent', p_payment_intent) end
   where id = p_payment_id;
  update orders
     set status = case when status in ('awaiting_payment','draft') then 'paid' else status end,
         updated_at = now(),
         doc = doc || jsonb_build_object('paymentState','paid','updatedAt', to_jsonb(now()))
                   || case when status in ('awaiting_payment','draft') then jsonb_build_object('status','paid') else '{}'::jsonb end
   where id = pay.order_id;
  insert into jobs (uniq, order_id, owner_id, status, data)
  values (p_job_uniq, pay.order_id, pay.owner_id, 'queued', p_job_data || jsonb_build_object('runAfter', to_jsonb(now())))
  on conflict (uniq) do nothing;
  return 'first';
end $$;

create or replace function pk_rate_limit(p_key text, p_window int)
returns int language plpgsql security definer set search_path = public as $$
declare k text := p_key || ':' || floor(extract(epoch from now()) / p_window)::text; n int;
begin
  insert into rate_limits (uniq, data) values (k, '{"n":1}')
  on conflict (uniq) do update set data = jsonb_build_object('n', (rate_limits.data->>'n')::int + 1), updated_at = now()
  returning (data->>'n')::int into n;
  delete from rate_limits where created_at < now() - interval '2 hours';
  return n;
end $$;

revoke all on function pk_cas_row(text, uuid, text[], text, jsonb) from public, anon, authenticated;
revoke all on function pk_claim_jobs(timestamptz, int, int) from public, anon, authenticated;
revoke all on function pk_confirm_payment(text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function pk_rate_limit(text, int) from public, anon, authenticated;
