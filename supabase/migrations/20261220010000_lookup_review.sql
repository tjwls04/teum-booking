-- S7-9D+E review R-01, R-02, R-04. Preserve signatures, rows and RPC boundaries.
create or replace function public.lookup_admit_ip(p_op text,p_ip bytea,p_identity_version int,p_otp_version int,
  p_flow uuid,p_generation int,p_proof bytea)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  t timestamptz:=clock_timestamp(); ok boolean; ticket uuid; verifier bytea;
begin
  if p_op is null or p_op not in ('request','resend','verify') or p_flow is null
    or octet_length(p_proof) is distinct from 32 or octet_length(p_ip) is distinct from 32
    or coalesce(p_generation,0)<1 or (p_op='request' and p_generation<>1) or (p_op='resend' and p_generation=1)
    then return null; end if;
  -- Malformed internal arguments and exhausted IP quotas retain the NULL refusal.
  if not exists(select from lookup_private.send_control where identity_version=p_identity_version
      and otp_version=p_otp_version and resume_after<=t)
    then return jsonb_build_object('status','unavailable'); end if;
  if p_op='verify' then
    ok:=lookup_private.hit(2,p_ip,60,15,t);
  else
    ok:=lookup_private.hit(1,p_ip,600,5,t);
    ok:=lookup_private.hit(1,p_ip,86400,15,t) and ok;
  end if;
  if not lookup_private.same_window(t,clock_timestamp(),60) then
    raise exception using errcode='40001',message='lookup_window';
  end if;
  if not ok then return null; end if;
  insert into lookup_private.tickets(op,flow_id,generation,proof,identity_version,otp_version,expires_at)
    values(p_op,p_flow,p_generation,p_proof,p_identity_version,p_otp_version,t+interval '30 seconds')
    returning id into ticket;
  if p_op='verify' then
    select code_hmac into verifier from lookup_private.flows where id=p_flow and proof=p_proof
      and generation=p_generation and otp_version=p_otp_version and closed_at is null
      and issued_at+interval '3 minutes'>t;
    -- E compares SHA256(UUID bytes || candidate MAC) in constant time. Never return the MAC.
    return jsonb_build_object('ticket',ticket,'challenge',
      encode(sha256(uuid_send(ticket)||coalesce(verifier,sha256(uuid_send(gen_random_uuid())))),'hex'));
  end if;
  return jsonb_build_object('ticket',ticket);
end $$;

create or replace function public.lookup_request(p_ticket uuid,p_key uuid,p_shop uuid,p_slug text,p_name text,p_phone text,
  p_browser bytea,p_identity bytea,p_number bytea,p_code bytea)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a lookup_private.tickets; old lookup_private.requests; f lookup_private.flows; ctl lookup_private.send_control;
  n text; ph text; ident bytea; fp bytea; ok boolean; matched boolean; attempt uuid;
  t timestamptz; final_t timestamptz; m date; d date; month_used int; day_used int;
  blocked timestamptz; outcome text:='invalid';
begin
  if p_key is null then return jsonb_build_object('status','invalid'); end if;
  perform pg_advisory_xact_lock(7901,hashtext(p_key::text));
  delete from lookup_private.tickets where id=p_ticket and op in ('request','resend') returning * into a;
  if not found or a.expires_at<=clock_timestamp() or p_shop is null or p_slug is null
    or octet_length(p_browser) is distinct from 32 or octet_length(p_identity) is distinct from 32
    or octet_length(p_number) is distinct from 32 or octet_length(p_code) is distinct from 32
  then return jsonb_build_object('status','invalid'); end if;
  select * into n,ph from lookup_private.identity(p_name,p_phone);
  if not found then return jsonb_build_object('status','invalid'); end if;
  ident:=lookup_private.tag(p_identity,p_shop,n,ph);
  fp:=sha256(ident||p_browser||a.proof||p_number||uuid_send(a.flow_id)||int4send(a.generation)||convert_to(p_slug,'UTF8'));
  select * into old from lookup_private.requests where request_key=p_key for update;
  if found then
    return jsonb_build_object('status',case when old.fingerprint=fp then old.outcome else 'invalid' end,
      'issued',old.issued_at);
  end if;
  if a.op='resend' and not exists(select from lookup_private.flows where id=a.flow_id
      and proof=a.proof and browser_hash=p_browser and identity_tag=ident and phone_tag=p_number
      and shop_id=p_shop and slug=p_slug and identity_version=a.identity_version)
    then return jsonb_build_object('status','invalid'); end if;

  t:=clock_timestamp();
  ok:=lookup_private.hit(3,p_number,600,3,t);
  ok:=lookup_private.hit(3,p_number,86400,5,t) and ok;
  -- Lock by key, then evaluate the block. Filtering on blocked_until before
  -- locking would miss the fifth failure in a concurrent uncommitted update.
  select blocked_until into blocked from lookup_private.rate_limits
    where kind=6 and subject=p_number and seconds=1800 and starts_at='epoch' for update;
  ok:=lookup_private.hit(4,uuid_send(p_shop),86400,30,t) and ok;
  ok:=lookup_private.hit(5,''::bytea,60,5,t) and ok;
  select * into strict ctl from lookup_private.send_control for share;
  m:=lookup_private.period_start(t,'month');
  d:=lookup_private.period_start(t,'day');
  <<admission>>
  begin
    if ctl.resume_after>t or ctl.identity_version<>a.identity_version or ctl.otp_version<>a.otp_version
      then return jsonb_build_object('status','unavailable'); end if;
    -- Keep the counters and lock order. Reject terminal states even at quota.
    -- A positive precheck never authorizes the operation: recheck under the flow lock below.
    if a.expires_at<=clock_timestamp() or (a.op='resend' and not exists(
      select from lookup_private.flows where id=a.flow_id and closed_at is null
        and generation=a.generation-1 and issued_at+interval '24 hours'>clock_timestamp()))
      then exit admission; end if;
    if not ctl.sending_enabled then outcome:='stopped'; exit admission; end if;
    if not ok then outcome:='limited'; exit admission; end if;
    insert into lookup_private.send_budgets values('month',m,0) on conflict do nothing;
    select used into strict month_used from lookup_private.send_budgets where period='month' and starts_on=m for update;
    insert into lookup_private.send_budgets values('day',d,0) on conflict do nothing;
    select used into strict day_used from lookup_private.send_budgets where period='day' and starts_on=d for update;
    if month_used>=900 or day_used>=40 then outcome:='stopped'; exit admission; end if;
    select * into f from lookup_private.flows where id=a.flow_id for update;
    if a.op='request' then
      if found then exit admission; end if;
    elsif not found or f.proof<>a.proof or f.browser_hash<>p_browser or f.identity_tag<>ident
      or f.phone_tag<>p_number or f.shop_id<>p_shop or f.slug<>p_slug or f.closed_at is not null
      or a.generation-1<>f.generation or f.identity_version<>a.identity_version
      or f.issued_at+interval '24 hours'<=clock_timestamp() then exit admission;
    elsif not lookup_private.can_resend(f.issued_at,clock_timestamp()) then
      outcome:='limited'; exit admission;
    end if;

    -- Do not queue behind a shop while holding global quotas. Never catch
    -- 55P03 (actual lock timeout) or 40P01 (deadlock) as a routine retry.
    perform from public.shops where id=p_shop and slug=p_slug for update skip locked;
    if not found then
      if exists(select from public.shops where id=p_shop and slug=p_slug) then
        raise exception using errcode='P7901',message='lookup_shop_busy';
      end if;
      exit admission;
    end if;
    final_t:=clock_timestamp();
    if a.expires_at<=final_t or (a.op='resend' and not lookup_private.can_resend(f.issued_at,final_t))
      then exit admission; end if;
    -- A number block masks eligibility, never the admission counters or the flow clock.
    matched:=case when blocked>final_t then false
      else exists(select from lookup_private.eligible_bookings(p_shop,n,ph,final_t)) end;
    if a.op='request' then
      insert into lookup_private.flows(id,shop_id,slug,proof,browser_hash,identity_tag,phone_tag,
        identity_version,otp_version,generation,code_hmac,issued_at)
      values(a.flow_id,p_shop,p_slug,a.proof,p_browser,ident,p_number,a.identity_version,a.otp_version,
        1,case when matched then p_code end,final_t);
    else
      update lookup_private.flows set generation=a.generation,issued_at=final_t,otp_version=a.otp_version,
        code_hmac=case when matched then p_code end where id=f.id;
    end if;
    if matched then
      update lookup_private.send_budgets set used=used+1 where period='month' and starts_on=m;
      update lookup_private.send_budgets set used=used+1 where period='day' and starts_on=d;
      insert into lookup_private.send_attempts(request_key,flow_id,generation,approved_at)
        values(p_key,a.flow_id,a.generation,final_t) returning id into attempt;
    end if;
    outcome:='accepted';
  end admission;
  final_t:=coalesce(final_t,clock_timestamp());
  -- A minute change also covers every 10-minute/day/month change.
  if not lookup_private.same_window(t,final_t,60) then
    raise exception using errcode='40001',message='lookup_window';
  end if;
  insert into lookup_private.requests values(p_key,fp,outcome,final_t);
  return jsonb_strip_nulls(jsonb_build_object('status',outcome,'issued',final_t,'attempt',attempt));
exception when sqlstate 'P7901' then
  -- PL/pgSQL has rolled back the ticket DELETE, counters and locks.
  return jsonb_build_object('status','retry');
end $$;

create or replace function public.lookup_claim_send(p_attempt uuid,p_flow uuid,p_generation integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare f lookup_private.flows; a lookup_private.send_attempts; ctl lookup_private.send_control;
  t timestamptz; c uuid; blocked timestamptz;
begin
  -- Check even an approval issued before the fifth failure. Number before control and flow.
  select blocked_until into blocked from lookup_private.rate_limits where kind=6
    and subject=(select phone_tag from lookup_private.flows where id=p_flow)
    and seconds=1800 and starts_at='epoch' for update;
  select * into strict ctl from lookup_private.send_control for share;
  select * into f from lookup_private.flows where id=p_flow for update;
  if not found then return null; end if;
  select * into a from lookup_private.send_attempts
    where id=p_attempt and flow_id=f.id and generation=p_generation and state='approved' for update;
  if not found then return null; end if;
  t:=clock_timestamp();
  if (blocked is null or blocked<=t) and ctl.sending_enabled and ctl.resume_after<=t and ctl.otp_version=f.otp_version
    and ctl.identity_version=f.identity_version and f.generation=p_generation and f.code_hmac is not null
    and lookup_private.live_code(f.issued_at,t)
    and lookup_private.period_start(t,'day')=lookup_private.period_start(a.approved_at,'day') then
    c:=gen_random_uuid();
    update lookup_private.send_attempts set state='claimed',claim=c,claimed_at=t where id=a.id;
  else
    update lookup_private.send_attempts set state='skipped',finished_at=t where id=a.id;
  end if;
  return c;
end $$;

create or replace function public.lookup_verify(p_ticket uuid,p_shop uuid,p_slug text,p_name text,p_phone text,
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
  then return 'restart'; end if;
  select * into n,ph from lookup_private.identity(p_name,p_phone);
  if not found then return 'restart'; end if;
  ident:=lookup_private.tag(p_identity,p_shop,n,ph);
  select phone_tag into number_tag from lookup_private.flows where id=a.flow_id and shop_id=p_shop
    and slug=p_slug and browser_hash=p_browser and identity_tag=ident and proof=a.proof;
  if not found then return 'restart'; end if;

  -- Lock the rolling number limit before the flow. A decoy never advances the limit.
  insert into lookup_private.rate_limits(kind,subject,seconds,starts_at,ends_at)
    values(6,number_tag,1800,'epoch',clock_timestamp()+interval '30 minutes') on conflict do nothing;
  select * into strict r from lookup_private.rate_limits where kind=6 and subject=number_tag
    and seconds=1800 and starts_at='epoch' for update;
  perform from lookup_private.send_control where identity_version=a.identity_version and otp_version=a.otp_version
    and resume_after<=clock_timestamp() for share;
  if not found then return 'unavailable'; end if;
  select * into f from lookup_private.flows where id=a.flow_id and shop_id=p_shop and slug=p_slug
    and proof=a.proof and browser_hash=p_browser and identity_tag=ident and phone_tag=number_tag
    and generation=a.generation and otp_version=a.otp_version and identity_version=a.identity_version for update;
  if not found then return 'restart'; end if;
  t:=clock_timestamp();
  matched:=sha256(uuid_send(a.id)||p_candidate)
    =sha256(uuid_send(a.id)||coalesce(f.code_hmac,sha256(uuid_send(gen_random_uuid()))));
  if a.expires_at<=t then return 'restart'; end if;
  if f.failed_count>=5 then return 'locked'; end if;
  if f.closed_at is not null or f.issued_at+interval '24 hours'<=t then return 'restart'; end if;
  if not lookup_private.live_code(f.issued_at,t) then return 'invalid'; end if;
  -- While blocked even a correct candidate follows the code-less flow path.
  if r.blocked_until>t or not matched or f.code_hmac is null then
    locked:=f.failed_count=4;
    update lookup_private.flows set failed_count=f.failed_count+1,
      code_hmac=case when not locked then f.code_hmac end,
      closed_at=case when locked then t end where id=f.id;
    if f.code_hmac is not null and (r.blocked_until is null or r.blocked_until<=t) then
      recent:=array(select v from unnest(r.failures) v where v>t-interval '30 minutes')||t;
      update lookup_private.rate_limits set failures=recent,
        blocked_until=case when cardinality(recent)>=5 then t+interval '30 minutes' end,
        ends_at=t+interval '30 minutes'
      where kind=6 and subject=number_tag and seconds=1800 and starts_at='epoch';
    end if;
    return case when locked then 'locked' else 'invalid' end;
  end if;

  perform pg_advisory_xact_lock(7902,hashtext(encode(p_browser,'hex')));
  select id into prev from lookup_private.sessions where browser_hash=p_browser and revoked_at is null for update;
  perform from public.shops where id=p_shop and slug=p_slug for update;
  if not found then return 'restart'; end if;
  perform from public.bookings b where b.shop_id=p_shop and b.source='online'
    and b.customer_phone=ph and b.customer_name=n order by b.id for update;
  t:=clock_timestamp();
  if t>=a.expires_at then return 'restart'; end if;
  if not lookup_private.live_code(f.issued_at,t) then return 'invalid'; end if;
  if prev is not null then perform lookup_private.close_session(prev,t); end if;
  update lookup_private.flows set code_hmac=null,closed_at=t where id=f.id;
  insert into lookup_private.sessions(shop_id,slug,token_hash,browser_hash,context_hash,identity_snapshot,issued_at,expires_at)
    values(p_shop,p_slug,p_token,p_browser,p_context,lookup_private.tag(p_binding,p_shop,n,ph),t,t+interval '30 minutes')
    returning id into sid;
  insert into lookup_private.session_bookings(session_id,shop_id,booking_id)
    select sid,p_shop,id from lookup_private.eligible_bookings(p_shop,n,ph,t) id order by id;
  return 'verified';
end $$;

revoke all on function public.lookup_admit_ip(text,bytea,int,int,uuid,int,bytea),
 public.lookup_request(uuid,uuid,uuid,text,text,text,bytea,bytea,bytea,bytea),
 public.lookup_claim_send(uuid,uuid,int),
 public.lookup_verify(uuid,uuid,text,text,text,bytea,bytea,bytea,bytea,bytea,bytea) from public,anon,authenticated,service_role;
grant execute on function public.lookup_admit_ip(text,bytea,int,int,uuid,int,bytea),
 public.lookup_request(uuid,uuid,uuid,text,text,text,bytea,bytea,bytea,bytea),
 public.lookup_claim_send(uuid,uuid,int),
 public.lookup_verify(uuid,uuid,text,text,text,bytea,bytea,bytea,bytea,bytea,bytea) to service_role;
notify pgrst,'reload schema';
