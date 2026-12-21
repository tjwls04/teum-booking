import { readFileSync } from "node:fs";
import { localTestDb } from "./local-test-db.mjs";

const files = [
  "r2_booking_foundation.sql",
  "r4_shop_settings.sql",
  "r5_customer_booking.sql",
  "r6_owner_schedule.sql",
  "r7_deposits.sql",
  "r8_notifications.sql",
  "r9_deploy_hardening.sql",
  "customer_cancel.sql",
  "owner_status_correction.sql",
];
const { psql, isolated } = localTestDb();
if (isolated) files.push("lookup_eligibility.sql","lookup_security_cleanup.sql","lookup_admission.sql","lookup_access.sql","lookup_review.sql","lookup_sessions.sql","lookup_actions.sql");

// Never relay query results, dynamic error details, SQL text, or Docker stderr.
function failureReason(result, sql) {
  const error = result.stderr?.match(/psql:<stdin>:(\d+): ERROR:\s+([A-Z0-9]{5}): (.*)/);
  if (!error) return `docker exec / psql 실행 실패 (종료 ${result.status ?? result.error?.code})`;
  const [, line, code, message] = error;
  if (/^DATA-01 slot mismatch: missing \d+, extra \d+$/.test(message)) {
    return `${line}행 SQLSTATE ${code} · ${message}`;
  }
  // For interpolated assertions show only the template, never the value.
  const assertion = [...sql.matchAll(/raise exception '([^']+)'/gi)]
    .find(([, literal]) => message === literal ||
      (literal.includes("%") && message.startsWith(literal.split("%")[0])));
  const reason = assertion?.[1] ?? {
    "22012": "0으로 나눔",
    "23503": "외래 키 위반",
    "23505": "유일성 위반",
    "23514": "CHECK 위반",
    "42501": "권한 거부",
    "42601": "SQL 구문 오류",
    "42P01": "테이블 없음",
    "42883": "함수 없음",
  }[code];
  return `${line}행 SQLSTATE ${code}${reason ? ` · ${reason}` : ""}`;
}

function verify(file) {
  const sql = readFileSync(new URL(`../supabase/verify/${file}`, import.meta.url), "utf8")
    .replace("-- LOOKUP_FIXTURE", () =>
      readFileSync(new URL("../supabase/verify/lookup_fixture.sql", import.meta.url), "utf8"))
    .replace("-- LOOKUP_PERMISSIONS", () =>
      readFileSync(new URL("../supabase/verify/lookup_permissions.sql", import.meta.url), "utf8"));
  const end = sql.match(/\nrollback;\s*select '([^']+ checks passed)' as result;\s*$/i);
  if (
    !/^(?:--[^\n]*\n|\s)*begin;\s/i.test(sql) || !end ||
    /\bcommit\b|\brollback\s*;/i.test(sql.slice(0, end.index))
  ) {
    throw new Error("BEGIN / ROLLBACK / 성공 문구 또는 SQL 형식 확인 필요");
  }
  const result = psql(sql);
  if (result.status !== 0) throw new Error(failureReason(result, sql));
  if (!result.stdout.trimEnd().endsWith(`\nROLLBACK\n${end[1]}`)) {
    throw new Error("ROLLBACK 또는 성공 문구 누락");
  }
}

let passed = 0;
for (const file of files) {
  try {
    verify(file);
    console.log(`[성공] ${file} · ROLLBACK`);
    passed++;
  } catch (error) {
    console.error(`[실패] ${file} · ${error.message}`);
  }
}
console.log(`SQL ${files.length}개 · 성공 ${passed} · 실패 ${files.length - passed}`);
process.exitCode = passed === files.length ? 0 : 1;
