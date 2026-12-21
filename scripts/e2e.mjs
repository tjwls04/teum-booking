import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, createWriteStream, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { localTestDb } from "./local-test-db.mjs";

// npm run test:e2e [-- <Playwright 인수>]
// 기본 모드는 기존 전용 로컬 스택을 유지한다. --isolated는 실행별 별도 스택·앱·출력 경로를 사용한다.
const root = fileURLToPath(new URL("../", import.meta.url));
const passthrough = process.argv.splice(2);
const dedicated = passthrough[0] === "--isolated";
if (dedicated) passthrough.shift();
const stack = dedicated ? await (await import("./disposable-stack.mjs")).startStack(true) : null;
const app = stack?.app ?? root;
const logFile = join(app, "test-results/e2e-server.log");
const emailDomain = "example.test";

function fail(message) {
  console.error(message);
  process.exit(1);
}

// 기존 DB 스크립트와 같은 검사: 로컬 Docker 소켓, 프로젝트 라벨, 루프백 게시 포트, PostgreSQL 17.
const db = localTestDb();
const dockerEnv = db.env;

function localKeys() {
  const workdir = mkdtempSync(join(tmpdir(), "teum-e2e-status-"));
  try {
    mkdirSync(join(workdir, "supabase"));
    copyFileSync(join(root, "supabase/config.toml"), join(workdir, "supabase/config.toml"));
    const result = spawnSync(join(root, "node_modules/.bin/supabase"), ["status", "-o", "env"], {
      cwd: workdir,
      env: {
        ...dockerEnv,
        SUPABASE_HOME: join(workdir, ".supabase"),
        SUPABASE_NO_KEYRING: "1",
        SUPABASE_TELEMETRY_DISABLED: "1",
        SUPABASE_NO_UPDATE_NOTIFIER: "1",
      },
      encoding: "utf8",
      timeout: 60000,
    });
    if (result.status !== 0) fail("로컬 Supabase 상태를 읽을 수 없습니다. npm run db:start 상태를 확인하세요.");
    const values = {};
    for (const line of result.stdout.split("\n")) {
      const match = /^([A-Z0-9_]+)=(?:"(.*)"|(.*))$/.exec(line.trim());
      if (match) values[match[1]] = match[2] ?? match[3];
    }
    return values;
  } finally {
    rmSync(workdir, { recursive: true, force: true });
  }
}

function loopbackUrl(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`${name} 값을 확인할 수 없습니다.`);
  }
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) fail(`${name}이 루프백 주소가 아닙니다. 실행을 중단합니다.`);
  return url.origin;
}

const status = stack?.values ?? localKeys();
const apiUrl = loopbackUrl(status.API_URL, "로컬 API 주소");
const mailUrl = loopbackUrl(status.MAILPIT_URL, "로컬 메일함 주소");
const publishableKey = status.PUBLISHABLE_KEY;
const secretKey = status.SECRET_KEY;
if (!publishableKey?.startsWith("sb_publishable_") || !secretKey?.startsWith("sb_secret_")) {
  fail("로컬 Supabase의 publishable/secret 키 형식을 확인할 수 없습니다.");
}

const migrations = db.psql("select count(*)>=17 and bool_or(version='20261221020000') and bool_or(version='20261220010000') and bool_or(version='20261221010000') from supabase_migrations.schema_migrations;");
if (migrations.status !== 0 || migrations.stdout.trim() !== "t") fail("로컬 DB에 마이그레이션 17개가 적용돼 있지 않습니다.");

// 테스트 데이터는 이 접두사로만 만들고 이 접두사로만 지운다.
const runId = randomBytes(4).toString("hex");

/** 현재 실행(runId)의 데이터, 또는 runId가 null이면 2시간 넘은 이전 E2E 잔여 데이터만 지운다. */
function cleanup(run) {
  const emailPattern = run ? `e2e-${run}-%@${emailDomain}` : `e2e-%@${emailDomain}`;
  const slugPattern = run ? `e2e-${run}-%` : "e2e-%";
  const age = run ? "" : "and u.created_at < now() - interval '2 hours'";
  const result = db.psql(`
begin;
create temp table doomed_users on commit drop as
  select u.id from auth.users u where u.email like '${emailPattern}' ${age};
create temp table doomed_shops on commit drop as
  select s.id from public.shops s where s.slug like '${slugPattern}' and s.owner_user_id in (select id from doomed_users);
create temp table doomed_bookings on commit drop as
  select b.id from public.bookings b where b.shop_id in (select id from doomed_shops);
-- FK targets belong to this run only. Preserve shared limits, budgets and attempt history.
delete from lookup_private.sessions where shop_id in (select id from doomed_shops);
delete from lookup_private.flows where shop_id in (select id from doomed_shops);
delete from r8_private.deliveries where shop_id in (select id from doomed_shops);
delete from r8_private.jobs where shop_id in (select id from doomed_shops);
delete from r8_private.inbox where shop_id in (select id from doomed_shops);
delete from r8_private.devices where shop_id in (select id from doomed_shops);
delete from r8_private.settings where shop_id in (select id from doomed_shops);
delete from public.booking_events where shop_id in (select id from doomed_shops);
delete from public.occupied_slots where shop_id in (select id from doomed_shops);
delete from public.blocks where shop_id in (select id from doomed_shops);
delete from public.bookings where shop_id in (select id from doomed_shops);
delete from r5_private.service_requests where shop_id in (select id from doomed_shops);
delete from public.services where shop_id in (select id from doomed_shops);
delete from public.shop_bank_accounts where shop_id in (select id from doomed_shops);
delete from public.shop_weekly_periods where shop_id in (select id from doomed_shops);
delete from r9_private.shop_quota where shop_id in (select id from doomed_shops);
delete from public.shops where id in (select id from doomed_shops);
delete from auth.users where id in (select id from doomed_users);
select 'cleanup', (select count(*) from doomed_users), (select count(*) from doomed_shops), (select count(*) from doomed_bookings);
commit;
`);
  if (result.status !== 0) {
    console.error(`E2E 데이터 정리에 실패했습니다(${run ?? "이전 실행"}). SQL 오류 위치만 확인하세요.`);
    return null;
  }
  const row = result.stdout.split("\n").find((line) => line.startsWith("cleanup|"));
  const [, users, shops, bookings] = row?.split("|") ?? [];
  return { users: Number(users), shops: Number(shops), bookings: Number(bookings) };
}

function residue() {
  const result = db.psql(`
select (select count(*) from auth.users where email like 'e2e-${runId}-%@${emailDomain}')
     + (select count(*) from public.shops where slug like 'e2e-${runId}-%');`);
  return result.status === 0 ? Number(result.stdout.trim()) : -1;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function run(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    children.add(child);
    child.on("exit", (code, signal) => {
      children.delete(child);
      resolve(code ?? (signal ? 1 : 0));
    });
    child.on("error", () => {
      children.delete(child);
      resolve(1);
    });
  });
}

async function waitForHealth(url, server) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (server.exitCode !== null) return false;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function redact(text) {
  return text
    .replace(/sb_(?:publishable|secret)_[A-Za-z0-9_-]+/g, "sb_***")
    .replace(/Bearer [A-Za-z0-9._-]+/g, "Bearer ***")
    .replace(/[0-9a-f]{64}/g, "<hex64>")
    .replace(/01[016789][0-9]{7,8}/g, "<phone>");
}

const children = new Set();
let interrupted = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    interrupted = true;
    for (const child of children) child.kill(signal);
  });
}

const port = await freePort();
const baseUrl = `http://127.0.0.1:${port}`;
// .env.local 등 환경 파일이 앱 설정을 덮어쓰지 못하도록 앱이 읽는 설정 9개를 모두 명시한다.
const appEnv = {
  ...(dedicated ? { PATH: process.env.PATH, HOME: process.env.HOME } : process.env),
  NEXT_PUBLIC_SUPABASE_URL: apiUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
  SUPABASE_SECRET_KEY: secretKey,
  BOOKING_APP_ORIGIN: baseUrl,
  // 루프백 서버에서 E2E-43만 이 헤더를 전송한다. 나머지 요청에는 IP 버킷이 없다.
  BOOKING_TRUSTED_IP_HEADER: "x-e2e-trusted-ip",
  VAPID_PUBLIC_KEY: "",
  VAPID_PRIVATE_KEY: "",
  VAPID_SUBJECT: "",
  NOTIFICATION_WORKER_KEY: "",
  BOOKING_LOOKUP_TARGET: "",
  NEXT_TELEMETRY_DISABLED: "1",
};
delete appEnv.NODE_ENV;

let exitCode = 1;
let server;
try {
  const stale = cleanup(null);
  if (stale && stale.users + stale.shops > 0) console.log(`2시간 넘은 이전 E2E 잔여 데이터 정리: 계정 ${stale.users}, 샵 ${stale.shops}, 예약 ${stale.bookings}`);

  console.log("Next.js 빌드(로컬 Supabase 연결 설정)");
  const nextBin = join(app, "node_modules/.bin/next");
  const built = await run(nextBin, ["build"], { cwd: app, env: appEnv });
  if (built !== 0) throw new Error("빌드 실패");
  if (interrupted) throw new Error("중단됨");

  mkdirSync(join(app, "test-results"), { recursive: true });
  const log = createWriteStream(logFile);
  server = spawn(nextBin, ["start", "-p", String(port), "-H", "127.0.0.1"], { cwd: app, env: appEnv, stdio: ["ignore", "pipe", "pipe"] });
  children.add(server);
  if (dedicated) process.once("exit", () => { if (server.exitCode === null) server.kill("SIGKILL"); });
  server.stdout.pipe(log, { end: false });
  server.stderr.pipe(log, { end: false });
  if (!(await waitForHealth(`${baseUrl}/api/health`, server))) throw new Error("Next.js 서버가 시작되지 않았습니다.");

  console.log(`E2E 실행 ${runId} · ${baseUrl} · 로컬 Supabase ${apiUrl}`);
  exitCode = await run(join(root, "node_modules/.bin/playwright"), ["test", ...passthrough, ...(dedicated ? ["--output", join(app, "test-results/e2e")] : [])], {
    cwd: root,
    env: {
      ...process.env,
      E2E_DB_TARGET: JSON.stringify({ ...db.target, runId, api: apiUrl, mail: mailUrl }),
      E2E_BASE_URL: baseUrl,
      E2E_API_URL: apiUrl,
      E2E_MAIL_URL: mailUrl,
      E2E_PUBLISHABLE_KEY: publishableKey,
      E2E_SECRET_KEY: secretKey,
      E2E_RUN_ID: runId,
      E2E_EMAIL_DOMAIN: emailDomain,
    },
  });
  if (exitCode !== 0) {
    const tail = redact(readFileSync(logFile, "utf8")).split("\n").filter(Boolean).slice(-30).join("\n");
    console.error(`\n--- Next.js 서버 로그 마지막 줄(민감값 가림, 전체: test-results/e2e-server.log) ---\n${tail}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "E2E 실행 중 오류");
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM");
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        server.kill("SIGKILL");
        resolve();
      }, 10000);
      server.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  const cleaned = cleanup(runId);
  const left = residue();
  if (cleaned) console.log(`E2E 데이터 정리: 계정 ${cleaned.users}, 샵 ${cleaned.shops}, 예약 ${cleaned.bookings} 삭제 · 잔존 ${left}`);
  if (!cleaned || left !== 0) {
    exitCode = exitCode || 1;
    console.error(`정리 후 이 실행의 데이터가 남아 있습니다. e2e-${runId}- 접두사 행을 확인하세요.`);
  }
}
process.exit(exitCode);
