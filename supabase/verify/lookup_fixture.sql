-- Included inside the rollback-only SQL by the isolated runner.
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000001','find-a@example.invalid',now()),
 ('00000000-0000-4000-8000-000000000002','find-b@example.invalid',now());
insert into public.shops(id,owner_user_id,slug,name) select id,id,'find-'||right(id::text,1),'Fixture'
 from auth.users where email in ('find-a@example.invalid','find-b@example.invalid');
insert into public.services(id,shop_id,name,duration_minutes,buffer_minutes,price_krw,deposit_krw,is_public)
 select id,id,'Fixture',30,15,10000,0,true from public.shops where slug in ('find-1','find-2');
insert into public.shop_weekly_periods select id,d,'opening',540,1080 from public.shops
 cross join generate_series(1,7) d where slug like 'find-%';
create function pg_temp.uid(i int) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid
$$;
create function pg_temp.h(i int) returns bytea language sql as $$ select sha256(int4send(i)) $$;
create function pg_temp.reserve(i int,shop int default 1,customer text default '가 A') returns void language sql as $$
  select public.r5_create('find-'||shop,pg_temp.uid(shop),
    (((now() at time zone 'Asia/Seoul')::date+2)+make_interval(hours=>i)) at time zone 'Asia/Seoul',
    1,1,customer,'010-0000 0000','r5-privacy-v1',pg_temp.uid(i),encode(pg_temp.h(i),'hex'))
$$;
select pg_temp.reserve(10);
select pg_temp.reserve(11);
select pg_temp.reserve(12,2);
select pg_temp.reserve(13,1,'Other');

create function pg_temp.ticket(f int,g int,op text,ip int default 80,proof int default 40)
returns uuid language sql as $$
  select (public.lookup_admit_ip(op,pg_temp.h(ip),1,1,pg_temp.uid(f),g,pg_temp.h(proof))->>'ticket')::uuid
$$;
create function pg_temp.ask(k int,f int,g int default 1,n text default '가 A',ip int default 80)
returns jsonb language sql as $$
  select public.lookup_request(pg_temp.ticket(f,g,case when g=1 then 'request' else 'resend' end,ip),
    pg_temp.uid(k),pg_temp.uid(1),'find-1',n,'01000000000',pg_temp.h(41),pg_temp.h(42),pg_temp.h(43),pg_temp.h(100+g))
$$;
