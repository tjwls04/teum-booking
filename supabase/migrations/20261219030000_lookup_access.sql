-- S7-9D. No client-selected grants, clock or success flag.
create function lookup_private.session_live(s lookup_private.sessions,t timestamptz)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(s.revoked_at is null and s.issued_at<=t and t<s.expires_at,false)
$$;

-- F/G must lock the session, shop and (for actions) booking in order, then call at DB time.
create function lookup_private.authorized_booking(p_token bytea,p_context bytea,p_shop uuid,
  p_booking uuid,p_binding bytea,t timestamptz)
returns boolean language sql stable set search_path='' as $$
  select exists(
    select from lookup_private.sessions s
    join lookup_private.session_bookings g on (g.shop_id,g.session_id)=(s.shop_id,s.id)
    join public.shops sh on sh.id=s.shop_id and sh.slug=s.slug
    join public.bookings b on (b.shop_id,b.id)=(g.shop_id,g.booking_id)
    where s.token_hash=p_token and s.context_hash=p_context and s.shop_id=p_shop and b.id=p_booking
      and lookup_private.session_live(s,t) and lookup_private.classify(b,t) is not null
      and s.identity_snapshot=lookup_private.tag(p_binding,p_shop,b.customer_name,b.customer_phone))
$$;

create function lookup_private.close_session(p_id uuid,t timestamptz)
returns void language plpgsql set search_path='' as $$
begin
  update lookup_private.sessions set revoked_at=t where id=p_id and revoked_at is null;
  delete from lookup_private.session_bookings where session_id=p_id;
end $$;

create function public.lookup_revoke(p_token bytea,p_context bytea,p_shop uuid)
returns void language plpgsql security definer set search_path='' as $$
declare sid uuid;
begin
  select id into sid from lookup_private.sessions
    where token_hash=p_token and context_hash=p_context and shop_id=p_shop for update;
  if found then perform lookup_private.close_session(sid,clock_timestamp()); end if;
end $$;

create function public.lookup_abandon_flow(p_flow uuid,p_proof bytea,p_browser bytea)
returns void language sql security definer set search_path='' as $$
  update lookup_private.flows set closed_at=clock_timestamp(),code_hmac=null
  where id=p_flow and proof=p_proof and browser_hash=p_browser and closed_at is null
$$;

create function public.lookup_verify(p_ticket uuid,p_shop uuid,p_slug text,p_name text,p_phone text,
  p_browser bytea,p_identity bytea,p_candidate bytea,p_token bytea,p_context bytea,p_binding bytea)
returns text language plpgsql security definer set search_path='' as $$
declare
  a lookup_private.tickets; f lookup_private.flows; r lookup_private.rate_limits;
  n text; ph text; ident bytea; number_tag bytea; t timestamptz; matched boolean;
  recent timestamptz[]; locked boolean; prev uuid; sid uuid;
begin
  delete from lookup_private.tickets where id=p_ticket and op='verify' returning * into a;
  if not found or a.expires_at<=clock_timestamp() or p_shop is null or p_slug is null
    or octet_length(p_browser) is distinct from 32 or octet_length(p_identity) is distinct from 32
    or octet_length(p_candidate) is distinct from 32 or octet_length(p_token) is distinct from 32
    or octet_length(p_context) is distinct from 32 or octet_length(p_binding) is distinct from 32
  then return 'invalid'; end if;
  select * into n,ph from lookup_private.identity(p_name,p_phone);
  if not found then return 'invalid'; end if;
  ident:=lookup_private.tag(p_identity,p_shop,n,ph);
  select phone_tag into number_tag from lookup_private.flows where id=a.flow_id and shop_id=p_shop
    and slug=p_slug and browser_hash=p_browser and identity_tag=ident and proof=a.proof;
  if not found then return 'invalid'; end if;

  -- Lock the rolling number limit before the flow. A decoy never advances the limit.
  insert into lookup_private.rate_limits(kind,subject,seconds,starts_at,ends_at)
    values(6,number_tag,1800,'epoch',clock_timestamp()+interval '30 minutes') on conflict do nothing;
  select * into strict r from lookup_private.rate_limits where kind=6 and subject=number_tag
    and seconds=1800 and starts_at='epoch' for update;
  perform from lookup_private.send_control where identity_version=a.identity_version and otp_version=a.otp_version
    and resume_after<=clock_timestamp() for share;
  if not found then return 'invalid'; end if;
  select * into f from lookup_private.flows where id=a.flow_id and shop_id=p_shop and slug=p_slug
    and proof=a.proof and browser_hash=p_browser and identity_tag=ident and phone_tag=number_tag
    and generation=a.generation and otp_version=a.otp_version and identity_version=a.identity_version for update;
  if not found then return 'invalid'; end if;
  t:=clock_timestamp();
  matched:=sha256(uuid_send(a.id)||p_candidate)
    =sha256(uuid_send(a.id)||coalesce(f.code_hmac,sha256(uuid_send(gen_random_uuid()))));
  if f.failed_count>=5 or r.blocked_until>t then return 'locked'; end if;
  if a.expires_at<=t or f.closed_at is not null or not lookup_private.live_code(f.issued_at,t)
    then return 'invalid'; end if;
  if not matched or f.code_hmac is null then
    locked:=f.failed_count=4;
    update lookup_private.flows set failed_count=f.failed_count+1,
      code_hmac=case when not locked then f.code_hmac end,
      closed_at=case when locked then t end where id=f.id;
    if f.code_hmac is not null then
      recent:=array(select v from unnest(r.failures) v where v>t-interval '30 minutes')||t;
      update lookup_private.rate_limits set failures=recent,
        blocked_until=case when cardinality(recent)>=5 then t+interval '30 minutes' end,
        ends_at=t+interval '30 minutes'
      where kind=6 and subject=number_tag and seconds=1800 and starts_at='epoch';
      locked:=locked or cardinality(recent)>=5;
    end if;
    return case when locked then 'locked' else 'invalid' end;
  end if;

  perform pg_advisory_xact_lock(7902,hashtext(encode(p_browser,'hex')));
  select id into prev from lookup_private.sessions where browser_hash=p_browser and revoked_at is null for update;
  perform from public.shops where id=p_shop and slug=p_slug for update;
  if not found then return 'invalid'; end if;
  perform from public.bookings b where b.shop_id=p_shop and b.source='online'
    and b.customer_phone=ph and b.customer_name=n order by b.id for update;
  t:=clock_timestamp();
  if t>=a.expires_at or not lookup_private.live_code(f.issued_at,t) then return 'invalid'; end if;
  if prev is not null then perform lookup_private.close_session(prev,t); end if;
  update lookup_private.flows set code_hmac=null,closed_at=t where id=f.id;
  insert into lookup_private.sessions(shop_id,slug,token_hash,browser_hash,context_hash,identity_snapshot,issued_at,expires_at)
    values(p_shop,p_slug,p_token,p_browser,p_context,lookup_private.tag(p_binding,p_shop,n,ph),t,t+interval '30 minutes')
    returning id into sid;
  insert into lookup_private.session_bookings(session_id,shop_id,booking_id)
    select sid,p_shop,id from lookup_private.eligible_bookings(p_shop,n,ph,t) id order by id;
  return 'verified';
end $$;

revoke all on all functions in schema lookup_private from public,anon,authenticated,service_role;
revoke all on function public.lookup_revoke(bytea,bytea,uuid),public.lookup_abandon_flow(uuid,bytea,bytea),
  public.lookup_verify(uuid,uuid,text,text,text,bytea,bytea,bytea,bytea,bytea,bytea)
  from public,anon,authenticated,service_role;
grant execute on function public.lookup_revoke(bytea,bytea,uuid),public.lookup_abandon_flow(uuid,bytea,bytea),
  public.lookup_verify(uuid,uuid,text,text,text,bytea,bytea,bytea,bytea,bytea,bytea) to service_role;
notify pgrst,'reload schema';

-- Rotation is a DB-owner operation. A new identity namespace cannot reset current quotas.
create function lookup_private.rotate_keys() returns trigger language plpgsql set search_path='' as $$
begin
  if new.identity_version<old.identity_version or new.otp_version<old.otp_version then
    raise exception 'lookup_version';
  end if;
  new.resume_after:=old.resume_after;
  if new.identity_version<>old.identity_version then
    new.resume_after:=clock_timestamp()+interval '24 hours';
  end if;
  if new.identity_version<>old.identity_version or new.otp_version<>old.otp_version then
    update lookup_private.flows set code_hmac=null,closed_at=clock_timestamp() where closed_at is null;
  end if;
  return new;
end $$;
create trigger lookup_rotate before update on lookup_private.send_control
  for each row execute function lookup_private.rotate_keys();

-- One kind per owner transaction. No booking writes. Expiration is enforced independently.
create function lookup_private.cleanup(job text)
returns integer language plpgsql set search_path='' as $$
declare t timestamptz:=clock_timestamp(); n integer; removed integer; today date:=lookup_private.period_start(t,'day');
begin
  case job
  when 'tickets' then
    delete from lookup_private.tickets where id in (select id from lookup_private.tickets
      where expires_at<=t order by expires_at,id limit 500 for update skip locked);
  when 'requests' then
    delete from lookup_private.requests where request_key in (select request_key from lookup_private.requests
      where issued_at<=t-interval '24 hours' order by issued_at,request_key limit 500 for update skip locked);
  when 'codes' then
    update lookup_private.flows set code_hmac=null where id in (select id from lookup_private.flows
      where code_hmac is not null and issued_at<=t-interval '3 minutes'
      order by issued_at,id limit 500 for update skip locked);
  when 'flows' then
    delete from lookup_private.flows where id in (select id from lookup_private.flows f
      where coalesce(closed_at,issued_at)<=t-interval '24 hours'
      and not exists(select from lookup_private.send_attempts a where a.flow_id=f.id and a.state='claimed')
      order by id limit 500 for update skip locked);
  when 'sessions' then
    delete from lookup_private.sessions where id in (select id from lookup_private.sessions
      where least(expires_at,revoked_at)<=t order by id limit 500 for update skip locked);
  when 'limits' then
    delete from lookup_private.rate_limits where ctid in (select ctid from lookup_private.rate_limits
      where ends_at<=t and (blocked_until is null or blocked_until<=t)
      order by ends_at limit 1000 for update skip locked);
  when 'attempts' then
    update lookup_private.send_attempts set state=case state when 'claimed' then 'uncertain' else 'skipped' end,
      claim=null,finished_at=t where id in (select id from lookup_private.send_attempts
        where state in ('claimed','approved') and approved_at<=t-interval '5 minutes'
        order by id limit 500 for update skip locked);
    get diagnostics n=row_count;
    delete from lookup_private.send_attempts where id in (select id from lookup_private.send_attempts
      where approved_at<=t-interval '2160 hours' order by id limit 500 for update skip locked);
    get diagnostics removed=row_count; return n+removed;
  when 'budgets' then
    delete from lookup_private.send_budgets where ctid in (select ctid from lookup_private.send_budgets
      where (period='day' and starts_on<=today-90)
        or (period='month' and starts_on<=lookup_private.period_start(t,'month')-interval '12 months')
      order by period,starts_on limit 500 for update skip locked);
  else raise exception 'lookup_cleanup_kind';
  end case;
  get diagnostics n=row_count;
  return n;
end $$;

-- Daily reconciliation is a repeatable readout. The monthly counter IS the anonymous total.
create function lookup_private.reconcile()
returns table(day date,approved int,attempts bigint,accepted bigint,rejected bigint,uncertain bigint,skipped bigint)
language sql stable set search_path='' as $$
  select b.starts_on,b.used,count(a.id),count(*) filter(where a.state='accepted'),
    count(*) filter(where a.state='rejected'),count(*) filter(where a.state='uncertain'),
    count(*) filter(where a.state='skipped')
  from lookup_private.send_budgets b left join lookup_private.send_attempts a
    on a.approved_at>=b.starts_on::timestamp at time zone 'Asia/Seoul'
    and a.approved_at<(b.starts_on+1)::timestamp at time zone 'Asia/Seoul'
  where b.period='day' and b.starts_on<lookup_private.period_start(statement_timestamp(),'day')
    and b.starts_on>lookup_private.period_start(statement_timestamp(),'day')-90
  group by b.starts_on,b.used order by b.starts_on
$$;
revoke all on all functions in schema lookup_private from public,anon,authenticated,service_role;
