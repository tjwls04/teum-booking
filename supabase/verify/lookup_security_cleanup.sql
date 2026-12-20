begin;
do $$
declare r regclass; a text;
begin
  foreach r in array array['lookup_private.flows'::regclass,'lookup_private.sessions'::regclass,
    'lookup_private.session_bookings'::regclass,'lookup_private.requests'::regclass,
    'lookup_private.rate_limits'::regclass,'lookup_private.send_control'::regclass,
    'lookup_private.send_budgets'::regclass,'lookup_private.send_attempts'::regclass,
    'lookup_private.tickets'::regclass] loop
    if not (select relrowsecurity from pg_class where oid=r) then raise exception 'RLS disabled'; end if;
    foreach a in array array['anon','authenticated','service_role'] loop
      if has_schema_privilege(a,'lookup_private','usage')
        or has_table_privilege(a,r,'select,insert,update,delete,truncate')
        or has_any_column_privilege(a,r,'select,insert,update')
      then raise exception 'FIND-18 private grants'; end if;
    end loop;
  end loop;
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
do $$ declare f record; total int:=0; begin
  for f in select oid,proname,prosecdef,proconfig,pronamespace='public'::regnamespace endpoint
    from pg_proc where pronamespace='lookup_private'::regnamespace
    or (pronamespace='public'::regnamespace and left(proname,7)='lookup_') loop
    if exists(select from pg_proc p, lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
      where p.oid=f.oid and acl.grantee=0 and acl.privilege_type='EXECUTE')
      or has_function_privilege('anon',f.oid,'execute') or has_function_privilege('authenticated',f.oid,'execute')
      or has_function_privilege('service_role',f.oid,'execute')<>f.endpoint or f.prosecdef<>f.endpoint
      or ('search_path=""'=any(f.proconfig)) is not true then raise exception 'FIND-18 function grants'; end if;
    if f.endpoint then total:=total+1; end if;
  end loop;
  if total<>7 then raise exception 'FIND-18 endpoint count'; end if;
end $$;
create function pg_temp.denied() returns void language plpgsql as $$
begin
  begin perform from lookup_private.sessions; raise exception 'session leak';
  exception when insufficient_privilege then null; end;
  begin delete from lookup_private.rate_limits; raise exception 'limit write';
  exception when insufficient_privilege then null; end;
  begin perform lookup_private.cleanup('flows'); raise exception 'cleanup exposed';
  exception when insufficient_privilege then null; end;
  begin update public.bookings set customer_name='changed'; raise exception 'FIND-67 identity write';
  exception when insufficient_privilege then null; end;
  if current_user<>'service_role' then
    begin perform public.lookup_revoke(null,null,null); raise exception 'RPC exposed';
    exception when insufficient_privilege then null; end;
  end if;
end $$;
set local role anon;
select pg_temp.denied();
set local role authenticated;
set local "request.jwt.claims"='{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
select pg_temp.denied();
do $$ begin if (select count(*) from public.bookings)<>3 then raise exception 'owner A RLS'; end if; end $$;
set local "request.jwt.claims"='{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';
select pg_temp.denied();
do $$ begin if (select count(*) from public.bookings)<>1 then raise exception 'owner B RLS'; end if; end $$;
set local role service_role;
select pg_temp.denied();
reset role;
update lookup_private.send_control set sending_enabled=true;
select pg_temp.ask(20,30);
select pg_temp.ask(21,31);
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
-- Observe default-deny RLS independently of the ACL, inside this rollback only.
grant usage on schema lookup_private to authenticated,anon;
grant select on lookup_private.flows to authenticated,anon;
set local role anon;
do $$ begin if exists(select from lookup_private.flows) then raise exception 'anon RLS'; end if; end $$;
set local role authenticated;
do $$ begin if exists(select from lookup_private.flows) then raise exception 'authenticated RLS'; end if; end $$;
reset role;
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
