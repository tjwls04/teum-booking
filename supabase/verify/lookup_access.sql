begin;
-- LOOKUP_FIXTURE
update lookup_private.send_control set sending_enabled=true;
create function pg_temp.verify(f int,g int,c int,s int,n text default '가 A',proof int default 40)
returns text language sql as $$
 select public.lookup_verify(pg_temp.ticket(f,g,'verify',81,proof),pg_temp.uid(1),'find-1',n,'01000000000',
   pg_temp.h(41),pg_temp.h(42),pg_temp.h(c),pg_temp.h(s),pg_temp.h(s+1),pg_temp.h(s+2))
$$;
set local role service_role;
do $$
declare a jsonb; ticket uuid; answer text;
begin
  perform pg_temp.ask(20,30);
  perform pg_temp.ask(21,31,1,'Missing');
  a:=public.lookup_admit_ip('verify',pg_temp.h(81),1,1,pg_temp.uid(30),1,pg_temp.h(40));
  ticket:=(a->>'ticket')::uuid;
  if a->>'challenge' is distinct from encode(sha256(uuid_send(ticket)||pg_temp.h(101)),'hex')
    or a::text like '%'||encode(pg_temp.h(101),'hex')||'%'
  then raise exception 'FIND-40 challenge'; end if;
  for i in 1..5 loop
    answer:=pg_temp.verify(31,1,101,60,'Missing');
    if answer is distinct from (case when i=5 then 'locked' else 'invalid' end)
      then raise exception 'FIND-58 decoy'; end if;
  end loop;
  if pg_temp.verify(30,1,101,60,'가 A',99) is distinct from 'restart'
    or pg_temp.verify(30,1,101,60,'Other') is distinct from 'restart'
    or pg_temp.verify(30,1,0,60) is distinct from 'invalid'
  then raise exception 'FIND-65 proof'; end if;
end $$;
reset role;
do $$ begin
  if (select failed_count from lookup_private.flows where id=pg_temp.uid(30))<>1
    or (select cardinality(failures) from lookup_private.rate_limits where kind=6) is distinct from 1
    then raise exception 'FIND-65 isolation'; end if;
end $$;
set local role service_role;
do $$ begin
  if pg_temp.verify(30,1,101,60) is distinct from 'verified'
    or pg_temp.verify(30,1,101,70) is distinct from 'restart' then raise exception 'FIND-12/13 consume'; end if;
end $$;
reset role;
select pg_temp.reserve(14);
do $$
declare b public.bookings; t timestamptz:=clock_timestamp(); s lookup_private.sessions;
begin
  select * into strict s from lookup_private.sessions;
  if (select count(*) from lookup_private.session_bookings)<>2 or s.expires_at<>s.issued_at+interval '30 min'
    or exists(select from lookup_private.flows where code_hmac is not null) then raise exception 'FIND-01/12 grants'; end if;
  for b in select * from public.bookings loop
    if lookup_private.authorized_booking(s.token_hash,s.context_hash,b.shop_id,b.id,pg_temp.h(62),t)
      is distinct from (b.idempotency_key in (pg_temp.uid(10),pg_temp.uid(11)))
    then raise exception 'FIND-14/15/57 scope'; end if;
  end loop;
  if not lookup_private.session_live(s,s.expires_at-interval '1 microsecond')
    or lookup_private.session_live(s,s.expires_at) or lookup_private.session_live(s,s.expires_at+interval '1 microsecond')
  then raise exception 'FIND-16 session'; end if;
end $$;
set local role service_role;
select public.lookup_revoke(pg_temp.h(60),pg_temp.h(61),pg_temp.uid(1));
reset role;
do $$ begin
  if exists(select from lookup_private.sessions where revoked_at is null)
    or exists(select from lookup_private.session_bookings) then raise exception 'FIND-19 revoke'; end if;
end $$;
-- Fresh flows. Ordinary failures persist, an injected grant failure must not consume the code.
do $$ declare t timestamptz:=clock_timestamp(); begin
  if not lookup_private.live_code(t,t+interval '3 minutes'-interval '1 microsecond')
    or lookup_private.live_code(t,t+interval '3 minutes') or lookup_private.live_code(t,t+interval '3 minutes 0.000001 second')
    or lookup_private.can_resend(t,t+interval '59.999999 seconds')
    or not lookup_private.can_resend(t,t+interval '60 seconds')
    or not lookup_private.can_resend(t,t+interval '60.000001 seconds')
  then raise exception 'FIND-09/11 exact times'; end if;
end $$;
delete from lookup_private.rate_limits;
select pg_temp.ask(22,32);
alter table lookup_private.session_bookings add constraint injected check(false) not valid;
do $$ begin
  begin
    perform pg_temp.verify(32,1,101,70);
    raise exception 'FIND-55 grant failure missing';
  exception when check_violation then null; end;
  if not exists(select from lookup_private.flows where id=pg_temp.uid(32) and closed_at is null and code_hmac is not null)
    or (select count(*) from lookup_private.sessions)<>1 then raise exception 'FIND-55 consumed on error'; end if;
end $$;
alter table lookup_private.session_bookings drop constraint injected;
do $$ declare until_t timestamptz; a jsonb; begin
  for i in 1..4 loop
    if pg_temp.verify(32,1,0,70)<>'invalid' then raise exception 'FIND-10 early lock'; end if;
  end loop;
  if pg_temp.ask(23,32,2)->>'status'<>'limited' then raise exception 'FIND-11 early resend'; end if;
  update lookup_private.flows set issued_at=clock_timestamp()-interval '61 seconds' where id=pg_temp.uid(32);
  a:=pg_temp.ask(24,32,2);
  if not (a ? 'attempt') or pg_temp.verify(32,1,101,70)<>'restart'
    or pg_temp.verify(32,2,101,70)<>'locked' then raise exception 'FIND-10 resend reset'; end if;
  select blocked_until into strict until_t from lookup_private.rate_limits where kind=6;
  if until_t is null or pg_temp.verify(32,2,102,70)<>'locked'
    or (select blocked_until from lookup_private.rate_limits where kind=6)<>until_t
  then raise exception 'FIND-65 extended lock'; end if;
end $$;
-- A valid code may end with zero current grants. Personal confirmation links stay usable.
delete from lookup_private.rate_limits;
select pg_temp.ask(25,33);
update public.bookings set status='cancelled' where shop_id=pg_temp.uid(1);
do $$ begin
  if pg_temp.verify(33,1,101,90) is distinct from 'verified' then raise exception 'FIND-02 zero'; end if;
  if exists(select from lookup_private.session_bookings)
    or not exists(select from public.bookings where confirmation_token_hash=pg_temp.h(10))
    or public.r5_confirmation(encode(pg_temp.h(10),'hex'),false) is null
    then raise exception 'FIND-02/04 link'; end if;
  perform lookup_private.cleanup('sessions');
  if not exists(select from lookup_private.sessions where token_hash=pg_temp.h(90))
    then raise exception 'FIND-56 active'; end if;
end $$;
-- Shops cannot be crossed even with a valid session ID. A stale session is dead before cleanup.
do $$ declare s lookup_private.sessions; begin
  select * into strict s from lookup_private.sessions where token_hash=pg_temp.h(90);
  begin
    insert into lookup_private.session_bookings select s.id,s.shop_id,id from public.bookings where shop_id=pg_temp.uid(2);
    raise exception 'FIND-14 crossed FK';
  exception when foreign_key_violation then null; end;
  update lookup_private.sessions set issued_at=now()-interval '31 minutes',expires_at=now()-interval '1 minute'
    where id=s.id returning * into s;
  if lookup_private.session_live(s,clock_timestamp()) then raise exception 'FIND-56 expired'; end if;
  perform lookup_private.cleanup('sessions');
  if exists(select from lookup_private.sessions) then raise exception 'FIND-56 session retention'; end if;
end $$;
rollback;
select 'lookup access checks passed' as result;
