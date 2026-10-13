create extension if not exists pgcrypto;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null,
  status text not null default 'Brouillon' check (status in ('Brouillon','En attente','Approuvé','Payé')),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.documents add column if not exists is_public boolean not null default false;
create index if not exists documents_owner_updated on public.documents(owner_id, updated_at desc);
alter table public.documents enable row level security;
-- Remove every legacy policy on this application-owned table so permissive
-- policies from an earlier deployment cannot silently widen access.
do $$ declare policy_row record; begin
  for policy_row in select policyname from pg_policies where schemaname='public' and tablename='documents' loop
    execute format('drop policy %I on public.documents', policy_row.policyname);
  end loop;
end $$;
create policy "Owners read their documents" on public.documents for select to authenticated using (auth.uid() = owner_id);
create policy "Owners insert drafts" on public.documents for insert to authenticated
  with check (auth.uid() = owner_id and is_public = false and status = 'Brouillon'
    and payload->>'status' = 'Brouillon' and payload->>'isPublic' = 'false');
create policy "Owners update drafts" on public.documents for update to authenticated
  using (auth.uid() = owner_id and is_public = false and status = 'Brouillon')
  with check (auth.uid() = owner_id and is_public = false and status = 'Brouillon'
    and payload->>'status' = 'Brouillon' and payload->>'isPublic' = 'false');
create policy "Owners delete their documents" on public.documents for delete to authenticated using (auth.uid() = owner_id);
create policy "Anyone can read published documents" on public.documents for select to anon, authenticated
  using (is_public = true);

create or replace function public.approve_quote(document_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare updated_count integer;
begin
  update public.documents set status = 'Approuvé', updated_at = now()
  where id = document_id and is_public = true and payload->>'type' = 'Devis';
  get diagnostics updated_count = row_count;
  return updated_count = 1;
end;
$$;
revoke all on function public.approve_quote(uuid) from public;
grant execute on function public.approve_quote(uuid) to anon, authenticated;

-- Payment proof and unlocks are written only by the server service role.
create table if not exists public.document_payments (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('creator_unlock','customer_invoice')),
  amount integer not null check (amount > 0),
  currency text not null default 'XOF' check (currency = 'XOF'),
  status text not null default 'pending' check (status in ('pending','success','failed')),
  partner_id text not null unique,
  provider_transaction_id text unique,
  method text,
  performed_at timestamptz,
  receipt_number text,
  created_at timestamptz not null default now()
);
create index if not exists document_payments_doc_status on public.document_payments(document_id,status,created_at);
alter table public.document_payments enable row level security;
do $$ declare policy_row record; begin
  for policy_row in select policyname from pg_policies where schemaname='public' and tablename='document_payments' loop
    execute format('drop policy %I on public.document_payments', policy_row.policyname);
  end loop;
end $$;
create policy "Owners read their payment history" on public.document_payments for select to authenticated using (auth.uid() = owner_id);
create policy "Server manages payment records" on public.document_payments for all to service_role using (true) with check (true);

-- One sanitized row per webhook delivery, including retries and rejected callbacks.
create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references public.document_payments(id) on delete set null,
  transaction_id text,
  partner_id text,
  event_type text not null,
  signature_valid boolean not null,
  processing_status text not null check (processing_status in ('processed','duplicate','failed','rejected','retry','unmatched')),
  failure_reason text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists payment_webhook_events_received on public.payment_webhook_events(received_at desc);
create index if not exists payment_webhook_events_transaction on public.payment_webhook_events(transaction_id);
alter table public.payment_webhook_events enable row level security;
revoke all on public.payment_webhook_events from public, anon, authenticated;
do $$ declare policy_row record; begin
  for policy_row in select policyname from pg_policies where schemaname='public' and tablename='payment_webhook_events' loop
    execute format('drop policy %I on public.payment_webhook_events', policy_row.policyname);
  end loop;
end $$;
create policy "Server manages payment webhook events" on public.payment_webhook_events for all to service_role using (true) with check (true);

create table if not exists public.legal_acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, terms_version)
);
alter table public.legal_acceptances enable row level security;
revoke all on public.legal_acceptances from public, anon, authenticated;
do $$ declare policy_row record; begin
  for policy_row in select policyname from pg_policies where schemaname='public' and tablename='legal_acceptances' loop
    execute format('drop policy %I on public.legal_acceptances', policy_row.policyname);
  end loop;
end $$;
create policy "Server manages legal acceptances" on public.legal_acceptances for all to service_role using (true) with check (true);

create table if not exists public.document_entitlements (
  document_id uuid primary key references public.documents(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  payment_id uuid not null unique references public.document_payments(id),
  unlocked_at timestamptz not null default now()
);
alter table public.document_entitlements enable row level security;
do $$ declare policy_row record; begin
  for policy_row in select policyname from pg_policies where schemaname='public' and tablename='document_entitlements' loop
    execute format('drop policy %I on public.document_entitlements', policy_row.policyname);
  end loop;
end $$;
create policy "Owners read their document unlocks" on public.document_entitlements for select to authenticated using (auth.uid() = owner_id);
create policy "Server manages document unlocks" on public.document_entitlements for all to service_role using (true) with check (true);

-- Merchant secrets are AES-256-GCM encrypted by the application before insertion.
-- No browser-side RLS policy is granted; reads/writes use the server service role.
create table if not exists public.merchant_payment_accounts (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'kkiapay' check (provider = 'kkiapay'),
  encrypted_keys text not null,
  sandbox boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.merchant_payment_accounts enable row level security;
revoke all on public.merchant_payment_accounts from public, anon, authenticated;
do $$ declare policy_row record; begin
  for policy_row in select policyname from pg_policies where schemaname='public' and tablename='merchant_payment_accounts' loop
    execute format('drop policy %I on public.merchant_payment_accounts', policy_row.policyname);
  end loop;
end $$;
create policy "Server manages merchant accounts" on public.merchant_payment_accounts for all to service_role using (true) with check (true);

-- Persistent, privacy-preserving throttling state. No browser policy exists;
-- only the server-side service role can invoke consume_api_rate_limit().
create table if not exists public.api_rate_limits (
  key_hash text primary key check (key_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);
alter table public.api_rate_limits enable row level security;
do $$ declare policy_row record; begin
  for policy_row in select policyname from pg_policies where schemaname='public' and tablename='api_rate_limits' loop
    execute format('drop policy %I on public.api_rate_limits', policy_row.policyname);
  end loop;
end $$;
create policy "Server manages rate limits" on public.api_rate_limits for all to service_role using (true) with check (true);
revoke all on public.api_rate_limits from public, anon, authenticated;

create or replace function public.consume_api_rate_limit(p_key_hash text, p_max_requests integer, p_window_seconds integer)
returns table(allowed boolean, retry_after_seconds integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_count integer;
begin
  if p_key_hash !~ '^[a-f0-9]{64}$' or p_max_requests < 1 or p_max_requests > 1000
      or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid rate limit parameters';
  end if;
  v_window_start := to_timestamp(floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds);
  insert into public.api_rate_limits as current_limit(key_hash, window_started_at, request_count)
    values (p_key_hash, v_window_start, 1)
  on conflict (key_hash) do update set
    window_started_at = case when current_limit.window_started_at < excluded.window_started_at then excluded.window_started_at else current_limit.window_started_at end,
    request_count = case when current_limit.window_started_at < excluded.window_started_at then 1 else current_limit.request_count + 1 end
  returning request_count into v_count;
  return query select v_count <= p_max_requests,
    greatest(1, ceil(extract(epoch from (v_window_start + make_interval(secs => p_window_seconds) - v_now)))::integer);
end;
$$;
revoke all on function public.consume_api_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_api_rate_limit(text, integer, integer) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-logos', 'business-logos', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
drop policy if exists "Owners upload their logos" on storage.objects;
drop policy if exists "Owners update their logos" on storage.objects;
drop policy if exists "Logos are viewable" on storage.objects;
create policy "Owners upload their logos" on storage.objects for insert to authenticated
  with check (bucket_id = 'business-logos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Owners update their logos" on storage.objects for update to authenticated
  using (bucket_id = 'business-logos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Logos are viewable" on storage.objects for select to anon, authenticated
  using (bucket_id = 'business-logos');
