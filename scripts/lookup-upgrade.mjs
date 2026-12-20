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
const permissions = readFileSync(new URL("../supabase/verify/lookup_permissions.sql", import.meta.url), "utf8");
check(`begin;
${permissions}
rollback;
select true;`);
check(preserved);
console.log("15번째 적용 후 신규 설치와 동일한 PUBLIC·anon·authenticated·service_role·RPC 7개·RLS 검사 통과");
check(`select public.lookup_admit_ip('request',sha256(int4send(1)),1,2,gen_random_uuid(),1,sha256(int4send(2)))
  = '{"status":"unavailable"}'::jsonb;`);
console.log("D+E 14 → 15 순차 적용, 예약·유효 코드·요청·발송·예산 보존과 신규 응답 통과");
