create type public.vendor_status as enum ('pending', 'active', 'suspended');
create type public.report_status as enum ('pending', 'approved', 'rejected');
create type public.report_reason as enum ('not_received', 'misrepresentation', 'payment_issue', 'communication', 'other');
create type public.payment_order_status as enum ('pending', 'paid', 'failed', 'refunded');
create type public.payment_link_status as enum ('created', 'awaiting_payment', 'paid', 'disputed', 'cancelled');

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(display_name) between 2 and 120),
  instagram_handle text check (instagram_handle is null or char_length(instagram_handle) between 2 and 80),
  category text,
  location text,
  short_description text check (short_description is null or char_length(short_description) <= 500),
  status public.vendor_status not null default 'pending',
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (verified_at is null or status = 'active')
);

create unique index vendors_instagram_handle_unique
  on public.vendors (lower(instagram_handle))
  where instagram_handle is not null;
create index vendors_name_search on public.vendors (lower(display_name));

create table public.vendor_identifiers (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  kind text not null check (kind in ('phone', 'bank_account', 'account_name', 'instagram', 'business_name')),
  normalized_hash text not null,
  display_hint text check (display_hint is null or char_length(display_hint) <= 120),
  created_at timestamptz not null default now(),
  unique (vendor_id, kind, normalized_hash)
);
create index vendor_identifiers_vendor_id on public.vendor_identifiers(vendor_id);
create index vendor_identifiers_lookup on public.vendor_identifiers(kind, normalized_hash);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid not null references auth.users(id) on delete cascade,
  vendor_id uuid references public.vendors(id) on delete set null,
  vendor_name_claimed text not null check (char_length(vendor_name_claimed) between 2 and 120),
  reason public.report_reason not null default 'other',
  description text not null check (char_length(description) between 30 and 1800),
  evidence_path text not null check (char_length(evidence_path) <= 220),
  moderation_state public.report_status not null default 'pending',
  moderator_notes text,
  moderated_by uuid references auth.users(id) on delete set null,
  moderated_at timestamptz,
  created_at timestamptz not null default now(),
  check ((moderation_state = 'pending' and moderated_at is null) or moderation_state <> 'pending')
);
create index reports_vendor_public on public.reports(vendor_id, created_at desc) where moderation_state = 'approved';
create index reports_user_submissions on public.reports(submitted_by, created_at desc);

create table public.vendor_replies (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 10 and 1200),
  moderation_state public.report_status not null default 'pending',
  created_at timestamptz not null default now(),
  unique (report_id, author_id)
);

create table public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  vendor_id uuid references public.vendors(id) on delete set null,
  product text not null check (product in ('check', 'verified_vendor', 'business')),
  amount_ngn integer not null check (amount_ngn in (300, 5000, 15000)),
  currency text not null default 'NGN' check (currency = 'NGN'),
  reference text not null unique,
  idempotency_key uuid not null,
  authorization_url text,
  status public.payment_order_status not null default 'pending',
  gateway_transaction_id text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (user_id, idempotency_key)
);
create index payment_orders_user_created on public.payment_orders(user_id, created_at desc);

create table public.paid_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid not null unique references public.payment_orders(id) on delete cascade,
  vendor_id uuid references public.vendors(id) on delete set null,
  consumed_at timestamptz,
  expires_at timestamptz not null default now() + interval '24 hours',
  created_at timestamptz not null default now()
);

create table public.vendor_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  vendor_id uuid references public.vendors(id) on delete set null,
  plan text not null check (plan in ('verified_vendor', 'business')),
  order_id uuid not null unique references public.payment_orders(id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index vendor_subscriptions_user_ends on public.vendor_subscriptions(user_id, ends_at desc);

create table public.payment_links (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  vendor_id uuid references public.vendors(id) on delete set null,
  counterparty_label text not null check (char_length(counterparty_label) between 2 and 120),
  amount_ngn integer not null check (amount_ngn > 0 and amount_ngn <= 100000000),
  description text not null check (char_length(description) between 3 and 500),
  due_at timestamptz,
  status public.payment_link_status not null default 'created',
  payment_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payment_links_creator_created on public.payment_links(created_by, created_at desc);

create table public.dispute_events (
  id uuid primary key default gen_random_uuid(),
  payment_link_id uuid not null references public.payment_links(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('created', 'payment_marked', 'issue_opened', 'reply_added', 'resolved', 'cancelled')),
  note text check (note is null or char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index dispute_events_link_created on public.dispute_events(payment_link_id, created_at);

create table public.rate_limit_buckets (
  bucket_key text primary key,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0)
);

alter table public.vendors enable row level security;
alter table public.vendor_identifiers enable row level security;
alter table public.reports enable row level security;
alter table public.vendor_replies enable row level security;
alter table public.payment_orders enable row level security;
alter table public.paid_checks enable row level security;
alter table public.vendor_subscriptions enable row level security;
alter table public.payment_links enable row level security;
alter table public.dispute_events enable row level security;
alter table public.rate_limit_buckets enable row level security;

create policy "Active vendor profiles are public" on public.vendors
  for select to anon, authenticated using (status = 'active');
create policy "Owners can read their vendor profiles" on public.vendors
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners can create a vendor profile" on public.vendors
  for insert to authenticated with check (owner_id = (select auth.uid()) and status = 'pending');
create policy "Owners can update their pending vendor profile" on public.vendors
  for update to authenticated using (owner_id = (select auth.uid()) and status = 'pending')
  with check (owner_id = (select auth.uid()) and status = 'pending');

create policy "Authors can read their reports" on public.reports
  for select to authenticated using (submitted_by = (select auth.uid()));
create policy "Authors can read their vendor replies" on public.vendor_replies
  for select to authenticated using (
    author_id = (select auth.uid())
    or exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = (select auth.uid()))
  );
create policy "Owners can read their payment orders" on public.payment_orders
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Owners can read their paid checks" on public.paid_checks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Owners can read their subscriptions" on public.vendor_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Parties can read payment trackers" on public.payment_links
  for select to authenticated using (
    created_by = (select auth.uid())
    or exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = (select auth.uid()))
  );
create policy "Parties can read tracker events" on public.dispute_events
  for select to authenticated using (
    exists (
      select 1 from public.payment_links p
      where p.id = payment_link_id and (
        p.created_by = (select auth.uid())
        or exists (select 1 from public.vendors v where v.id = p.vendor_id and v.owner_id = (select auth.uid()))
      )
    )
  );

revoke all on public.vendor_identifiers, public.rate_limit_buckets from anon, authenticated;
revoke all on public.payment_orders, public.paid_checks, public.vendor_subscriptions from anon, authenticated;
revoke all on public.reports, public.vendor_replies from anon, authenticated;
grant select (id, vendor_id, vendor_name_claimed, reason, description, moderation_state, created_at)
  on public.reports to authenticated;
grant select (id, report_id, vendor_id, author_id, body, moderation_state, created_at)
  on public.vendor_replies to authenticated;
grant select, insert, update on public.vendors to authenticated;
grant select on public.payment_orders, public.paid_checks, public.vendor_subscriptions to authenticated;
grant select on public.payment_links, public.dispute_events to authenticated;

create or replace function public.search_vendors(search_query text, identifier_hash text)
returns table (
  id uuid,
  display_name text,
  instagram_handle text,
  category text,
  location text,
  trust_score integer,
  verified boolean,
  reports_count integer,
  short_description text
)
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  with matched as (
    select v.*
    from public.vendors v
    where v.status = 'active'
      and (
        position(lower(btrim(search_query)) in lower(v.display_name)) > 0
        or (v.instagram_handle is not null and position(lower(btrim(search_query)) in lower(v.instagram_handle)) > 0)
        or exists (
          select 1
          from public.vendor_identifiers i
          where i.vendor_id = v.id
            and i.normalized_hash = search_vendors.identifier_hash
        )
      )
    order by v.verified_at desc nulls last, v.created_at desc
    limit 20
  )
  select
    m.id,
    m.display_name,
    m.instagram_handle,
    m.category,
    m.location,
    greatest(0, 100 - (count(r.id)::integer * 10)) as trust_score,
    (m.verified_at is not null) as verified,
    count(r.id)::integer as reports_count,
    m.short_description
  from matched m
  left join public.reports r on r.vendor_id = m.id and r.moderation_state = 'approved'
  group by m.id
  order by m.verified_at desc nulls last, m.created_at desc;
$$;
revoke all on function public.search_vendors(text, text) from public, anon, authenticated;
grant execute on function public.search_vendors(text, text) to service_role;

create or replace function public.public_vendor_summary(target_vendor_id uuid)
returns table (public_report_count integer, vendor_reply_count integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    (select count(*)::integer from public.reports r
     where r.vendor_id = v.id and r.moderation_state = 'approved'),
    (select count(*)::integer from public.vendor_replies vr
     where vr.vendor_id = v.id and vr.moderation_state = 'approved')
  from public.vendors v
  where v.id = target_vendor_id and v.status = 'active';
$$;
revoke all on function public.public_vendor_summary(uuid) from public;
grant execute on function public.public_vendor_summary(uuid) to anon, authenticated;

create or replace function public.consume_rate_limit(bucket_key text, max_requests integer, window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  now_at timestamptz := clock_timestamp();
  allowed boolean;
begin
  if max_requests < 1 or max_requests > 1000 or window_seconds < 1 or window_seconds > 86400 then
    raise exception 'Invalid rate limit';
  end if;
  insert into public.rate_limit_buckets as bucket (bucket_key, window_started_at, request_count)
  values (consume_rate_limit.bucket_key, now_at, 1)
  on conflict (bucket_key) do update
    set window_started_at = case
          when bucket.window_started_at + make_interval(secs => window_seconds) <= now_at then now_at
          else bucket.window_started_at
        end,
        request_count = case
          when bucket.window_started_at + make_interval(secs => window_seconds) <= now_at then 1
          else bucket.request_count + 1
        end
  returning request_count <= max_requests into allowed;
  return allowed;
end;
$$;
revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

create or replace function public.complete_payment(payment_reference text, gateway_transaction_id text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  checkout public.payment_orders%rowtype;
begin
  select * into checkout
  from public.payment_orders
  where reference = payment_reference
  for update;
  if not found then return false; end if;
  if checkout.status = 'paid' then return true; end if;
  if checkout.status <> 'pending' then return false; end if;

  update public.payment_orders
  set status = 'paid', gateway_transaction_id = complete_payment.gateway_transaction_id, paid_at = now()
  where id = checkout.id;

  if checkout.product = 'check' then
    insert into public.paid_checks(user_id, order_id, vendor_id)
    values (checkout.user_id, checkout.id, checkout.vendor_id)
    on conflict (order_id) do nothing;
  else
    insert into public.vendor_subscriptions(user_id, vendor_id, plan, order_id, starts_at, ends_at)
    values (checkout.user_id, checkout.vendor_id, checkout.product, checkout.id, now(), now() + interval '1 month')
    on conflict (order_id) do nothing;
  end if;
  return true;
end;
$$;
revoke all on function public.complete_payment(text, text) from public, anon, authenticated;
grant execute on function public.complete_payment(text, text) to service_role;

create or replace function public.create_payment_link(
  requester_id uuid,
  target_vendor_id uuid,
  other_party_label text,
  payment_amount integer,
  payment_description text,
  payment_due_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_link_id uuid;
begin
  insert into public.payment_links (
    created_by, vendor_id, counterparty_label, amount_ngn, description, due_at
  ) values (
    requester_id, target_vendor_id, btrim(other_party_label), payment_amount,
    btrim(payment_description), payment_due_at
  ) returning id into new_link_id;

  insert into public.dispute_events(payment_link_id, actor_id, event_type, note)
  values (new_link_id, requester_id, 'created', 'Payment tracker created. No funds are held by Vendor Trust.');
  return new_link_id;
end;
$$;
revoke all on function public.create_payment_link(uuid, uuid, text, integer, text, timestamptz) from public, anon, authenticated;
grant execute on function public.create_payment_link(uuid, uuid, text, integer, text, timestamptz) to service_role;

create or replace function public.open_payment_dispute(
  target_link_id uuid,
  requester_id uuid,
  issue_note text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  tracker public.payment_links%rowtype;
  authorized boolean;
begin
  select * into tracker
  from public.payment_links
  where id = target_link_id
  for update;
  if not found then return false; end if;

  select tracker.created_by = requester_id or exists (
    select 1 from public.vendors v where v.id = tracker.vendor_id and v.owner_id = requester_id
  ) into authorized;
  if not authorized then return false; end if;

  if tracker.status <> 'disputed' then
    update public.payment_links set status = 'disputed', updated_at = now() where id = tracker.id;
    insert into public.dispute_events(payment_link_id, actor_id, event_type, note)
    values (tracker.id, requester_id, 'issue_opened', btrim(issue_note));
  end if;
  return true;
end;
$$;
revoke all on function public.open_payment_dispute(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.open_payment_dispute(uuid, uuid, text) to service_role;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vendor-evidence', 'vendor-evidence', false, 8388608, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'];

create policy "Report authors upload private evidence" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'vendor-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy "Report authors view private evidence" on storage.objects
  for select to authenticated using (
    bucket_id = 'vendor-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
