import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { localDockerEnv } from "./local-docker.mjs";

const files = [
  "r2_booking_foundation.sql",
  "r4_shop_settings.sql",
  "r5_customer_booking.sql",
  "r6_owner_schedule.sql",
  "r7_deposits.sql",
  "r8_notifications.sql",
  "r9_deploy_hardening.sql",
];
const project = "teum-booking-local-test";
const container = `supabase_db_${project}`;

if (process.argv.length !== 2) {
  console.error("npm run test:db는 추가 인수를 받지 않습니다.");
  process.exit(1);
}
const connectionSetting = /^(PG|POSTGRES|DATABASE_|DIRECT_URL|DB_|SUPABASE_|NEXT_PUBLIC_SUPABASE_|DOCKER_(HOST|CONTEXT|CONFIG|TLS|CERT))/i;
if (Object.keys(process.env).some((name) => connectionSetting.test(name))) {
  console.error("DB 또는 Docker 연결 환경변수를 해제하고 실행하세요.");
  process.exit(1);
}

const env = localDockerEnv();
function docker(args, input) {
  return spawnSync("docker", args, { env, input, encoding: "utf8" });
}

// Inspect only non-secret fields. Pin exec to this ID even if the name is reused.
const inspection = docker([
  "inspect", "--type", "container", "--format",
  '{{.Id}}|{{index .Config.Labels "com.supabase.cli.project"}}|{{.State.Running}}|{{json (index .NetworkSettings.Ports "5432/tcp")}}',
  container,
]);
if (inspection.status !== 0) {
  console.error("로컬 DB를 확인할 수 없습니다. Docker와 npm run db:start 상태를 확인하세요.");
  process.exit(1);
}
const [id, label, running, ports] = inspection.stdout.trim().split("|");
const bindings = JSON.parse(ports || "null");
if (
  !/^[a-f0-9]{64}$/.test(id) || label !== project || running !== "true" ||
  !Array.isArray(bindings) || !bindings.length ||
  !bindings.every(({ HostIp, HostPort }) =>
    ["127.0.0.1", "::1"].includes(HostIp) && HostPort === "54322")
) {
  console.error("로컬 프로젝트 또는 DB 루프백 포트가 일치하지 않습니다.");
  process.exit(1);
}

function psql(sql) {
  return docker([
    "exec", "-i", id, "env", "-i", "PATH=/usr/local/bin:/usr/bin:/bin",
    "psql", "-X", "-w", "-h", "/var/run/postgresql", "-p", "5432",
    "-U", "postgres", "-d", "postgres", "-At", "-v", "ON_ERROR_STOP=1",
    "-v", "VERBOSITY=verbose",
    // Forbid psql commands such as \connect in the input.
    "-c", `\\restrict ${randomBytes(16).toString("hex")}`, "-f", "-",
  ], sql);
}

const version = psql("show server_version;");
if (version.status !== 0 || !/^17\.\d+$/.test(version.stdout.trim())) {
  console.error("컨테이너 내부 PostgreSQL 17 연결 또는 버전 확인 실패");
  process.exit(1);
}
console.log(`${container} · PostgreSQL ${version.stdout.trim()}`);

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
  const sql = readFileSync(new URL(`../supabase/verify/${file}`, import.meta.url), "utf8");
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
