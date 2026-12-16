-- DATA-01. Include misattributed slots referencing either fixture's records.
with bookings as (select * from public.bookings where shop_id in ('@a','@b')),
blocks as (select * from public.blocks where shop_id in ('@a','@b')),
expected as (
  select shop_id,starts_at+make_interval(mins=>m),id,null::uuid
  from bookings cross join lateral generate_series(0,duration_minutes+buffer_minutes-1,15) m
  where status not in ('cancelled','expired')
  union all
  select shop_id,t,null::uuid,id from blocks
  cross join lateral generate_series(starts_at,ends_at-interval '15min',interval '15min') t
  where released_at is null
), actual as (
  select shop_id,slot_start,booking_id,block_id from public.occupied_slots
  where shop_id in ('@a','@b') or booking_id in (select id from bookings) or block_id in (select id from blocks)
), events as (select * from public.booking_events where shop_id in ('@a','@b')),
inbox as (select * from r8_private.inbox where shop_id in ('@a','@b')),
jobs as (select * from r8_private.jobs where shop_id in ('@a','@b'))
select
  (select count(*) from (table expected except all table actual) missing),
  (select count(*) from (table actual except all table expected) extra),
  (select count(*) from bookings b where ends_at<>starts_at+make_interval(mins=>duration_minutes)
    or occupied_until<>ends_at+make_interval(mins=>buffer_minutes)
    or (select count(*) from events e where e.shop_id=b.shop_id and e.booking_id=b.id
      and e.event_type='created' and e.event_key=b.idempotency_key)<>1),
  (select count(*) from actual where num_nonnulls(booking_id,block_id)<>1),
  (select count(*) from (select shop_id,slot_start from actual group by 1,2 having count(*)>1) duplicates),
  (select count(*) from events e left join inbox i
    on (i.shop_id,i.booking_id,i.kind,i.dedupe_key)=(e.shop_id,e.booking_id,e.event_type,'event:'||e.id)
    left join jobs j on j.shop_id=i.shop_id and j.notification_id=i.id
    where (e.event_type in ('created','deposit_reported','expired','deposit_reported_late')
      or (e.event_type='cancelled' and e.actor_kind='customer')) and j.notification_id is null),
  (select count(*) from bookings),(select count(*) from blocks),(select count(*) from actual),
  (select count(*) from events),(select count(*) from inbox),(select count(*) from jobs);
