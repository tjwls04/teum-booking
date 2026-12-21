-- S7-9F. One clock for eligibility, grouping, display and ordering.
create function lookup_private.period_for(s text,d text,finish timestamptz,due timestamptz,
  cancelled timestamptz,t timestamptz)
returns table(bucket text,ended_at timestamptz) language plpgsql immutable set search_path='' as $$
begin
  if not coalesce(isfinite(t) and isfinite(finish),false) or d is null then return; end if;
  if s='cancelled' then
    if isfinite(cancelled) is not true or cancelled>t then return; end if;
    ended_at:=least(cancelled,finish);
  elsif s='expired' or (s='pending_deposit' and d='awaiting_transfer') then
    if isfinite(due) is not true or due>=finish or (s='expired' and due>t) then return; end if;
    if due<=t then ended_at:=due; end if;
  elsif s in ('completed','no_show') then ended_at:=finish;
  elsif s='confirmed' or (s='pending_deposit' and d='reported') then
    if finish<=t then ended_at:=finish; end if;
  else return;
  end if;
  if ended_at<t-interval '720 hours' then return; end if;
  bucket:=case when ended_at is null then 'upcoming' else 'ended' end;
  return next;
end $$;

create or replace function lookup_private.booking_window(s text,d text,finish timestamptz,due timestamptz,
  cancelled timestamptz,t timestamptz) returns text language sql immutable set search_path='' as $$
  select bucket from lookup_private.period_for(s,d,finish,due,cancelled,t)
$$;

-- The same source and first-event checks for an individual booking and the set query below.
create function lookup_private.booking_period(b public.bookings,first_cancel timestamptz,t timestamptz)
returns table(bucket text,ended_at timestamptz) language sql immutable set search_path='' as $$
  select * from lookup_private.period_for(b.status,b.deposit_status,b.ends_at,b.deposit_due_at,first_cancel,t)
  where b.source='online' and (b.status<>'cancelled' or first_cancel>=b.created_at)
$$;
create or replace function lookup_private.classify(b public.bookings,t timestamptz)
returns text language sql stable set search_path='' as $$
  select bucket from lookup_private.booking_period(b,case when b.status='cancelled' then
    (select min(e.created_at) from public.booking_events e
     where e.shop_id=b.shop_id and e.booking_id=b.id and e.event_type='cancelled') end,t)
$$;

create function lookup_private.granted_bookings(s lookup_private.sessions,binding bytea,t timestamptz,target uuid)
returns table(booking_id uuid,service_name text,starts_at timestamptz,status text,deposit_status text,
  bucket text,ended_at timestamptz) language sql stable set search_path='' as $$
  with allowed as materialized (
    select b as booking from lookup_private.session_bookings g
    join public.bookings b on (b.shop_id,b.id)=(g.shop_id,g.booking_id)
    where g.session_id=s.id and g.shop_id=s.shop_id and (target is null or g.booking_id=target)
      and s.identity_snapshot=lookup_private.tag(binding,s.shop_id,b.customer_name,b.customer_phone)
  ), cancellations as (
    select e.booking_id,min(e.created_at) as first_cancel from allowed a
    join public.booking_events e on e.booking_id=(a.booking).id and e.shop_id=s.shop_id
    where (a.booking).status='cancelled' and e.event_type='cancelled' group by e.booking_id
  )
  select (a.booking).id,(a.booking).service_name,(a.booking).starts_at,
    case when (a.booking).status='pending_deposit' and (a.booking).deposit_status='awaiting_transfer'
      and p.bucket='ended' then 'expired' else (a.booking).status end,
    (a.booking).deposit_status,p.bucket,p.ended_at
  from allowed a left join cancellations c on c.booking_id=(a.booking).id
  cross join lateral lookup_private.booking_period(a.booking,c.first_cancel,t) p
$$;

create or replace function lookup_private.authorized_booking(p_token bytea,p_context bytea,p_shop uuid,
  p_booking uuid,p_binding bytea,t timestamptz)
returns boolean language sql stable set search_path='' as $$
  select exists(select from lookup_private.sessions s join public.shops sh on sh.id=s.shop_id and sh.slug=s.slug
    cross join lateral lookup_private.granted_bookings(s,p_binding,t,p_booking) b
    where s.token_hash=p_token and s.context_hash=p_context and s.shop_id=p_shop
      and lookup_private.session_live(s,t) and b.booking_id=p_booking)
$$;

-- Commit counters before waiting on session/shop locks. Only a live matching session debits shared capacity.
create function public.lookup_admit_session(p_op text,p_ip bytea,p_token bytea,p_browser bytea,p_context bytea,p_slug text)
returns boolean language plpgsql security definer set search_path='' as $$
declare t timestamptz:=clock_timestamp(); sid uuid; shop uuid;
begin
  if octet_length(p_ip) is distinct from 32 then return false; end if;
  if p_op='logout' then return lookup_private.hit(7,decode('01','hex')||p_ip,60,24,t); end if;
  if p_op is distinct from 'list' then return false; end if;
  if not lookup_private.hit(7,decode('02','hex')||p_ip,60,24,t) then return false; end if;
  select s.id,s.shop_id into sid,shop from lookup_private.sessions s
    where s.token_hash=p_token and s.browser_hash=p_browser and s.context_hash=p_context and s.slug=p_slug
    and lookup_private.session_live(s,t);
  if not found then return true; end if;
  if not lookup_private.hit(7,decode('03','hex')||uuid_send(sid),60,24,t) then return false; end if;
  if not lookup_private.hit(7,decode('04','hex')||uuid_send(shop),60,90,t) then return false; end if;
  return lookup_private.hit(7,decode('05','hex'),60,720,t);
end $$;

-- F/G caller holds the session before the shop. G must recheck time after locking its booking too.
create function lookup_private.lock_session(p_token bytea,p_browser bytea,p_context bytea,p_slug text)
returns lookup_private.sessions language sql volatile set search_path='' as $$
  select s.* from lookup_private.sessions s where s.token_hash=p_token and s.browser_hash=p_browser
    and s.context_hash=p_context and s.slug=p_slug for update
$$;

create function public.lookup_list(p_token bytea,p_browser bytea,p_context bytea,p_slug text,p_binding bytea)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s lookup_private.sessions; t timestamptz; result jsonb;
begin
  s:=lookup_private.lock_session(p_token,p_browser,p_context,p_slug);
  if s.id is null or s.revoked_at is not null or octet_length(p_binding) is distinct from 32
    then return '{"status":"expired"}'; end if;
  perform from public.shops where id=s.shop_id and slug=s.slug for share;
  if not found then return '{"status":"expired"}'; end if;
  t:=clock_timestamp();
  if not lookup_private.session_live(s,t) then return '{"status":"expired"}'; end if;
  -- A single scalar JSON value avoids PostgREST truncation of a row set.
  select jsonb_build_object('status','authenticated','serverNow',t,'expiresAt',s.expires_at,
    'upcoming',coalesce(jsonb_agg(item order by starts_at,booking_id) filter(where bucket='upcoming'),'[]'),
    'ended',coalesce(jsonb_agg(item order by ended_at desc,booking_id) filter(where bucket='ended'),'[]'))
  into result from (
    select g.*,jsonb_build_object('bookingId',booking_id,'serviceName',service_name,'startsAt',starts_at,
      'status',status,'depositStatus',deposit_status) item
    from lookup_private.granted_bookings(s,p_binding,t,null) g
  ) rows;
  return result;
end $$;

-- A stale tab must never receive permission to clear the current cookie.
create function public.lookup_logout(p_token bytea,p_browser bytea,p_context bytea,p_slug text,p_expired_only boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare s lookup_private.sessions; t timestamptz;
begin
  s:=lookup_private.lock_session(p_token,p_browser,p_context,p_slug);
  t:=clock_timestamp();
  if s.id is null or p_expired_only is null or (p_expired_only and s.revoked_at is null and t<s.expires_at)
    then return false; end if;
  perform lookup_private.close_session(s.id,t);
  return true;
end $$;

revoke all on all functions in schema lookup_private from public,anon,authenticated,service_role;
revoke all on function public.lookup_admit_session(text,bytea,bytea,bytea,bytea,text),
  public.lookup_list(bytea,bytea,bytea,text,bytea),public.lookup_logout(bytea,bytea,bytea,text,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.lookup_admit_session(text,bytea,bytea,bytea,bytea,text),
  public.lookup_list(bytea,bytea,bytea,text,bytea),public.lookup_logout(bytea,bytea,bytea,text,boolean)
  to service_role;
notify pgrst,'reload schema';
