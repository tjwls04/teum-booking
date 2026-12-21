-- S7-9G. Both callers must authenticate and lock the shop and booking first.
create function r5_private.apply_customer_action(shop public.shops,booking public.bookings,baseline timestamptz,action text)
returns jsonb language plpgsql set search_path='' as $$
declare
  deadline timestamptz;
  cancel_result text;
  report_event text;
  can_report_late boolean;
begin
  -- Retain the existing confirmation/report sweep. A cancellation replay must never sweep a replacement.
  if action <> 'cancel' or (booking.status = 'pending_deposit' and booking.deposit_status = 'awaiting_transfer'
      and booking.deposit_due_at <= baseline) then
    perform r5_private.expire(shop.id, baseline);
    select * into strict booking from public.bookings b where b.shop_id = shop.id and b.id = booking.id;
  end if;

  deadline := r5_private.cancel_before(booking, baseline);
  if action = 'cancel' then
    if booking.status = 'cancelled' then
      cancel_result := 'already_cancelled';
    elsif deadline is null then
      cancel_result := 'closed';
    else
      update public.bookings set status = 'cancelled',
        money_followup_status = case when booking.deposit_krw > 0 then 'review_needed' else booking.money_followup_status end
      where shop_id = shop.id and id = booking.id returning * into booking;
      delete from public.occupied_slots where shop_id = shop.id and booking_id = booking.id;
      insert into public.booking_events (shop_id, booking_id, event_type, event_key, actor_kind, created_at)
      values (shop.id, booking.id, 'cancelled', gen_random_uuid(), 'customer', baseline);
      deadline := null;
      cancel_result := 'cancelled';
    end if;
  end if;

  -- Record one late report even if cancellation already opened the case.
  can_report_late := booking.status in ('expired','cancelled') and booking.deposit_status = 'awaiting_transfer'
    and not exists (
      select from public.booking_events e where e.shop_id = shop.id and e.booking_id = booking.id
        and e.event_type = 'deposit_reported_late'
    );
  if action = 'report' and booking.deposit_status = 'awaiting_transfer' then
    if booking.status = 'pending_deposit' then
      update public.bookings set deposit_status = 'reported'
      where shop_id = shop.id and id = booking.id returning * into booking;
      report_event := 'deposit_reported';
    elsif can_report_late then
      update public.bookings set money_followup_status = 'review_needed'
      where shop_id = shop.id and id = booking.id returning * into booking;
      report_event := 'deposit_reported_late';
      can_report_late := false;
    end if;
    if report_event is not null then
      insert into public.booking_events (shop_id, booking_id, event_type, event_key, actor_kind)
      values (shop.id, booking.id, report_event, gen_random_uuid(), 'customer');
    end if;
  end if;

  return jsonb_build_object(
    'cancelBefore', deadline, 'serverNow', baseline, 'cancelResult', cancel_result,
    'shopSlug',shop.slug,'shopName', shop.name, 'serviceName', booking.service_name,
    'startsAt', booking.starts_at, 'endsAt', booking.ends_at,
    'status', booking.status, 'depositStatus', booking.deposit_status, 'followup', booking.money_followup_status,
    'price', booking.price_krw, 'deposit', booking.deposit_krw,
    'dueAt', case when booking.status='pending_deposit' and booking.deposit_status='awaiting_transfer' then booking.deposit_due_at end, 'cancellationPolicy', booking.cancellation_policy, 'depositPolicy', booking.deposit_policy,
    'canReport', can_report_late or (booking.status = 'pending_deposit' and booking.deposit_status = 'awaiting_transfer'),
    'phoneLast4', right(booking.customer_phone, 4),
    'account', case when booking.status = 'pending_deposit' and booking.deposit_status = 'awaiting_transfer'
      then jsonb_build_object('bank', booking.deposit_bank_name, 'number', booking.deposit_account_number, 'holder', booking.deposit_account_holder)
      else null end
  );
end;
$$;

create or replace function r5_private.customer_action(p_token_hash text, action text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  shop public.shops;
  booking public.bookings;
begin
  if not r5_private.valid_token_hash(p_token_hash) or action is null then return null; end if;
  select s.* into shop from public.shops s join public.bookings b on b.shop_id = s.id
  where b.confirmation_token_hash = decode(p_token_hash, 'hex') for update of s;
  if not found then return null; end if;
  select * into booking from public.bookings b
  where b.shop_id = shop.id and b.confirmation_token_hash = decode(p_token_hash, 'hex') for update;
  if not found then return null; end if;
  return r5_private.apply_customer_action(shop,booking,clock_timestamp(),action);
end $$;

create or replace function public.lookup_admit_session(p_op text,p_ip bytea,p_token bytea,p_browser bytea,p_context bytea,p_slug text)
returns boolean language plpgsql security definer set search_path='' as $$
declare t timestamptz:=clock_timestamp(); sid uuid; shop uuid; prefix bytea; client_limit int; shop_limit int;
begin
  if octet_length(p_ip) is distinct from 32 then return false; end if;
  if p_op='logout' then return lookup_private.hit(7,decode('01','hex')||p_ip,60,24,t); end if;
  case p_op
    when 'list' then prefix:=''::bytea; client_limit:=24; shop_limit:=90;
    when 'confirm' then prefix:=decode('11','hex'); client_limit:=24; shop_limit:=90;
    when 'report' then prefix:=decode('12','hex'); client_limit:=12; shop_limit:=45;
    when 'cancel' then prefix:=decode('13','hex'); client_limit:=6; shop_limit:=45;
    else return false;
  end case;
  if not lookup_private.hit(7,prefix||decode('02','hex')||p_ip,60,client_limit,t) then return false; end if;
  select s.id,s.shop_id into sid,shop from lookup_private.sessions s
    where s.token_hash=p_token and s.browser_hash=p_browser and s.context_hash=p_context and s.slug=p_slug
    and lookup_private.session_live(s,t);
  if not found then return true; end if;
  if not lookup_private.hit(7,prefix||decode('03','hex')||uuid_send(sid),60,client_limit,t) then return false; end if;
  if not lookup_private.hit(7,prefix||decode('04','hex')||uuid_send(shop),60,shop_limit,t) then return false; end if;
  return lookup_private.hit(7,prefix||decode('05','hex'),60,shop_limit*8,t);
end $$;

create function public.lookup_action(p_token bytea,p_browser bytea,p_context bytea,p_slug text,
  p_binding bytea,p_booking uuid,p_op text) returns jsonb language plpgsql security definer set search_path='' as $$
declare s lookup_private.sessions; sh public.shops; b public.bookings; t timestamptz;
begin
  if p_op is null or p_op not in ('confirm','report','cancel') or octet_length(p_binding) is distinct from 32
    then return '{"status":"forbidden"}'; end if;
  s:=lookup_private.lock_session(p_token,p_browser,p_context,p_slug);
  if s.id is null or not lookup_private.session_live(s,clock_timestamp()) then return '{"status":"expired"}'; end if;
  select * into sh from public.shops where id=s.shop_id and slug=s.slug for update;
  if not found then return '{"status":"expired"}'; end if;
  select r.* into b from public.bookings r join lookup_private.session_bookings g
    on (g.shop_id,g.booking_id)=(r.shop_id,r.id)
    where g.session_id=s.id and g.shop_id=s.shop_id and g.booking_id=p_booking for update of r;
  t:=clock_timestamp();
  if not lookup_private.session_live(s,t) then return '{"status":"expired"}'; end if;
  if b.id is null or not lookup_private.authorized_booking(p_token,p_context,s.shop_id,p_booking,p_binding,t)
    then return '{"status":"forbidden"}'; end if;
  return jsonb_build_object('status','detail','booking',r5_private.apply_customer_action(sh,b,t,p_op),
    'expiresAt',s.expires_at);
end $$;
revoke all on function r5_private.apply_customer_action(public.shops,public.bookings,timestamptz,text),
  public.lookup_action(bytea,bytea,bytea,text,bytea,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.lookup_action(bytea,bytea,bytea,text,bytea,uuid,text) to service_role;
notify pgrst,'reload schema';
