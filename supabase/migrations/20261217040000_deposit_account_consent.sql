-- The public catalog carries a random change identifier, independent of the account data.
alter table public.shop_bank_accounts
  add column consent_revision uuid not null default gen_random_uuid();

create function r4_private.rotate_bank_account_consent_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.consent_revision := gen_random_uuid();
  return new;
end;
$$;

revoke execute on function r4_private.rotate_bank_account_consent_revision() from public, anon, authenticated;

create trigger rotate_bank_account_consent_revision
before update of bank_name, account_number, account_holder on public.shop_bank_accounts
for each row when (
  (old.bank_name, old.account_number, old.account_holder)
  is distinct from (new.bank_name, new.account_number, new.account_holder)
)
execute function r4_private.rotate_bank_account_consent_revision();

create or replace function public.r5_catalog(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', s.name, 'today', (statement_timestamp() at time zone 'Asia/Seoul')::date,
    'lastDay', r5_private.last_day(s, statement_timestamp()),
    'policyRevision', s.policy_revision, 'cancellationPolicy', s.cancellation_policy,
    'depositPolicy', s.deposit_policy, 'reportMinutes', s.deposit_report_minutes,
    'depositAccountRevision', a.consent_revision,
    'cancellationMinutes', s.cancellation_notice_minutes,
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'name', v.name, 'description', v.description, 'revision', v.revision,
        'duration', v.duration_minutes, 'buffer', v.buffer_minutes, 'price', v.price_krw, 'deposit', v.deposit_krw
      ) order by v.created_at, v.id)
      from (
        select * from public.services
        where shop_id = s.id and is_active and is_public
        order by created_at, id limit 200
      ) v
    ), '[]'::jsonb)
  )
  from public.shops s
  left join public.shop_bank_accounts a on a.shop_id = s.id
  where s.slug = p_slug
$$;
