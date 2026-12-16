-- @names are UUIDs generated for this case only. Publish all fixtures atomically.
begin;
insert into auth.users(id,email,email_confirmed_at) values
  ('@u','s56-@u@example.invalid',now()), ('@v','s56-@v@example.invalid',now());
insert into public.shops(id,owner_user_id,slug,name,cancellation_policy,deposit_policy) values
  ('@a','@u','s56-@a','Fixture A','Fixture cancel','Fixture deposit'),
  ('@b','@v','s56-@b','Fixture B','Fixture cancel','Fixture deposit');
insert into public.shop_weekly_periods
select s.id, d, p.* from public.shops s cross join generate_series(1,7) d
cross join (values ('opening',540,1080),('break',720,780)) p
where s.id in ('@a','@b');
insert into public.shop_bank_accounts
select id,'Fixture bank','123456','Fixture holder' from public.shops where id in ('@a','@b');
insert into public.services(id,shop_id,name,duration_minutes,buffer_minutes,price_krw,deposit_krw,is_public) values
  ('@n','@a','N',30,15,30000,0,true), ('@m','@b','N',30,15,30000,0,true),
  ('@f','@a','F',30,15,30000,5000,true), ('@g','@b','F',30,15,30000,5000,true),
  ('@y','@a','Y',45,15,30000,0,true);
commit;
select (clock_timestamp() at time zone 'Asia/Seoul')::date + 2;
