-- S7-9D. Apply each migration as one transaction. No access from the Data API.
create schema lookup_private;
revoke all on schema lookup_private from public, anon, authenticated, service_role;
create index lookup_online_identity on public.bookings(shop_id,customer_phone,customer_name)
  where source='online';

create function lookup_private.identity(p_name text,p_phone text)
returns table(n text,ph text) language sql immutable set search_path='' as $$
  select name,phone from (select r4_private.clean_text(p_name) name,
    regexp_replace(p_phone,'[ -]','','g') phone) i
  where char_length(name) between 1 and 60 and name !~ '[[:cntrl:]]'
    and phone ~ '^01[016789][0-9]{7,8}$'
$$;

-- NULL means excluded. This is also the time predicate used on every access.
create function lookup_private.booking_window(s text,d text,finish timestamptz,due timestamptz,
  cancelled timestamptz,t timestamptz) returns text language plpgsql immutable set search_path='' as $$
declare e timestamptz;
begin
  if not coalesce(isfinite(t) and isfinite(finish),false) or d is null then return null; end if;
  if s='cancelled' then
    if isfinite(cancelled) is not true or cancelled>t then return null; end if;
    e:=least(cancelled,finish);
  elsif s='expired' or (s='pending_deposit' and d='awaiting_transfer') then
    if isfinite(due) is not true or due>=finish then return null; end if;
    if due>t then return case when s='pending_deposit' then 'upcoming' end; end if;
    e:=due;
  elsif s in ('completed','no_show') then e:=finish;
  elsif s='confirmed' or (s='pending_deposit' and d='reported') then
    if t<finish then return 'upcoming'; end if;
    e:=finish;
  else return null;
  end if;
  if e>=t-interval '720 hours' then return 'ended'; end if;
  return null;
end $$;

create function lookup_private.classify(b public.bookings,t timestamptz)
returns text language plpgsql stable set search_path='' as $$
declare first_cancel timestamptz;
begin
  if b.source is distinct from 'online' then return null; end if;
  if b.status='cancelled' then
    select min(e.created_at) into first_cancel from public.booking_events e
    where e.shop_id=b.shop_id and e.booking_id=b.id and e.event_type='cancelled';
    if first_cancel < b.created_at then return null; end if;
  end if;
  return lookup_private.booking_window(b.status,b.deposit_status,b.ends_at,b.deposit_due_at,first_cancel,t);
end $$;

create function lookup_private.eligible_bookings(p_shop uuid,p_name text,p_phone text,t timestamptz)
returns setof uuid language sql stable set search_path='' as $$
  select b.id from lookup_private.identity(p_name,p_phone) i
  join public.bookings b on b.shop_id=p_shop and b.source='online'
    and b.customer_phone=i.ph and b.customer_name=i.n
  where lookup_private.classify(b,t) is not null
$$;
revoke all on all functions in schema lookup_private from public,anon,authenticated,service_role;

-- Version changes are owner-only. Do not reopen after an identity rotation until old limits drain.
create table lookup_private.send_control (
  singleton boolean primary key default true check(singleton),
  sending_enabled boolean not null default false,
  identity_version integer not null default 1 check(identity_version>0),
  otp_version integer not null default 1 check(otp_version>0),
  resume_after timestamptz not null default '-infinity'
);
insert into lookup_private.send_control default values;

-- A short-lived single-use bridge between ingress (including replays) and the main RPC.
create table lookup_private.tickets (
  id uuid primary key default gen_random_uuid(),
  op text not null check(op in ('request','resend','verify')),
  flow_id uuid not null, generation integer not null check(generation>0),
  proof bytea not null check(octet_length(proof)=32),
  identity_version integer not null, otp_version integer not null,
  expires_at timestamptz not null
);
create index lookup_ticket_expiry on lookup_private.tickets(expires_at);

create table lookup_private.requests (
  request_key uuid primary key, fingerprint bytea not null check(octet_length(fingerprint)=32),
  outcome text not null check(outcome in ('accepted','limited','stopped','invalid')),
  issued_at timestamptz not null
);
create index lookup_request_age on lookup_private.requests(issued_at);

create table lookup_private.flows (
  id uuid primary key, shop_id uuid not null references public.shops(id),
  slug text not null, proof bytea not null, browser_hash bytea not null,
  identity_tag bytea not null, phone_tag bytea not null,
  identity_version integer not null, otp_version integer not null,
  generation integer not null check(generation>0),
  code_hmac bytea check(octet_length(code_hmac)=32),
  failed_count smallint not null default 0 check(failed_count between 0 and 5),
  issued_at timestamptz not null, closed_at timestamptz,
  check(octet_length(proof)=32 and octet_length(browser_hash)=32
    and octet_length(identity_tag)=32 and octet_length(phone_tag)=32),
  check(closed_at is null or code_hmac is null),
  check(failed_count<5 or closed_at is not null)
);
create index lookup_flow_age on lookup_private.flows(issued_at);
create index lookup_flow_closed on lookup_private.flows(closed_at) where closed_at is not null;

-- Fixed buckets for traffic. One rolling row per phone for real-code failures.
create table lookup_private.rate_limits (
  kind smallint not null check(kind between 1 and 7), subject bytea not null,
  seconds integer not null check(seconds in (60,600,1800,86400)),
  starts_at timestamptz not null, used integer not null default 0 check(used>=0),
  failures timestamptz[] not null default '{}' check(cardinality(failures)<=5),
  blocked_until timestamptz, ends_at timestamptz not null,
  primary key(kind,subject,seconds,starts_at)
);
create index lookup_limit_expiry on lookup_private.rate_limits(ends_at);

create table lookup_private.send_budgets (
  period text not null check(period in ('month','day')), starts_on date not null,
  used integer not null default 0,
  primary key(period,starts_on),
  check(period<>'month' or extract(day from starts_on)=1),
  check(used between 0 and case when period='month' then 900 else 40 end)
);

-- Request IDs are random and opaque. Flow linkage disappears before the cost history.
create table lookup_private.send_attempts (
  id uuid primary key default gen_random_uuid(), request_key uuid not null unique,
  flow_id uuid references lookup_private.flows(id) on delete set null,
  generation integer not null, approved_at timestamptz not null,
  state text not null default 'approved' check(state in ('approved','claimed','skipped','accepted','rejected','uncertain')),
  claimed_at timestamptz, claim uuid, finished_at timestamptz,
  provider_id text check(provider_id ~ '^[A-Za-z0-9_.:-]{1,128}$'),
  unique(flow_id,generation),
  check((state='claimed')=(claim is not null)),
  check((state in ('approved','claimed'))=(finished_at is null))
);
create index lookup_attempt_age on lookup_private.send_attempts(approved_at);

create table lookup_private.sessions (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id),
  slug text not null, token_hash bytea unique not null, browser_hash bytea not null, context_hash bytea not null,
  identity_snapshot bytea not null,
  issued_at timestamptz not null, expires_at timestamptz not null, revoked_at timestamptz,
  unique(shop_id,id),
  check(octet_length(token_hash)=32 and octet_length(browser_hash)=32
    and octet_length(context_hash)=32 and octet_length(identity_snapshot)=32),
  check(isfinite(issued_at) and expires_at=issued_at+interval '30 minutes')
);
create unique index lookup_one_session on lookup_private.sessions(browser_hash) where revoked_at is null;
create index lookup_session_expiry on lookup_private.sessions(expires_at);
create table lookup_private.session_bookings (
  session_id uuid not null, shop_id uuid not null, booking_id uuid not null,
  primary key(session_id,booking_id),
  foreign key(shop_id,session_id) references lookup_private.sessions(shop_id,id) on delete cascade,
  foreign key(shop_id,booking_id) references public.bookings(shop_id,id)
);
create index lookup_grant_booking on lookup_private.session_bookings(shop_id,booking_id);

alter table lookup_private.send_control enable row level security;
alter table lookup_private.tickets enable row level security;
alter table lookup_private.requests enable row level security;
alter table lookup_private.flows enable row level security;
alter table lookup_private.rate_limits enable row level security;
alter table lookup_private.send_budgets enable row level security;
alter table lookup_private.send_attempts enable row level security;
alter table lookup_private.sessions enable row level security;
alter table lookup_private.session_bookings enable row level security;
revoke all on all tables in schema lookup_private from public,anon,authenticated,service_role;
