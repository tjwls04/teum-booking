-- WEB-07. Apply in one transaction. Null means direct cancellation is closed.
create function r5_private.cancel_before(booking public.bookings, observed_at timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  select deadline from (select case booking.status
    when 'pending_deposit' then booking.starts_at
    when 'confirmed' then booking.starts_at - make_interval(mins => booking.cancellation_notice_minutes)
  end as deadline) cutoff where observed_at < deadline
$$;

-- Keep R7's report handling and response fields common to all confirmation-link actions.
create function r5_private.customer_action(p_token_hash text, action text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  shop public.shops;
  booking public.bookings;
  baseline timestamptz;
  deadline timestamptz;
  cancel_result text;
  report_event text;
  can_report_late boolean;
begin
  if not r5_private.valid_token_hash(p_token_hash) or action is null then return null; end if;
  select s.* into shop from public.shops s join public.bookings b on b.shop_id = s.id
  where b.confirmation_token_hash = decode(p_token_hash, 'hex') for update of s;
  if not found then return null; end if;
  select * into booking from public.bookings b
  where b.shop_id = shop.id and b.confirmation_token_hash = decode(p_token_hash, 'hex') for update;
  if not found then return null; end if;
  baseline := clock_timestamp();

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
    'shopName', shop.name, 'serviceName', booking.service_name,
    'startsAt', booking.starts_at, 'endsAt', booking.ends_at,
    'status', booking.status, 'depositStatus', booking.deposit_status, 'followup', booking.money_followup_status,
    'price', booking.price_krw, 'deposit', booking.deposit_krw,
    'dueAt', booking.deposit_due_at, 'cancellationPolicy', booking.cancellation_policy, 'depositPolicy', booking.deposit_policy,
    'canReport', can_report_late or (booking.status = 'pending_deposit' and booking.deposit_status = 'awaiting_transfer'),
    'phoneLast4', right(booking.customer_phone, 4),
    'account', case when booking.status = 'pending_deposit' and booking.deposit_status = 'awaiting_transfer'
      then jsonb_build_object('bank', booking.deposit_bank_name, 'number', booking.deposit_account_number, 'holder', booking.deposit_account_holder)
      else null end
  );
end;
$$;

revoke all on function r5_private.cancel_before(public.bookings,timestamptz),
  r5_private.customer_action(text,text) from public, anon, authenticated, service_role;

create or replace function public.r5_confirmation(p_token_hash text, p_report boolean)
returns jsonb language sql security definer strict set search_path = '' as $$
  select r5_private.customer_action(p_token_hash, case when p_report then 'report' else 'confirm' end)
$$;

create function public.customer_cancel(p_token_hash text)
returns jsonb language sql security definer set search_path = '' as $$
  select r5_private.customer_action(p_token_hash, 'cancel')
$$;

revoke all on function public.customer_cancel(text), public.r5_confirmation(text,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.customer_cancel(text), public.r5_confirmation(text,boolean) to service_role;

-- Reuse R8's durable outbox. Owner cancellations remain silent.
alter table r8_private.inbox drop constraint inbox_kind_check,
  add constraint inbox_kind_check check (kind in (
    'created','deposit_reported','expired','deposit_reported_late','deposit_delayed','today','cancelled'
  ));

create or replace function r8_private.on_booking_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.event_type in ('created','deposit_reported','expired','deposit_reported_late')
    or (new.event_type = 'cancelled' and new.actor_kind = 'customer') then
    perform r8_private.emit(new.shop_id,new.booking_id,new.event_type,'event:' || new.id,
      clock_timestamp() + interval '24 hours');
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';
