begin;
do $$
declare t timestamptz := '2026-12-01 00:00+09'; edge timestamptz := t - interval '720 hours';
begin
  if lookup_private.booking_window('cancelled','not_required',edge,null,t,t) is distinct from 'ended'
    or lookup_private.booking_window('cancelled','not_required',edge-interval '1 microsecond',null,t,t) is not null
    or lookup_private.booking_window('cancelled','not_required',t,null,null,t) is not null
  then raise exception 'FIND-46/64 cancel window'; end if;
  if lookup_private.booking_window('cancelled','verified',t+interval '1 day',null,edge-interval '1 microsecond',t) is not null
    or lookup_private.booking_window('cancelled','not_required',null,null,t,t) is not null
    or lookup_private.booking_window('expired','verified',t,edge-interval '1 microsecond',null,t) is not null
    or lookup_private.booking_window('expired','verified',t,edge,null,t) is distinct from 'ended'
    or lookup_private.booking_window('pending_deposit','awaiting_transfer',t+interval '1 hour',t,null,t) is distinct from 'ended'
    or lookup_private.booking_window('pending_deposit','awaiting_transfer',t,null,null,t) is not null
    or lookup_private.booking_window('pending_deposit','reported',t+interval '1 hour',edge,null,t) is distinct from 'upcoming'
    or lookup_private.booking_window('pending_deposit','reported',edge-interval '1 second',edge,null,t) is not null
    or lookup_private.booking_window('confirmed','verified',edge+interval '1 microsecond',null,null,t) is distinct from 'ended'
    or lookup_private.booking_window('completed','verified',t+interval '1 hour',null,null,t) is distinct from 'ended'
    or lookup_private.booking_window('no_show','verified',edge-interval '1 microsecond',null,null,t) is not null
  then raise exception 'FIND-21/22/23/24 visit window'; end if;
  if not exists(select from lookup_private.identity('  가  A  ','010-0000 0000') where n='가  A' and ph='01000000000')
    or exists(select from lookup_private.identity('가','01000000000') where n='가')
    or exists(select from lookup_private.identity('가','0000'))
    or exists(select from lookup_private.identity('가',E'010\t00000000'))
    or exists(select from lookup_private.identity('가'||chr(160),'01000000000') where n<>r4_private.clean_text('가'||chr(160)))
  then raise exception 'FIND-03 identity'; end if;
end $$;
-- LOOKUP_FIXTURE
set local role authenticated;
set local "request.jwt.claims"='{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
select public.r6_manual(pg_temp.uid(1),pg_temp.uid(1),1,1,
 (((now() at time zone 'Asia/Seoul')::date+2)+time '15:00') at time zone 'Asia/Seoul',
 '가 A','01000000000','phone',pg_temp.uid(15));
reset role;
update public.services set is_public=false;
do $$ declare b public.bookings; t timestamptz:=clock_timestamp(); begin
  if (select count(*) from lookup_private.eligible_bookings(pg_temp.uid(1),'  가 A  ','010-0000-0000',t))<>2
    or exists(select from lookup_private.eligible_bookings(pg_temp.uid(1),'가 a','01000000000',t))
    or exists(select from lookup_private.eligible_bookings(pg_temp.uid(1),'가  A','01000000000',t))
    or exists(select from lookup_private.eligible_bookings(pg_temp.uid(1),'가 A','01000000001',t))
  then raise exception 'FIND-03/07/45 exact online scope'; end if;
  select * into strict b from public.bookings where idempotency_key=pg_temp.uid(10);
  update public.bookings set status='cancelled',created_at=t-interval '60 days'
    where id=b.id returning * into b;
  if lookup_private.classify(b,t) is not null then raise exception 'FIND-64 missing event'; end if;
  insert into public.booking_events(shop_id,booking_id,event_type,event_key,actor_kind,created_at)
    values(b.shop_id,b.id,'cancelled',gen_random_uuid(),'customer',t-interval '31 days'),
          (b.shop_id,b.id,'cancelled',gen_random_uuid(),'customer',t);
  if lookup_private.classify(b,t) is not null then raise exception 'FIND-46 first event'; end if;
end $$;
rollback;
select 'lookup eligibility checks passed' as result;
