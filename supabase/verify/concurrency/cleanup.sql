begin;
-- A failed setup can leave no rows. Never adopt a shop on ID alone.
create temp table owned on commit drop as
select s.id,s.owner_user_id from public.shops s join auth.users u on u.id=s.owner_user_id
where (s.id,s.owner_user_id) in (('@a'::uuid,'@u'::uuid),('@b'::uuid,'@v'::uuid))
  and s.slug='s56-'||s.id and u.email='s56-'||u.id||'@example.invalid';
delete from r8_private.deliveries where shop_id in (select id from owned);
delete from r8_private.jobs where shop_id in (select id from owned);
delete from r8_private.inbox where shop_id in (select id from owned);
delete from public.booking_events where shop_id in (select id from owned);
delete from public.occupied_slots where shop_id in (select id from owned);
delete from public.blocks where shop_id in (select id from owned);
delete from public.bookings where shop_id in (select id from owned);
delete from public.services where shop_id in (select id from owned);
delete from public.shop_bank_accounts where shop_id in (select id from owned);
delete from public.shop_weekly_periods where shop_id in (select id from owned);
delete from public.shops where id in (select id from owned);
delete from auth.users where id in (select owner_user_id from owned);
commit;
-- Remaining fixture children would also prevent deletion via the non-cascading FKs.
select (select count(*) from auth.users where id in ('@u','@v'))
     + (select count(*) from public.shops where id in ('@a','@b'))
     + (select count(*) from public.bookings where shop_id in ('@a','@b'))
     + (select count(*) from public.blocks where shop_id in ('@a','@b'))
     + (select count(*) from public.occupied_slots where shop_id in ('@a','@b'))
     + (select count(*) from public.booking_events where shop_id in ('@a','@b'))
     + (select count(*) from r8_private.inbox where shop_id in ('@a','@b'))
     + (select count(*) from r8_private.jobs where shop_id in ('@a','@b'))
     + (select count(*) from r8_private.deliveries where shop_id in ('@a','@b'));
