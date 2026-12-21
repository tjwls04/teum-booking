-- Included only inside a rollback-only transaction with populated fixture flows.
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
end $$;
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
  if total<>(case when current_setting('teum.lookup_version',true)='15' then 7 when current_setting('teum.lookup_version',true)='16' then 10 else 11 end) then raise exception 'FIND-18 endpoint count'; end if;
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
-- Observe default-deny RLS independently of the ACL, inside this rollback only.
grant usage on schema lookup_private to authenticated,anon;
grant select on lookup_private.flows to authenticated,anon;
set local role anon;
do $$ begin if exists(select from lookup_private.flows) then raise exception 'anon RLS'; end if; end $$;
set local role authenticated;
do $$ begin if exists(select from lookup_private.flows) then raise exception 'authenticated RLS'; end if; end $$;
reset role;
revoke select on lookup_private.flows from authenticated,anon;
revoke usage on schema lookup_private from authenticated,anon;
