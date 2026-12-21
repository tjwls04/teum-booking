begin;
-- LOOKUP_FIXTURE
update lookup_private.send_control set sending_enabled=true;
insert into public.shop_bank_accounts values (pg_temp.uid(1),'Fixture','123456','Fixture');
update public.shops set deposit_policy='Deposit',cancellation_policy='Cancel' where id=pg_temp.uid(1);
update public.services set deposit_krw=5000 where id=pg_temp.uid(1);
-- Use the current service revision when creating a deposit booking.
select public.r5_create('find-1',pg_temp.uid(1),
 (((now() at time zone 'Asia/Seoul')::date+2)+time '15:00') at time zone 'Asia/Seoul',
 (select revision from public.services where id=pg_temp.uid(1)),1,'가 A','01000000000','r5-privacy-v1',pg_temp.uid(15),encode(pg_temp.h(15),'hex'));
select pg_temp.ask(20,30);
select public.lookup_verify(pg_temp.ticket(30,1,'verify'),pg_temp.uid(1),'find-1','가 A','01000000000',
    pg_temp.h(41),pg_temp.h(42),pg_temp.h(101),pg_temp.h(60),pg_temp.h(61),pg_temp.h(62));
create function pg_temp.act(i integer,op text) returns jsonb language sql as $$
  select public.lookup_action(pg_temp.h(60),pg_temp.h(41),pg_temp.h(61),'find-1',pg_temp.h(62),
    coalesce((select id from public.bookings where idempotency_key=pg_temp.uid(i)),pg_temp.uid(i)),op)
$$;
do $$ declare a jsonb; b jsonb; op text; i int; begin
  foreach op in array array['confirm','report','cancel'] loop
    foreach i in array array[12,13,99] loop
      if pg_temp.act(i,op) is distinct from '{"status":"forbidden"}'::jsonb then raise exception 'FIND-14/15 foreign'; end if;
    end loop;
  end loop;
  if exists(select from public.booking_events where event_type<>'created') then raise exception 'foreign change'; end if;
  a:=pg_temp.act(15,'confirm')->'booking';
  b:=public.r5_confirmation(encode(pg_temp.h(15),'hex'),false);
  if a-'serverNow' is distinct from b-'serverNow' or a#>>'{account,number}' is distinct from '123456'
    then raise exception 'FIND-05 parity'; end if;
end $$;
savepoint paid;
do $$ declare a jsonb; b jsonb; begin
  a:=pg_temp.act(15,'report')->'booking';
  b:=public.r5_confirmation(encode(pg_temp.h(15),'hex'),true);
  if a-'serverNow' is distinct from b-'serverNow' or a->>'depositStatus'<>'reported'
    or a->>'status'<>'pending_deposit' or a->>'account' is not null or a->>'dueAt' is not null
    or (select count(*) from public.booking_events where event_type='deposit_reported')<>1
    then raise exception 'FIND-05/57 report'; end if;
  a:=pg_temp.act(15,'cancel')->'booking';
  b:=public.customer_cancel(encode(pg_temp.h(15),'hex'));
  if a->>'cancelResult'<>'cancelled' or b->>'cancelResult'<>'already_cancelled'
    or a-'serverNow'-'cancelResult' is distinct from b-'serverNow'-'cancelResult'
    or (select count(*) from public.booking_events where event_type='cancelled')<>1
    then raise exception 'FIND-06/57 cancel'; end if;
end $$;
rollback to paid;
select public.customer_cancel(encode(pg_temp.h(15),'hex'));
select public.r5_create('find-1',pg_temp.uid(1),
 (((now() at time zone 'Asia/Seoul')::date+2)+time '15:00') at time zone 'Asia/Seoul',
 (select revision from public.services where id=pg_temp.uid(1)),1,'가 A','01000000000','r5-privacy-v1',pg_temp.uid(16),encode(pg_temp.h(16),'hex'));
do $$ declare a jsonb; begin
  a:=pg_temp.act(15,'report')->'booking';
  perform public.r5_confirmation(encode(pg_temp.h(15),'hex'),true);
  perform pg_temp.act(15,'cancel');
  if a->>'status'<>'cancelled' or a->>'followup'<>'review_needed' or a->>'canReport'<>'false'
    or pg_temp.act(16,'cancel')->>'status'<>'forbidden'
    or (select count(*) from public.booking_events where event_type='deposit_reported_late')<>1
    or (select count(*) from public.occupied_slots where booking_id=(select id from public.bookings where idempotency_key=pg_temp.uid(16)))<>3
    then raise exception 'FIND-25 replacement'; end if;
end $$;
rollback to paid;
update public.bookings set deposit_due_at=created_at where idempotency_key=pg_temp.uid(15);
do $$ declare a jsonb; begin
  a:=pg_temp.act(15,'confirm')->'booking';
  if a->>'status' is distinct from 'expired' or a->>'account' is not null then raise exception 'FIND-23 expire'; end if;
  perform public.r5_confirmation(encode(pg_temp.h(15),'hex'),true);
  a:=pg_temp.act(15,'report')->'booking';
  if a->>'status'<>'expired' or a->>'canReport'<>'false'
    or (select count(*) from public.booking_events where event_type='deposit_reported_late')<>1
    then raise exception 'FIND-25 late'; end if;
  if has_function_privilege('service_role','r5_private.apply_customer_action(public.shops,public.bookings,timestamptz,text)','execute')
    then raise exception 'FIND-18 internal function'; end if;
end $$;
rollback;
select 'lookup actions checks passed' as result;
