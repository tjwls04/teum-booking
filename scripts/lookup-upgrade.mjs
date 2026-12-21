// Exercise the committed D+E database before applying the review migration in a disposable project.
import { readFileSync } from "node:fs";
import { startStack } from "./disposable-stack.mjs";
import { localTestDb } from "./local-test-db.mjs";

const upgrade = await startStack(false, true);
const db = localTestDb();
if (!db.isolated) throw Error("격리 DB 필요");
function check(sql) {
  const r = db.psql(sql);
  if (r.status !== 0 || r.stdout.trim().split("\n").at(-1) !== "t") throw Error("순차 적용 상태 불일치");
}
const versions = "from supabase_migrations.schema_migrations";
check(`select count(*)=14 and max(version)='20261219030000' ${versions};`);
const seed = readFileSync(new URL("../supabase/verify/lookup_fixture.sql", import.meta.url), "utf8");
check(`${seed}
  update lookup_private.send_control set sending_enabled=true;
  select pg_temp.ask(20,30) ? 'attempt';`);
const preserved = `set search_path=lookup_private,public;
  select (select count(*) from bookings)=4 and (select count(*) from requests)=1
    and (select sum(used) from send_budgets)=2 and (select count(*) from send_attempts where state='approved')=1
    and (select count(*) from flows where code_hmac=sha256(int4send(101)) and closed_at is null)=1;`;
check(preserved);
upgrade();
check(`select count(*)=15 and max(version)='20261220010000' ${versions};`);
check(preserved);
const permissions = readFileSync(
  new URL("../supabase/verify/lookup_permissions.sql", import.meta.url),
  "utf8",
);
check(`begin;
set local teum.lookup_version='15';
${permissions}
rollback;
select true;`);
check(preserved);
console.log("15번째 적용 후 신규 설치와 동일한 PUBLIC·anon·authenticated·service_role·RPC 7개·RLS 검사 통과");
check(`select public.lookup_admit_ip('request',sha256(int4send(1)),1,2,gen_random_uuid(),1,sha256(int4send(2)))
  = '{"status":"unavailable"}'::jsonb;`);
console.log("D+E 14 → 15 순차 적용, 예약·유효 코드·요청·발송·예산 보존과 신규 응답 통과");
const helpers =
  seed.slice(seed.indexOf("create function pg_temp.uid"), seed.indexOf("select pg_temp.reserve(10)")) +
  seed.slice(seed.indexOf("create function pg_temp.ticket"));
check(`${helpers}
  select pg_temp.ask(21,31);
  select public.lookup_verify(pg_temp.ticket(31,1,'verify'),pg_temp.uid(1),'find-1','가 A','01000000000',
    pg_temp.h(41),pg_temp.h(42),pg_temp.h(101),pg_temp.h(60),pg_temp.h(61),pg_temp.h(62))='verified';`);
function snapshot() {
  const result = db.psql(`set search_path=lookup_private,public;
    select md5(concat_ws('/',${[
      "bookings",
      "sessions",
      "session_bookings",
      "rate_limits",
      "send_budgets",
      "flows",
      "requests",
      "send_attempts",
      "tickets",
      "send_control",
    ]
      .map((table) => `(select jsonb_agg(to_jsonb(r) order by to_jsonb(r)) from ${table} r)`)
      .join(",")}));`);
  if (result.status || !/^[0-9a-f]{32}$/.test(result.stdout.trim().split("\n").at(-1)))
    throw Error("업그레이드 비교 실패");
  return result.stdout.trim().split("\n").at(-1);
}
const before = snapshot();
upgrade();
check(`select count(*)=16 and max(version)='20261221010000' ${versions};`);
check(`begin;
set local teum.lookup_version='16';
${permissions}
rollback;
select true;`);
check(`${helpers}
  set role service_role;
  select jsonb_array_length(public.lookup_list(pg_temp.h(60),pg_temp.h(41),pg_temp.h(61),'find-1',pg_temp.h(62))->'upcoming')=2;`);
if (snapshot() !== before) throw Error("기존 데이터 변경");
console.log("15 → 16 기존 세션 목록·인증 데이터·예약·한도·예산 보존 및 RPC 10개·ACL·RLS 통과");
upgrade();
check(`select count(*)=17 and max(version)='20261221020000' ${versions};`);
check(`begin;
${permissions}
rollback;
select true;`);
check(`${helpers}
  select public.lookup_action(pg_temp.h(60),pg_temp.h(41),pg_temp.h(61),'find-1',pg_temp.h(62),
    (select booking_id from lookup_private.session_bookings limit 1),'confirm')->>'status'='detail';`);
if (snapshot() !== before) throw Error("행동 추가 후 기존 데이터 변경");
console.log("16 → 17 기존 세션 상세 및 RPC 11개·ACL·RLS 통과");
