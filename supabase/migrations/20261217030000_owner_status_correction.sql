-- Apply in a single transaction. The server supplies p_actor from its verified Auth session.
create function public.r6_correct_status(
  p_actor uuid, p_shop uuid, p_booking uuid, p_revision integer, p_status text, p_reason text, p_key uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  booking public.bookings;
  past_event public.booking_events;
  event_name text;
  payload jsonb;
begin
  p_reason := nullif(r4_private.clean_text(p_reason), '');
  if p_booking is null or p_key is null or p_revision is null or p_revision < 1
    or p_status is null or p_status not in ('completed','no_show')
    or p_reason is null or char_length(p_reason) > 200 or p_reason ~ '[[:cntrl:]]' then
    raise exception using errcode = '22023', message = 'r6_input';
  end if;

  perform from public.shops s where s.id = p_shop and s.owner_user_id = p_actor for update;
  if not found then raise exception using errcode = '42501', message = 'r4_owner'; end if;
  select * into booking from public.bookings b where b.shop_id = p_shop and b.id = p_booking for update;
  if not found then raise exception using errcode = '42501', message = 'r6_missing'; end if;

  event_name := case p_status when 'completed' then 'corrected_to_completed' else 'corrected_to_no_show' end;
  payload := jsonb_build_array(p_revision, p_status, p_reason);
  select * into past_event from public.booking_events e
    where e.shop_id = p_shop and e.booking_id = p_booking and e.event_key = p_key;
  if found then
    if past_event.event_type <> event_name or past_event.actor_kind <> 'owner'
      or past_event.actor_user_id is distinct from p_actor or (past_event.details->'request') is distinct from payload then
      raise exception using errcode = 'PT409', message = 'r6_key';
    end if;
    return;
  end if;

  if booking.revision <> p_revision then raise exception using errcode = 'PT409', message = 'r6_stale'; end if;
  if booking.status not in ('completed','no_show') or booking.status = p_status then
    raise exception using errcode = 'PT409', message = 'r6_state';
  end if;

  update public.bookings set status = p_status where shop_id = p_shop and id = p_booking;
  insert into public.booking_events (shop_id, booking_id, event_type, event_key, actor_kind, actor_user_id, details, created_at)
  values (p_shop, p_booking, event_name, p_key, 'owner', p_actor,
    jsonb_build_object('request', payload, 'previous_status', booking.status, 'new_status', p_status, 'reason', p_reason),
    clock_timestamp());
end;
$$;

revoke all on function public.r6_correct_status(uuid,uuid,uuid,integer,text,text,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.r6_correct_status(uuid,uuid,uuid,integer,text,text,uuid) to service_role;
notify pgrst, 'reload schema';
