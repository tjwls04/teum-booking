-- OWN-08 · Run on the isolated local stack. All fixtures roll back.
begin;

insert into auth.users (id,email,email_confirmed_at) values
  ('f6400000-0000-4000-8000-000000000001','correction-a@example.invalid',now()),
  ('f6400000-0000-4000-8000-000000000002','correction-b@example.invalid',now());
insert into public.shops (id,owner_user_id,slug,name) values
  ('f6400000-0000-4000-8000-000000000011','f6400000-0000-4000-8000-000000000001','correction-a','Fixture A'),
  ('f6400000-0000-4000-8000-000000000012','f6400000-0000-4000-8000-000000000002','correction-b','Fixture B');
insert into public.services (id,shop_id,name,duration_minutes,buffer_minutes,price_krw,deposit_krw) values
  ('f6400000-0000-4000-8000-000000000021','f6400000-0000-4000-8000-000000000011','Fixture service',30,15,30000,5000);

insert into public.bookings (
  id,shop_id,service_id,source,customer_name,customer_phone,starts_at,ends_at,occupied_until,
  status,deposit_status,service_revision,shop_policy_revision,service_name,duration_minutes,buffer_minutes,
  price_krw,deposit_krw,cancellation_notice_minutes,cancellation_policy,deposit_policy,
  deposit_bank_name,deposit_account_number,deposit_account_holder,deposit_due_at,deposit_verified_at,
  deposit_verified_by,idempotency_key,request_hash,created_at
)
select id::uuid,'f6400000-0000-4000-8000-000000000011','f6400000-0000-4000-8000-000000000021',
  'manual','Fixture customer','01000000000', starts_at, starts_at + interval '30 min', starts_at + interval '45 min',
  status, deposit_status, 1,1,'Fixture service',30,15,30000,5000,0,'Fixture cancellation','Fixture deposit',
  'Fixture bank','123456','Fixture holder',starts_at - interval '1 hour',
  case when deposit_status = 'verified' then starts_at - interval '2 hours' end,
  case when deposit_status = 'verified' then 'f6400000-0000-4000-8000-000000000001'::uuid end,
  gen_random_uuid(),decode(repeat('00',32),'hex'),starts_at - interval '3 hours'
from (values
  ('f6400000-0000-4000-8000-000000000031',0,'completed','verified'),
  ('f6400000-0000-4000-8000-000000000032',1,'confirmed','verified'),
  ('f6400000-0000-4000-8000-000000000033',2,'pending_deposit','awaiting_transfer'),
  ('f6400000-0000-4000-8000-000000000034',3,'cancelled','awaiting_transfer'),
  ('f6400000-0000-4000-8000-000000000035',4,'expired','awaiting_transfer')
) fixture(id,offset_hours,status,deposit_status)
cross join lateral (select timestamptz '2026-01-05 10:00+09' + make_interval(hours => offset_hours) as starts_at) slot;

insert into public.occupied_slots (shop_id,booking_id,slot_start)
select b.shop_id,b.id,slot
from public.bookings b
cross join lateral generate_series(b.starts_at,b.occupied_until - interval '15 min',interval '15 min') slot
where b.shop_id = 'f6400000-0000-4000-8000-000000000011'
  and b.status in ('completed','confirmed','pending_deposit');

insert into public.booking_events (shop_id,booking_id,event_type,event_key,actor_kind,actor_user_id,details,created_at)
select shop_id,id,event_type,event_key::uuid,'owner',deposit_verified_by,details,starts_at
from public.bookings
cross join (values
  ('deposit_verified','f6400000-0000-4000-8000-000000000041','{"amount_krw":5000}'::jsonb),
  ('completed','f6400000-0000-4000-8000-000000000042','{"previous_status":"confirmed"}'::jsonb)
) history(event_type,event_key,details)
where id = 'f6400000-0000-4000-8000-000000000031';

create temp table correction_before_bookings as
select * from public.bookings where shop_id = 'f6400000-0000-4000-8000-000000000011';
create temp table correction_before_slots as
select * from public.occupied_slots where shop_id = 'f6400000-0000-4000-8000-000000000011';
create temp table correction_before_events as
select * from public.booking_events where shop_id = 'f6400000-0000-4000-8000-000000000011';
create temp table correction_time as select clock_timestamp() as lower_bound;

create function pg_temp.force_correction_event_failure()
returns trigger language plpgsql as $$
begin
  if new.event_key = 'f6400000-0000-4000-8000-000000000043'
    and current_setting('teum.verify_correction_failure',true) = 'on' then
    raise exception 'forced_correction_event_failure';
  end if;
  return new;
end;
$$;
create trigger verify_correction_failure before insert on public.booking_events
for each row execute function pg_temp.force_correction_event_failure();

do $$
declare endpoint constant regprocedure := 'public.r6_correct_status(uuid,uuid,uuid,integer,text,text,uuid)'::regprocedure;
begin
  if has_function_privilege('anon',endpoint,'EXECUTE')
    or has_function_privilege('authenticated',endpoint,'EXECUTE')
    or not has_function_privilege('service_role',endpoint,'EXECUTE')
    or not exists (select from pg_proc where oid = endpoint and prosecdef and 'search_path=""' = any(proconfig))
  then raise exception 'Correction RPC security configuration mismatch'; end if;
end;
$$;

do $$
declare
  caller record;
  owner_id constant uuid := 'f6400000-0000-4000-8000-000000000001';
  other_id constant uuid := 'f6400000-0000-4000-8000-000000000002';
  shop constant uuid := 'f6400000-0000-4000-8000-000000000011';
  booking constant uuid := 'f6400000-0000-4000-8000-000000000031';
begin
  for caller in select * from (values ('anon',null::uuid),('authenticated',owner_id),('authenticated',other_id))
    roles(role_name,actor) loop
    perform set_config('role',caller.role_name,true);
    perform set_config('request.jwt.claims',
      jsonb_build_object('role',caller.role_name,'sub',caller.actor,'is_anonymous',false)::text,true);
    begin
      perform public.r6_correct_status(owner_id,shop,booking,1,'no_show','Fixture reason',gen_random_uuid());
      raise exception 'Direct caller could correct booking';
    exception when insufficient_privilege then
      if sqlerrm <> 'permission denied for function r6_correct_status' then raise; end if;
    end;
  end loop;
end;
$$;
reset role;

set local role service_role;
do $$
declare
  a constant uuid := 'f6400000-0000-4000-8000-000000000001';
  b constant uuid := 'f6400000-0000-4000-8000-000000000002';
  shop constant uuid := 'f6400000-0000-4000-8000-000000000011';
  other_shop constant uuid := 'f6400000-0000-4000-8000-000000000012';
  booking constant uuid := 'f6400000-0000-4000-8000-000000000031';
  original_key constant uuid := 'f6400000-0000-4000-8000-000000000042';
  first_key constant uuid := 'f6400000-0000-4000-8000-000000000043';
  second_key constant uuid := 'f6400000-0000-4000-8000-000000000044';
  invalid record;
begin
  begin
    perform public.r6_correct_status(b,shop,booking,1,'no_show','Cross shop',gen_random_uuid());
    raise exception 'Different owner could correct booking';
  exception when insufficient_privilege then
    if sqlerrm <> 'r4_owner' then raise; end if;
  end;
  begin
    perform public.r6_correct_status(b,other_shop,booking,1,'no_show','Cross booking',gen_random_uuid());
    raise exception 'Owner could correct booking from a different shop';
  exception when insufficient_privilege then
    if sqlerrm <> 'r6_missing' then raise; end if;
  end;

  for invalid in select * from (values
    (booking,'no_show',null,'22023','r6_input'),
    (booking,'no_show',E' \t ','22023','r6_input'),
    (booking,'no_show',repeat('가',201),'22023','r6_input'),
    (booking,'no_show',E'a\nb','22023','r6_input'),
    (booking,'confirmed','Fixture reason','22023','r6_input'),
    (booking,'completed','Fixture reason','PT409','r6_state'),
    ('f6400000-0000-4000-8000-000000000032'::uuid,'no_show','Fixture reason','PT409','r6_state'),
    ('f6400000-0000-4000-8000-000000000033'::uuid,'no_show','Fixture reason','PT409','r6_state'),
    ('f6400000-0000-4000-8000-000000000034'::uuid,'no_show','Fixture reason','PT409','r6_state'),
    ('f6400000-0000-4000-8000-000000000035'::uuid,'no_show','Fixture reason','PT409','r6_state')
  ) cases(id,target,reason,code,message) loop
    begin
      perform public.r6_correct_status(a,shop,invalid.id,1,invalid.target,invalid.reason,gen_random_uuid());
      raise exception 'Invalid correction was accepted';
    exception when sqlstate '22023' or sqlstate 'PT409' then
      if sqlstate <> invalid.code or sqlerrm <> invalid.message then raise; end if;
    end;
  end loop;

  begin
    perform public.r6_correct_status(a,shop,booking,1,'no_show','Fixture reason',original_key);
    raise exception 'Initial outcome key was reused for correction';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'r6_key' then raise; end if;
  end;
  perform set_config('teum.verify_correction_failure','on',true);
  begin
    perform public.r6_correct_status(a,shop,booking,1,'no_show',' Fixture first ',first_key);
    raise exception 'Forced correction event error did not propagate';
  exception when raise_exception then
    if sqlerrm <> 'forced_correction_event_failure' then raise; end if;
  end;
  if not exists (select from public.bookings where id = booking and status = 'completed' and revision = 1)
    or exists (select from public.booking_events where booking_id = booking and event_key = first_key)
  then raise exception 'Failed correction changed booking or event'; end if;

  perform set_config('teum.verify_correction_failure','off',true);
  perform public.r6_correct_status(a,shop,booking,1,'no_show',' Fixture first ',first_key);
  if not exists (select from public.bookings where id = booking and status = 'no_show' and revision = 2) then
    raise exception 'First correction did not update status and revision';
  end if;
  begin
    perform public.r6_correct_status(a,shop,booking,1,'no_show','Different reason',first_key);
    raise exception 'Changed correction payload reused key';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'r6_key' then raise; end if;
  end;
  begin
    perform public.r6_correct_status(a,shop,booking,1,'completed','Fixture second',gen_random_uuid());
    raise exception 'Stale correction was accepted';
  exception when sqlstate 'PT409' then
    if sqlerrm <> 'r6_stale' then raise; end if;
  end;

  perform public.r6_correct_status(a,shop,booking,2,'completed',repeat('가',200),second_key);
  perform public.r6_correct_status(a,shop,booking,1,'no_show','Fixture first',first_key);
end;
$$;
reset role;

do $$
declare
  shop constant uuid := 'f6400000-0000-4000-8000-000000000011';
  booking constant uuid := 'f6400000-0000-4000-8000-000000000031';
  owner_id constant uuid := 'f6400000-0000-4000-8000-000000000001';
begin
  if exists (
    select from correction_before_bookings before
    left join public.bookings after using (id)
    where (to_jsonb(before) - 'revision') is distinct from (to_jsonb(after) - 'revision')
      or after.revision is distinct from before.revision + case when before.id = booking then 2 else 0 end
  ) then raise exception 'Correction changed booking data outside the expected revision'; end if;
  if exists (
    (select * from correction_before_slots except all select * from public.occupied_slots where shop_id = shop)
    union all
    (select * from public.occupied_slots where shop_id = shop except all select * from correction_before_slots)
  ) then raise exception 'Correction changed occupied slots'; end if;
  if exists (select * from correction_before_events except all select * from public.booking_events where shop_id = shop)
    or (select count(*) from public.booking_events where shop_id = shop) <> 4
  then raise exception 'Correction changed existing history or duplicated events'; end if;
  if not exists (
    select from public.booking_events where booking_id = booking and shop_id = shop and actor_kind = 'owner'
      and actor_user_id = owner_id and event_key = 'f6400000-0000-4000-8000-000000000043'
      and event_type = 'corrected_to_no_show' and created_at >= (select lower_bound from correction_time)
      and created_at <= clock_timestamp()
      and details @> '{"previous_status":"completed","new_status":"no_show","reason":"Fixture first"}'
  ) or not exists (
    select from public.booking_events where booking_id = booking and shop_id = shop and actor_kind = 'owner'
      and actor_user_id = owner_id and event_key = 'f6400000-0000-4000-8000-000000000044'
      and event_type = 'corrected_to_completed' and created_at >= (select lower_bound from correction_time)
      and created_at <= clock_timestamp()
      and details @> jsonb_build_object('previous_status','no_show','new_status','completed','reason',repeat('가',200))
  ) then raise exception 'Correction audit fields are missing'; end if;
  if exists (select from r8_private.inbox where shop_id = shop)
    or exists (select from r8_private.jobs where shop_id = shop)
  then raise exception 'Correction produced a notification'; end if;
end;
$$;

rollback;
select 'Owner status correction checks passed' as result;
