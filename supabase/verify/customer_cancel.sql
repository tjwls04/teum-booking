-- WEB-07. Synthetic link hashes and fixtures, local PostgreSQL only.
begin;
insert into auth.users(id,email,email_confirmed_at) values
  ('fa000000-0000-4000-8000-000000000001','web07-a@example.invalid',now()),
  ('fa000000-0000-4000-8000-000000000002','web07-b@example.invalid',now());
insert into public.shops(id,owner_user_id,slug,name,cancellation_policy,deposit_policy) values
  ('fa000000-0000-4000-8000-000000000011','fa000000-0000-4000-8000-000000000001','web07-test','Fixture','Cancel','Deposit');
insert into public.services(id,shop_id,name,duration_minutes,buffer_minutes,price_krw,deposit_krw,is_public) values
  ('fa000000-0000-4000-8000-000000000021','fa000000-0000-4000-8000-000000000011','Free',30,15,25000,0,true),
  ('fa000000-0000-4000-8000-000000000022','fa000000-0000-4000-8000-000000000011','Paid',30,15,25000,5000,true);
insert into public.shop_bank_accounts values ('fa000000-0000-4000-8000-000000000011','Fixture','123456','Fixture');
insert into public.shop_weekly_periods
select id,d,'opening',540,1080 from public.shops cross join generate_series(1,7) d where slug='web07-test';

create function pg_temp.reserve(token text, hour_of_day integer, paid boolean default false)
returns void language plpgsql as $$
begin
  perform public.r5_create('web07-test',
    case when paid then 'fa000000-0000-4000-8000-000000000022' else 'fa000000-0000-4000-8000-000000000021' end::uuid,
    (((now() at time zone 'Asia/Seoul')::date + 2) + make_interval(hours=>hour_of_day)) at time zone 'Asia/Seoul',
    1,1,'Fixture','01000000000','r5-privacy-v1',gen_random_uuid(),repeat(token,64));
end;
$$;

set local role service_role;
select pg_temp.reserve('a',10);
do $$
begin
  if public.customer_cancel(repeat('a',64))->>'cancelResult' is distinct from 'cancelled'
  then raise exception 'Customer cancellation failed'; end if;
end;
$$;
reset role;
do $$
declare b public.bookings;
begin
  select * into strict b from public.bookings where confirmation_token_hash=decode(repeat('a',64),'hex');
  if b.status <> 'cancelled' or b.revision <> 2 or b.money_followup_status <> 'none'
    or exists (select from public.occupied_slots where booking_id=b.id)
    or (select count(*) from public.booking_events where booking_id=b.id and event_type='cancelled' and actor_kind='customer') <> 1
  then raise exception 'Cancellation ledger inconsistent'; end if;
end;
$$;

-- Exact boundary uses the very predicate called under lock. No clock argument in public RPCs.
do $$
declare
  b public.bookings;
  deadline timestamptz := '2026-12-20 09:00+09';
begin
  b.status := 'confirmed';
  b.starts_at := '2026-12-20 10:00+09';
  b.cancellation_notice_minutes := 60;
  for i in 1..2 loop
    if r5_private.cancel_before(b,deadline - interval '1 minute') is distinct from deadline
      or r5_private.cancel_before(b,deadline + interval '1 minute') is not null
      or r5_private.cancel_before(b,deadline - interval '1 microsecond') is distinct from deadline
      or r5_private.cancel_before(b,deadline) is not null
      or r5_private.cancel_before(b,deadline + interval '1 microsecond') is not null
    then raise exception 'Cutoff must be exclusive'; end if;
    b.status := 'pending_deposit';
    deadline := b.starts_at;
  end loop;
end;
$$;

-- The booking snapshot, not a later shop edit, closes cancellation.
update public.shops set cancellation_notice_minutes=5760 where slug='web07-test';
select pg_temp.reserve('b',10);
update public.shops set cancellation_notice_minutes=0 where slug='web07-test';
set local role service_role;
do $$
begin
  if public.r5_confirmation(repeat('b',64),false)->>'cancelBefore' is not null
    or public.customer_cancel(repeat('b',64))->>'cancelResult' is distinct from 'closed'
    or public.customer_cancel(repeat('a',64))->>'cancelResult' is distinct from 'already_cancelled'
    or public.customer_cancel(repeat('0',64)) is not null or public.customer_cancel('bad') is not null
    or public.customer_cancel(null) is not null
  then raise exception 'Snapshot, old link or invalid token failed'; end if;
end;
$$;
reset role;
do $$
declare b public.bookings;
begin
  select * into strict b from public.bookings where confirmation_token_hash=decode(repeat('b',64),'hex');
  if b.status <> 'confirmed' or b.revision <> 1
    or (select count(*) from public.occupied_slots where booking_id=b.id) <> 3
    or (select count(*) from public.booking_events where booking_id=b.id) <> 1
    or (select count(*) from public.booking_events where shop_id=b.shop_id) <> 3
  then raise exception 'Rebooking or replay changed ledger'; end if;
end;
$$;

-- A reported pending booking stays cancellable until start despite its notice period.
update public.shops set cancellation_notice_minutes=5760 where slug='web07-test';
select pg_temp.reserve('c',11,true);
update public.shops set cancellation_notice_minutes=0 where slug='web07-test';
select pg_temp.reserve('d',12,true);
select pg_temp.reserve('e',13,true);
set local role service_role;
do $$
declare result jsonb;
begin
  result := public.r5_confirmation(repeat('c',64),true);
  if (result->>'cancelBefore')::timestamptz is distinct from (result->>'startsAt')::timestamptz
  then raise exception 'Reported pending deadline'; end if;
  result := public.customer_cancel(repeat('c',64));
  if not coalesce(result @> '{"status":"cancelled","depositStatus":"reported","followup":"review_needed","account":null}',false)
  then raise exception 'Reported transfer not preserved'; end if;
  -- Three other active bookings (b, d, e) keep three slots each.
  if (select count(*) from public.occupied_slots where shop_id='fa000000-0000-4000-8000-000000000011') <> 9
  then raise exception 'Cancellation released another booking'; end if;
end;
$$;
reset role;

set local role authenticated;
set local request.jwt.claims='{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
do $$
declare b public.bookings;
begin
  select shop_id,id into strict b.shop_id,b.id from public.bookings where shop_id='fa000000-0000-4000-8000-000000000011'
    and (starts_at at time zone 'Asia/Seoul')::time='12:00';
  if public.r7_record(b.shop_id,b.id,1,'confirm',5000,null,true,gen_random_uuid()) is distinct from 'deposit_verified'
  then raise exception 'Fixture approval failed'; end if;
end;
$$;
reset role;
do $$
declare b public.bookings;
begin
  perform public.customer_cancel(repeat('d',64));
  select * into strict b from public.bookings where confirmation_token_hash=decode(repeat('d',64),'hex');
  if b.status <> 'cancelled' or b.deposit_status <> 'verified' or b.money_followup_status <> 'review_needed'
    or b.deposit_verified_by is distinct from 'fa000000-0000-4000-8000-000000000001' or b.deposit_verified_at is null
    or (select array_agg(event_type order by event_type) from public.booking_events where booking_id=b.id)
      is distinct from array['cancelled','created','deposit_verified']
    or exists (select from public.occupied_slots where booking_id=b.id)
  then raise exception 'Verified transfer or audit changed'; end if;
  if public.r7_record(b.shop_id,b.id,3,'no_refund',0,'Reviewed',true,gen_random_uuid()) is distinct from 'no_refund_recorded'
    or public.customer_cancel(repeat('d',64))->>'followup' is distinct from 'resolved_recorded'
  then raise exception 'Replay reopened manual review'; end if;
  if not coalesce(public.customer_cancel(repeat('e',64)) @>
    '{"status":"cancelled","depositStatus":"awaiting_transfer","followup":"review_needed","account":null,"canReport":true}',false)
    or public.r5_confirmation(repeat('e',64),true)->>'canReport' is distinct from 'false'
  then raise exception 'Awaiting transfer or late report failed'; end if;
end;
$$;

-- Every customer event has one R8 inbox item and job, including the replayed booking.
do $$
begin
  if (select count(*) from public.booking_events e
    join r8_private.inbox i on (i.shop_id,i.booking_id,i.kind,i.dedupe_key)=(e.shop_id,e.booking_id,e.event_type,'event:'||e.id)
    join r8_private.jobs j on (j.shop_id,j.notification_id)=(i.shop_id,i.id)
    where e.shop_id='fa000000-0000-4000-8000-000000000011' and e.event_type='cancelled' and e.actor_kind='customer') <> 4
  then raise exception 'Missing cancellation notifications'; end if;
end;
$$;

-- Inject a failure at the last write. No partial booking, slots, events or notifications may survive.
select pg_temp.reserve('f',14);
create function pg_temp.reject_job() returns trigger language plpgsql as $$
begin
  raise exception using errcode='P0701', message='Fixture failure';
end;
$$;
create trigger reject_job before insert on r8_private.jobs for each row execute function pg_temp.reject_job();
do $$
declare b public.bookings;
begin
  begin
    perform public.customer_cancel(repeat('f',64));
    raise exception 'Expected job failure';
  exception when sqlstate 'P0701' then null;
  end;
  select * into strict b from public.bookings where confirmation_token_hash=decode(repeat('f',64),'hex');
  if b.status <> 'confirmed' or b.revision <> 1
    or (select count(*) from public.occupied_slots where booking_id=b.id) <> 3
    or (select count(*) from public.booking_events where booking_id=b.id) <> 1
    or (select count(*) from r8_private.inbox where booking_id=b.id) <> 1
  then raise exception 'Partial cancellation after job failure'; end if;
end;
$$;
drop trigger reject_job on r8_private.jobs;

do $$
declare endpoint text;
begin
  foreach endpoint in array array['public.customer_cancel(text)','public.r5_confirmation(text,boolean)'] loop
    if has_function_privilege('anon',endpoint,'execute') or has_function_privilege('authenticated',endpoint,'execute')
      or not has_function_privilege('service_role',endpoint,'execute')
      or not exists (select from pg_proc where oid=endpoint::regprocedure and prosecdef and 'search_path=""'=any(proconfig))
    then raise exception 'Unexpected RPC grant or search path'; end if;
  end loop;
end;
$$;

create function pg_temp.denied() returns void language plpgsql as $$
begin
  perform public.customer_cancel(repeat('f',64));
  raise exception 'Direct cancel granted';
exception when insufficient_privilege then null;
end;
$$;
set local role anon;
select pg_temp.denied();
set local role authenticated;
select pg_temp.denied();
set local request.jwt.claims='{"sub":"fa000000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';
select pg_temp.denied();
reset role;

-- A closed customer window does not constrain the owner.
set local role authenticated;
set local request.jwt.claims='{"sub":"fa000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
do $$
declare target uuid;
begin
  select id into strict target from public.bookings where shop_id='fa000000-0000-4000-8000-000000000011'
    and (starts_at at time zone 'Asia/Seoul')::time='10:00' and status='confirmed';
  perform public.r6_change('fa000000-0000-4000-8000-000000000011',target,1,'cancel',null,'Fixture',gen_random_uuid());
end;
$$;
reset role;
do $$
declare b public.bookings;
begin
  select * into strict b from public.bookings where confirmation_token_hash=decode(repeat('b',64),'hex');
  if b.status <> 'cancelled' or exists (select from public.occupied_slots where booking_id=b.id)
    or exists (select from r8_private.inbox where booking_id=b.id and kind='cancelled')
    or not exists (select from public.booking_events where booking_id=b.id and actor_kind='owner' and event_type='cancelled')
  then raise exception 'Owner cancellation changed'; end if;
end;
$$;

-- A reported booking after start stays pending for owner review, without customer cancellation.
select pg_temp.reserve('9',15,true);
do $$
declare b public.bookings;
begin
  perform public.r5_confirmation(repeat('9',64),true);
  update public.bookings set starts_at=starts_at-interval '3 days', ends_at=ends_at-interval '3 days',
    occupied_until=occupied_until-interval '3 days', created_at=created_at-interval '3 days',
    deposit_due_at=deposit_due_at-interval '3 days'
    where confirmation_token_hash=decode(repeat('9',64),'hex') returning * into strict b;
  update public.occupied_slots set slot_start=slot_start-interval '3 days' where booking_id=b.id;
  if not coalesce(public.customer_cancel(repeat('9',64)) @>
    '{"status":"pending_deposit","depositStatus":"reported","cancelResult":"closed","cancelBefore":null}',false)
    or (select count(*) from public.occupied_slots where booking_id=b.id) <> 3
    or (select count(*) from public.booking_events where booking_id=b.id) <> 2
  then raise exception 'Started reported booking changed'; end if;
end;
$$;

-- Request quotas. A null client is a deployment without a trusted IP header.
-- Counters reset each minute, so never start this block at the end of one.
select pg_sleep(61 - extract(second from clock_timestamp())) where extract(second from clock_timestamp()) > 50;
select pg_temp.reserve('8',16);
create function pg_temp.allowed(operation text, token text, client text, attempts integer)
returns bigint language sql as $$
  select count(*) filter (where public.r9_allow_booking(operation,null,client,repeat(token,64)) = 'allowed')
  from generate_series(1,attempts)
$$;
do $$
declare
  shop constant uuid := 'fa000000-0000-4000-8000-000000000011';
  links constant text[] := array['a','b','c','d','e','f','9','8'];
begin
  -- Unknown links are refused without debiting the shop or allocating a link counter.
  if public.r9_allow_booking('cancel',null,null,repeat('0',64)) <> 'missing'
  then raise exception 'Unknown link admitted'; end if;
  if exists (select from r9_private.shop_quota where shop_id=shop)
    or exists (select from r5_private.rate_buckets where bucket = 50000 + 4*4096 + (hashtext(repeat('0',64)) & 4095))
  then raise exception 'Unknown link debited a quota'; end if;

  -- Exhausting reports leaves cancellation and confirmation available.
  if (select sum(pg_temp.allowed('report',link,null,20)) from unnest(links) link) <> 45
    or public.r9_allow_booking('report',null,null,repeat('8',64)) <> 'limited'
    or pg_temp.allowed('cancel','a',null,1) <> 1 or pg_temp.allowed('confirm','a',null,1) <> 1
  then raise exception 'Reports consumed the cancellation quota'; end if;

  -- One link stops at its own limit. Its rejected attempts do not debit the shop.
  if pg_temp.allowed('cancel','b',null,100) <> 6 or pg_temp.allowed('confirm','b',null,200) <> 24
  then raise exception 'One link exceeded its own limit'; end if;
  if (select used from r9_private.shop_quota where shop_id=shop and operation=4) <> 7
    or (select used from r9_private.shop_quota where shop_id=shop and operation=2) <> 25
    or pg_temp.allowed('cancel','c',null,1) <> 1 or pg_temp.allowed('confirm','c',null,1) <> 1
  then raise exception 'One link blocked other customers'; end if;

  -- A trusted address stays limited across links, before the link and the shop are debited.
  if pg_temp.allowed('cancel','d',repeat('1',64),3) + pg_temp.allowed('cancel','e',repeat('1',64),3) <> 6
    or pg_temp.allowed('cancel','f',repeat('1',64),20) <> 0
  then raise exception 'Client limit bypassed'; end if;
  if (select used from r9_private.shop_quota where shop_id=shop and operation=4) <> 14
    or pg_temp.allowed('cancel','f',repeat('2',64),20) <> 6
  then raise exception 'Rejected client debited the link or shop'; end if;
  if pg_temp.allowed('cancel','f',repeat('3',64),3) <> 0
  then raise exception 'Changing address reset the link limit'; end if;

  -- The shop and service-wide limits still apply to many links.
  if 20 + (select sum(pg_temp.allowed('cancel',link,null,20)) from unnest(links) link) <> 45
    or pg_temp.allowed('confirm','8',null,1) <> 1
  then raise exception 'Shop limit for cancellation missing'; end if;
  delete from r9_private.shop_quota where shop_id=shop;
  delete from r5_private.rate_buckets where bucket between 50000 and 70479;
  update r5_private.rate_buckets set used=360 where bucket=19004;
  if not found or pg_temp.allowed('cancel','a',null,1) <> 0
  then raise exception 'Service-wide limit for cancellation missing'; end if;
end;
$$;

rollback;
select 'WEB-07 customer cancellation checks passed' as result;
