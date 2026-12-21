begin;
-- LOOKUP_FIXTURE
set local role authenticated;
set local "request.jwt.claims"='{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
select public.r6_manual(pg_temp.uid(1),pg_temp.uid(1),1,1,
 (((now() at time zone 'Asia/Seoul')::date+2)+time '15:00') at time zone 'Asia/Seoul',
 '가 A','01000000000','phone',pg_temp.uid(15));
reset role;
update public.services set is_public=false;
update lookup_private.send_control set sending_enabled=true;
select pg_temp.ask(20,30);
create function pg_temp.listing(ctx int default 61,browser int default 41,slug text default 'find-1')
returns jsonb language sql as $$
  select public.lookup_list(pg_temp.h(60),pg_temp.h(browser),pg_temp.h(ctx),slug,pg_temp.h(62))
$$;
set local role service_role;
do $$ begin
  if public.lookup_verify(pg_temp.ticket(30,1,'verify'),pg_temp.uid(1),'find-1','가 A','01000000000',
    pg_temp.h(41),pg_temp.h(42),pg_temp.h(101),pg_temp.h(60),pg_temp.h(61),pg_temp.h(62)) is distinct from 'verified'
    then raise exception 'FIND-01 session'; end if;
  if pg_temp.listing(65)->>'status'<>'expired' or pg_temp.listing(61,42)->>'status'<>'expired'
    or pg_temp.listing(61,41,'find-2')->>'status'<>'expired'
    or public.lookup_logout(pg_temp.h(60),pg_temp.h(41),pg_temp.h(70),'find-1',false)
    or public.lookup_logout(pg_temp.h(60),pg_temp.h(41),pg_temp.h(61),'find-1',true)
    then raise exception 'FIND-17 context'; end if;
end $$;
reset role;
update public.services set is_public=true;
select pg_temp.reserve(14);
do $$ declare a jsonb; s lookup_private.sessions; b public.bookings; t timestamptz; begin
  select * into strict s from lookup_private.sessions;
  a:=pg_temp.listing(); t:=(a->>'serverNow')::timestamptz;
  if (a->>'expiresAt')::timestamptz is distinct from s.expires_at or jsonb_array_length(a->'upcoming')<>2
    or (a->'ended')<>'[]' or a#>>'{upcoming,0,startsAt}'>=a#>>'{upcoming,1,startsAt}'
    or (a#>'{upcoming,0}') - array['bookingId','status','depositStatus','startsAt','serviceName']<>'{}'
    then raise exception 'FIND-01/40 summary'; end if;
  for b in select * from public.bookings loop
    if lookup_private.authorized_booking(s.token_hash,s.context_hash,b.shop_id,b.id,pg_temp.h(62),t)
      is distinct from (a->'upcoming' @> jsonb_build_array(jsonb_build_object('bookingId',b.id)))
      then raise exception 'FIND-14/15/45/57 parity'; end if;
  end loop;
  if not lookup_private.session_live(s,s.expires_at-interval '1 microsecond')
    or lookup_private.session_live(s,s.expires_at) or lookup_private.session_live(s,s.expires_at+interval '1 microsecond')
    then raise exception 'FIND-16 fixed'; end if;
end $$;
savepoint before_changes;
update public.shops set slug='former' where id=pg_temp.uid(1);
update public.shops set slug='find-1' where id=pg_temp.uid(2);
do $$ begin if pg_temp.listing()->>'status'<>'expired' then raise exception 'FIND-28 slug'; end if; end $$;
rollback to before_changes;
update public.bookings set customer_name='Other' where idempotency_key=pg_temp.uid(10);
update public.bookings set customer_phone='01000000001' where idempotency_key=pg_temp.uid(11);
do $$ begin if pg_temp.listing()->'upcoming'<>'[]' then raise exception 'FIND-67 current identity'; end if; end $$;
rollback to before_changes;
update public.bookings set status='pending_deposit',deposit_status='awaiting_transfer',deposit_krw=5000,
  deposit_bank_name='test',deposit_account_number='123',deposit_account_holder='fixture',
  deposit_due_at=now()-interval '1 hour',created_at=now()-interval '1 day' where idempotency_key=pg_temp.uid(10);
do $$ declare a jsonb; n bigint; e bigint; begin
  select count(*) into n from public.occupied_slots;
  select count(*) into e from public.booking_events;
  a:=pg_temp.listing();
  if a#>>'{ended,0,status}' is distinct from 'expired'
    or (select status from public.bookings where idempotency_key=pg_temp.uid(10))<>'pending_deposit'
    or n<>(select count(*) from public.occupied_slots) or e<>(select count(*) from public.booking_events)
    then raise exception 'FIND-23 read only'; end if;
  update public.bookings set deposit_status='reported' where idempotency_key=pg_temp.uid(10);
  if pg_temp.listing()#>>'{upcoming,0,depositStatus}' is distinct from 'reported'
    then raise exception 'FIND-24 reported'; end if;
end $$;
rollback to before_changes;
update public.bookings set status='cancelled',created_at=now()-interval '60 days'
  where idempotency_key in (pg_temp.uid(10),pg_temp.uid(11));
insert into public.booking_events(shop_id,booking_id,event_type,event_key,actor_kind,created_at)
select shop_id,id,'cancelled',gen_random_uuid(),'customer',now()-case when idempotency_key=pg_temp.uid(10)
  then interval '1 hour' else interval '2 hours' end from public.bookings where status='cancelled';
do $$ declare a jsonb; begin
  a:=pg_temp.listing();
  if jsonb_array_length(a->'ended')<>2 or a#>>'{ended,0,startsAt}'>=a#>>'{ended,1,startsAt}'
    then raise exception 'FIND-46 cancellation ordering'; end if;
  insert into public.booking_events(shop_id,booking_id,event_type,event_key,actor_kind,created_at)
    select shop_id,id,'cancelled',gen_random_uuid(),'customer',now()-interval '31 days'
    from public.bookings where status='cancelled';
  a:=pg_temp.listing();
  if a->>'status'<>'authenticated' or a->'upcoming'<>'[]' or a->'ended'<>'[]'
    then raise exception 'FIND-02 first cancellation'; end if;
end $$;
rollback to before_changes;
update lookup_private.sessions set issued_at=now()-interval '30 min',expires_at=now();
do $$ begin if pg_temp.listing()->>'status'<>'expired'
  or not public.lookup_logout(pg_temp.h(60),pg_temp.h(41),pg_temp.h(61),'find-1',true)
  then raise exception 'FIND-56 expiry without cleanup'; end if; end $$;
rollback to before_changes;
do $$ declare ok boolean; begin
  for i in 1..25 loop
    ok:=public.lookup_admit_session('list',pg_temp.h(99),pg_temp.h(60),pg_temp.h(41),pg_temp.h(61),'find-1');
    if ok is distinct from (i<=24) then raise exception 'FIND-35 list limit'; end if;
  end loop;
  if not public.lookup_admit_session('logout',pg_temp.h(99),pg_temp.h(60),pg_temp.h(41),pg_temp.h(61),'find-1')
    then raise exception 'FIND-19 independent limit'; end if;
  if not public.lookup_logout(pg_temp.h(60),pg_temp.h(41),pg_temp.h(61),'find-1',false)
    then raise exception 'FIND-19 close'; end if;
  if pg_temp.listing()->>'status'<>'expired' or exists(select from lookup_private.session_bookings)
    then raise exception 'FIND-19 logout'; end if;
  if public.r5_confirmation(encode(pg_temp.h(10),'hex'),false) is null
    or (select sum(used) from lookup_private.send_budgets)<>2 then raise exception 'FIND-04 link'; end if;
end $$;
rollback;
select 'lookup sessions checks passed' as result;
