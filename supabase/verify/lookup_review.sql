begin;
-- LOOKUP_FIXTURE
update lookup_private.send_control set sending_enabled=true;
do $$
declare a jsonb; t uuid; v text; deadline timestamptz:=clock_timestamp()+interval '30 minutes';
begin
  a:=pg_temp.ask(20,30);
  if not (a ? 'attempt') then raise exception 'missing fixture'; end if;
  insert into lookup_private.rate_limits(kind,subject,seconds,starts_at,blocked_until,ends_at,failures)
    values(6,pg_temp.h(43),1800,'epoch',deadline,deadline,array_fill(clock_timestamp(),array[5]));
  if public.lookup_claim_send((a->>'attempt')::uuid,pg_temp.uid(30),1) is not null
    then raise exception 'R-01 claimed'; end if;
  if not exists(select from lookup_private.send_attempts where state='skipped')
    then raise exception 'R-01 pending claim'; end if;
  for i in 1..5 loop
    v:=public.lookup_verify(pg_temp.ticket(30,1,'verify',81),pg_temp.uid(1),'find-1','가 A','01000000000',
      pg_temp.h(41),pg_temp.h(42),pg_temp.h(101),pg_temp.h(60),pg_temp.h(61),pg_temp.h(62));
    if v is distinct from (case when i=5 then 'locked' else 'invalid' end)
      then raise exception 'R-01 pre-block code'; end if;
  end loop;
  if exists(select from lookup_private.sessions) or exists(select from lookup_private.session_bookings)
    or (select blocked_until from lookup_private.rate_limits where kind=6) is distinct from deadline
    then raise exception 'R-01 grant or extension'; end if;
  a:=pg_temp.ask(21,31);
  if a->>'status' is distinct from 'accepted' or a ? 'attempt' or pg_temp.ask(21,31) is distinct from a
    then raise exception 'R-01 replay'; end if;
  update lookup_private.flows set issued_at=now()-interval '61 seconds' where id=pg_temp.uid(31);
  a:=pg_temp.ask(22,31,2);
  if a->>'status' is distinct from 'accepted' or a ? 'attempt'
    or exists(select from lookup_private.flows where code_hmac is not null)
    or (select count(*) from lookup_private.send_attempts)<>1
    or (select sum(used) from lookup_private.send_budgets)<>2
    then raise exception 'R-01 resend cost'; end if;
  if pg_temp.ask(23,32)->>'status' is distinct from 'limited' then raise exception 'R-01 phone quota'; end if;
  -- Expire tickets while the flow itself is still live.
  t:=pg_temp.ticket(33,1,'request',82);
  update lookup_private.tickets set expires_at=clock_timestamp() where id=t;
  a:=public.lookup_request(t,pg_temp.uid(25),pg_temp.uid(1),'find-1','가 A','01000000000',
    pg_temp.h(41),pg_temp.h(42),pg_temp.h(43),pg_temp.h(101));
  if a->>'status' is distinct from 'invalid' or exists(select from lookup_private.tickets where id=t)
    then raise exception 'R-02 expired request ticket'; end if;
  t:=pg_temp.ticket(31,2,'verify',81);
  update lookup_private.tickets set expires_at=clock_timestamp() where id=t;
  v:=public.lookup_verify(t,pg_temp.uid(1),'find-1','가 A','01000000000',
    pg_temp.h(41),pg_temp.h(42),pg_temp.h(102),pg_temp.h(60),pg_temp.h(61),pg_temp.h(62));
  if v is distinct from 'restart' or exists(select from lookup_private.tickets where id=t)
    then raise exception 'R-02 expired verify ticket'; end if;
  update lookup_private.flows set issued_at=now()-interval '24 hours' where id=pg_temp.uid(31);
  if pg_temp.ask(24,31,3,'가 A',82)->>'status' is distinct from 'invalid'
    then raise exception 'R-02 expired flow'; end if;
end $$;
-- Rotation after IP admission must not degrade to a quota or OTP error.
do $$
declare req uuid:=pg_temp.ticket(34,1,'request',83); auth uuid:=pg_temp.ticket(31,2,'verify',81);
  a jsonb; v text;
begin
  update lookup_private.send_control set otp_version=2;
  a:=public.lookup_request(req,pg_temp.uid(26),pg_temp.uid(1),'find-1','가 A','01000000000',
    pg_temp.h(41),pg_temp.h(42),pg_temp.h(43),pg_temp.h(101));
  v:=public.lookup_verify(auth,pg_temp.uid(1),'find-1','가 A','01000000000',
    pg_temp.h(41),pg_temp.h(42),pg_temp.h(102),pg_temp.h(60),pg_temp.h(61),pg_temp.h(62));
  if a is distinct from '{"status":"unavailable"}'::jsonb or v is distinct from 'unavailable'
    or exists(select from lookup_private.tickets where id in (req,auth))
    or exists(select from lookup_private.sessions) or (select sum(used) from lookup_private.send_budgets)<>2
    then raise exception 'R-04 rotation during admission'; end if;
end $$;
rollback;
select 'lookup review checks passed' as result;
