-- The runner created this disposable PostgreSQL instance and proved all lookup tables empty.
begin;
do $$ begin
  if current_setting('application_name') !~ '^s56-[0-9a-f-]{36}$' or current_setting('teum.isolated_lookup',true) is distinct from 'owned' then
    raise exception 'isolated runner required';
  end if;
end $$;
delete from lookup_private.session_bookings;
delete from lookup_private.sessions;
delete from lookup_private.send_attempts;
delete from lookup_private.tickets;
delete from lookup_private.requests;
delete from lookup_private.flows;
delete from lookup_private.rate_limits;
delete from lookup_private.send_budgets;
update lookup_private.send_control set sending_enabled=false;
commit;
