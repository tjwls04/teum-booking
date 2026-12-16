-- WEB-07. Apply in one transaction, before the app that sends the 'cancel' operation.
-- Cancellation stops sharing the deposit report quota. Confirm, report and cancel gain a per-link limit.
-- Existing client, shop and service-wide limits are unchanged.
alter table r9_private.shop_quota drop constraint shop_quota_operation_check,
  add constraint shop_quota_operation_check check (operation between 0 and 4);

create or replace function public.r9_allow_booking(p_operation text,p_slug text,p_client text,p_token_hash text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  group_id smallint;
  shop_limit integer;
  client_limit integer;
  shop_id_lookup uuid;
  allowed boolean;
begin
  case p_operation
    when 'catalog' then group_id := 0; shop_limit := 180; client_limit := 45;
    when 'slots' then group_id := 0; shop_limit := 180; client_limit := 45;
    when 'create' then group_id := 1; shop_limit := 30; client_limit := 6;
    when 'confirm' then group_id := 2; shop_limit := 90; client_limit := 24;
    when 'report' then group_id := 3; shop_limit := 45; client_limit := 12;
    when 'cancel' then group_id := 4; shop_limit := 45; client_limit := 6;
    else return 'missing';
  end case;
  -- A client rejected here cannot debit shop or global capacity.
  if p_client is not null and r5_private.valid_token_hash(p_client)
    and not r5_private.take_bucket(20000 + group_id * 4096 + (hashtext(p_client) & 4095),client_limit)
  then return 'limited'; end if;

  if group_id <> 0 then
    if not r5_private.valid_token_hash(p_token_hash) then return 'missing'; end if;
    select b.shop_id into shop_id_lookup from public.bookings b where b.confirmation_token_hash = decode(p_token_hash,'hex');
  end if;
  -- A previously created booking can still be replayed after the shop changes its slug.
  if shop_id_lookup is null and group_id in (0,1)
    and char_length(p_slug) between 3 and 60 and p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  then
    select s.id into shop_id_lookup from public.shops s where s.slug = p_slug;
  end if;
  if shop_id_lookup is null then return 'missing'; end if;
  -- One valid link must not use up its shop's capacity, even without a trusted client IP.
  -- Checked after the lookup so invented tokens cannot fill these counters.
  if group_id >= 2
    and not r5_private.take_bucket(50000 + group_id * 4096 + (hashtext(p_token_hash) & 4095),client_limit)
  then return 'limited'; end if;

  insert into r9_private.shop_quota as quota (shop_id,operation,minute,used)
  values (shop_id_lookup,group_id,floor(extract(epoch from clock_timestamp()) / 60)::bigint,1)
  on conflict (shop_id,operation) do update
    set minute = greatest(quota.minute,excluded.minute),
        used = case when quota.minute < excluded.minute then 1 else least(quota.used + 1,shop_limit + 1) end
  returning used <= shop_limit into allowed;
  if not allowed or not r5_private.take_bucket(19000 + group_id,shop_limit * 8) then return 'limited'; end if;
  return 'allowed';
end;
$$;

revoke all on function public.r9_allow_booking(text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.r9_allow_booking(text,text,text,text) to service_role;
notify pgrst, 'reload schema';
