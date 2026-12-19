begin;
-- LOOKUP_FIXTURE
do $$
declare t timestamptz:='2027-01-01 00:00+09';
begin
  if lookup_private.period_start(t-interval '1 microsecond','month')<>date '2026-12-01'
    or lookup_private.period_start(t-interval '1 microsecond','day')<>date '2026-12-31'
    or lookup_private.period_start(t,'month')<>date '2027-01-01'
    or lookup_private.period_start(t+interval '1 microsecond','day')<>date '2027-01-01'
  then raise exception 'FIND-38 KST'; end if;
end $$;
update lookup_private.send_control set sending_enabled=true;
set local role service_role;
do $$
declare a jsonb; c uuid; id uuid;
begin
  a:=pg_temp.ask(20,30);
  id:=(a->>'attempt')::uuid;
  if id is null or a->>'status'<>'accepted'
    or pg_temp.ask(20,30) ? 'attempt'
    or pg_temp.ask(20,30,1,'Other')->>'status' is distinct from 'invalid'
    or pg_temp.ask(21,31,1,'Missing')->>'status' is distinct from 'accepted'
  then raise exception 'FIND-08/31/32 request'; end if;
  c:=public.lookup_claim_send(id,pg_temp.uid(30),1);
  if c is null or public.lookup_claim_send(id,pg_temp.uid(30),1) is not null
    or not public.lookup_finish_send(id,c,'uncertain',null)
    or public.lookup_finish_send(id,c,'rejected',null)
  then raise exception 'FIND-33/34 claim'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from lookup_private.send_attempts where state='uncertain')<>1
    or (select sum(used) from lookup_private.send_budgets) is distinct from 2::bigint
    or (select count(*) from lookup_private.flows where code_hmac is null)<>1
    or (select count(*) from lookup_private.flows where code_hmac is not null)<>1
    or (select sum(used) from lookup_private.rate_limits where kind=1 and seconds=86400)<>4
    or (select sum(used) from lookup_private.rate_limits where kind=3 and seconds=86400)<>2
  then raise exception 'FIND-08/58 counters'; end if;
end $$;
delete from lookup_private.rate_limits;
alter table lookup_private.send_attempts add constraint injected check(false) not valid;
do $$ begin
  begin
    perform pg_temp.ask(28,38);
    raise exception 'FIND-55 missing attempt failure';
  exception when check_violation then null; end;
  if (select sum(used) from lookup_private.send_budgets)<>2 or exists(select from lookup_private.flows where flows.id=pg_temp.uid(38))
    then raise exception 'FIND-55 approval not atomic'; end if;
end $$;
alter table lookup_private.send_attempts drop constraint injected;
do $$ declare a jsonb; id uuid; claim uuid; begin
  a:=pg_temp.ask(28,38);
  id:=(a->>'attempt')::uuid;
  claim:=public.lookup_claim_send(id,pg_temp.uid(38),1);
  update lookup_private.flows set issued_at=clock_timestamp()-interval '61 seconds' where flows.id=pg_temp.uid(38);
  a:=pg_temp.ask(29,38,2);
  if not public.lookup_finish_send(id,claim,'rejected',null) then raise exception 'FIND-37 finish'; end if;
  if not exists(select from lookup_private.flows where flows.id=pg_temp.uid(38) and code_hmac=pg_temp.h(102))
  then raise exception 'FIND-54 late rejection'; end if;
  id:=(a->>'attempt')::uuid;
  claim:=public.lookup_claim_send(id,pg_temp.uid(38),2);
  if not public.lookup_finish_send(id,claim,'rejected',null) then raise exception 'FIND-37 finish'; end if;
  if exists(select from lookup_private.flows where flows.id=pg_temp.uid(38) and code_hmac is not null)
  then raise exception 'FIND-37 definitive rejection'; end if;
end $$;
-- Rollback-only fixtures near the real limits. The RPC always uses production caps.
delete from lookup_private.rate_limits;
do $$ declare i int; result text; begin
  for i in 1..16 loop
    if (pg_temp.ticket(100+i,1,'verify',88) is null)<>(i>15) then raise exception 'FIND-60 verify IP'; end if;
  end loop;
  for i in 1..6 loop
    if (pg_temp.ticket(200+i,1,'request',89) is null)<>(i>5) then raise exception 'FIND-60 ingress'; end if;
  end loop;
  update lookup_private.rate_limits set used=15 where kind=1 and seconds=86400;
  delete from lookup_private.rate_limits where seconds=600;
  if pg_temp.ticket(300,1,'request',89) is not null then raise exception 'FIND-60 IP day'; end if;
  for i in 1..4 loop
    result:=pg_temp.ask(200+i,300+i,1,'Missing'||i,900+i)->>'status';
    if result is distinct from (case when i>3 then 'limited' else 'accepted' end)
      then raise exception 'FIND-36 phone'; end if;
  end loop;
  delete from lookup_private.rate_limits where kind=3 and seconds=600;
  if pg_temp.ask(205,305,1,'Missing',905)->>'status' is distinct from 'accepted' then raise exception 'FIND-60 fifth'; end if;
  delete from lookup_private.rate_limits where kind=3 and seconds=600;
  update lookup_private.rate_limits set used=0 where kind=5;
  if pg_temp.ask(206,306,1,'Missing',906)->>'status' is distinct from 'limited' then raise exception 'FIND-60 phone day'; end if;
  delete from lookup_private.rate_limits where kind=3;
  update lookup_private.rate_limits set used=5 where kind=5;
  if pg_temp.ask(207,307,1,'Missing',907)->>'status' is distinct from 'limited' then raise exception 'FIND-60 global'; end if;
end $$;
delete from lookup_private.rate_limits;
update lookup_private.send_budgets set used=case period when 'month' then 900 else 40 end;
do $$ begin
  if pg_temp.ask(300,400)->>'status' is distinct from 'stopped'
    or pg_temp.ask(301,401,1,'Missing')->>'status' is distinct from 'stopped'
    or not exists(select from lookup_private.flows where id=pg_temp.uid(30) and code_hmac is not null)
  then raise exception 'FIND-35 exhaustion'; end if;
end $$;
-- Old calendar-day approvals can never be claimed on the new day.
do $$ declare t timestamptz:='2027-01-01 00:00:00+09'; a uuid; begin
  if lookup_private.same_window(t-interval '1 microsecond',t,60)
    or not lookup_private.same_window(t,t+interval '1 microsecond',60)
    or lookup_private.period_start(t,'day')<>date '2027-01-01'
    or lookup_private.period_start(t+interval '1 microsecond','month')<>date '2027-01-01'
    then raise exception 'FIND-38 rollover'; end if;
  update lookup_private.send_attempts set state='approved',finished_at=null,approved_at=now()-interval '24 hours'
    where flow_id=pg_temp.uid(30) returning id into a;
  if public.lookup_claim_send(a,pg_temp.uid(30),1) is not null then raise exception 'FIND-38 late send'; end if;
  if not exists(select from lookup_private.send_attempts where id=a and state='skipped')
    then raise exception 'FIND-38 skip'; end if;
end $$;
delete from lookup_private.rate_limits;
update lookup_private.send_budgets set used=0;
do $$ declare result jsonb; begin
  result:=pg_temp.ask(420,421,1,'Missing');
  update lookup_private.flows set issued_at=clock_timestamp()-interval '61 seconds' where id=pg_temp.uid(421);
  result:=pg_temp.ask(422,421,2,'Missing');
  if result->>'status' is distinct from 'accepted' or result ? 'attempt'
    or (select sum(used) from lookup_private.send_budgets)<>0
    or not exists(select from lookup_private.flows where id=pg_temp.uid(421) and generation=2 and code_hmac is null)
  then raise exception 'FIND-58 resend'; end if;
end $$;
rollback;
select 'lookup admission checks passed' as result;
