begin;
do $$ begin
  if (select sending_enabled from lookup_private.send_control) is distinct from false then raise exception 'enabled by default'; end if;
  begin
    insert into lookup_private.send_budgets values ('month','2026-12-01',901);
    raise exception 'month cap';
  exception when check_violation then null; end;
  begin
    insert into lookup_private.send_budgets values ('day','2026-12-01',41);
    raise exception 'day cap';
  exception when check_violation then null; end;
end $$;
-- LOOKUP_FIXTURE
update lookup_private.send_control set sending_enabled=true;
select pg_temp.ask(20,30);
select pg_temp.ask(21,31);
-- LOOKUP_PERMISSIONS
update lookup_private.flows set issued_at=now()-interval '25 hours' where id=pg_temp.uid(30);
update lookup_private.requests set issued_at=now()-interval '25 hours' where request_key=pg_temp.uid(20);
update lookup_private.send_attempts set approved_at=now()-interval '25 hours' where flow_id=pg_temp.uid(30);
insert into lookup_private.rate_limits(kind,subject,seconds,starts_at,ends_at)
  values(1,pg_temp.h(600),60,now()-interval '26 hours',now()-interval '25 hours');
do $$ declare job text; begin
  for i in 1..2 loop
    foreach job in array array['codes','sessions','tickets','requests','flows','limits','attempts','budgets'] loop
      perform lookup_private.cleanup(job);
    end loop;
    perform lookup_private.reconcile();
  end loop;
  if (select count(*) from lookup_private.flows where code_hmac is not null)<>1
    or (select count(*) from lookup_private.requests)<>1
    or not exists(select from lookup_private.send_attempts where state='skipped' and flow_id is null and claim is null)
    or exists(select from lookup_private.rate_limits where subject=pg_temp.h(600))
    or not exists(select from lookup_private.rate_limits where used>0)
    or (select sum(used) from lookup_private.send_budgets)<>4 then raise exception 'FIND-56 retention'; end if;
end $$;
update lookup_private.send_control set otp_version=2;
do $$ begin
 if exists(select from lookup_private.flows where code_hmac is not null)
   or public.lookup_admit_ip('request',pg_temp.h(90),1,1,pg_temp.uid(50),1,pg_temp.h(40)) is distinct from '{"status":"unavailable"}'::jsonb
 then raise exception 'FIND-69 old OTP'; end if;
end $$;
update lookup_private.send_control set identity_version=2;
do $$ begin
 if public.lookup_admit_ip('request',pg_temp.h(90),2,2,pg_temp.uid(50),1,pg_temp.h(40)) is distinct from '{"status":"unavailable"}'::jsonb
   or (select sum(used) from lookup_private.send_budgets)<>4
 then raise exception 'FIND-69 rotation bypass'; end if;
end $$;
insert into lookup_private.send_budgets values
  ('day',lookup_private.period_start(now(),'day')-1,1),
  ('day',lookup_private.period_start(now(),'day')-91,5),
  ('month',lookup_private.period_start(now(),'month')-interval '12 months',30);
update lookup_private.send_attempts set approved_at=((lookup_private.period_start(now(),'day')-1)+time '12:00')
  at time zone 'Asia/Seoul' where flow_id is null;
insert into lookup_private.send_attempts(request_key,generation,approved_at,state,finished_at)
  values(gen_random_uuid(),1,now()-interval '91 days','uncertain',now()-interval '91 days');
select lookup_private.cleanup('attempts'),lookup_private.cleanup('budgets');
do $$ begin
 for i in 1..2 loop
   if not exists(select from lookup_private.reconcile() where approved=1 and attempts=1 and skipped=1)
     or (select sum(used) from lookup_private.send_budgets)<>5
     or (select count(*) from lookup_private.send_attempts)<>2
   then raise exception 'FIND-56/69 costs'; end if;
 end loop;
end $$;
rollback;
select 'lookup security checks passed' as result;
