import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { localDockerEnv } from "./local-docker.mjs";

let isolated;
export function selectLookupStack(project, port, id) {
  if (isolated || !/^teum-find-[0-9a-f]{24}$/.test(project) || !Number.isInteger(port)
    || port < 1024 || port > 65535 || !/^[a-f0-9]{64}$/.test(id)) throw new Error("격리 스택 확인 실패");
  isolated = { project, port, id };
}

export function localTestDb() {
  const project = isolated?.project ?? "teum-booking-local-test";
  const container = `supabase_db_${project}`;

  if (process.argv.length !== 2) {
    console.error("DB 테스트는 추가 인수를 받지 않습니다.");
    process.exit(1);
  }
  const connectionSetting =
    /^(PG|POSTGRES|DATABASE_|DIRECT_URL|DB_|SUPABASE_|NEXT_PUBLIC_SUPABASE_|DOCKER_(HOST|CONTEXT|CONFIG|TLS|CERT))/i;
  if (Object.keys(process.env).some((name) => connectionSetting.test(name))) {
    console.error("DB 또는 Docker 연결 환경변수를 해제하고 실행하세요.");
    process.exit(1);
  }

  const env = localDockerEnv();
  function docker(args, input) {
    return spawnSync("docker", args, { env, input, encoding: "utf8", timeout: 60000 });
  }

  // Inspect only non-secret fields. Pin exec to this ID even if the name is reused.
  const inspection = docker([
    "inspect",
    "--type",
    "container",
    "--format",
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
    !/^[a-f0-9]{64}$/.test(id) ||
    label !== project || (isolated && isolated.id !== id) ||
    running !== "true" ||
    !Array.isArray(bindings) ||
    !bindings.length ||
    !bindings.every(({ HostIp, HostPort }) => ["127.0.0.1", "::1"].includes(HostIp) && HostPort === String(isolated?.port ?? 54322))
  ) {
    console.error("로컬 프로젝트 또는 DB 루프백 포트가 일치하지 않습니다.");
    process.exit(1);
  }

  function psqlArgs(quiet = false) {
    return [
      "exec",
      "-i",
      id,
      "env",
      "-i",
      "PATH=/usr/local/bin:/usr/bin:/bin",
      "psql",
      ...(quiet ? ["-q"] : []),
      "-X",
      "-w",
      "-h",
      "/var/run/postgresql",
      "-p",
      "5432",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-At",
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      "VERBOSITY=verbose",
      // Forbid psql commands such as \connect in the input.
      "-c",
      `\\restrict ${randomBytes(16).toString("hex")}`,
      "-f",
      "-",
    ];
  }

  function psql(sql) {
    return docker(psqlArgs(), sql);
  }

  const version = psql("show server_version;");
  if (version.status !== 0 || !/^17\.\d+$/.test(version.stdout.trim())) {
    console.error("컨테이너 내부 PostgreSQL 17 연결 또는 버전 확인 실패");
    process.exit(1);
  }
  console.log(`${container} · PostgreSQL ${version.stdout.trim()}`);

  return { env, psql, psqlArgs, isolated: Boolean(isolated), target: { project, port: isolated?.port ?? 54322, id } };
}

// Playwright workers are separate processes. Refuse a missing target even in default mode.
export function workerTestDb(runId) {
  const target = JSON.parse(process.env.E2E_DB_TARGET ?? "null");
  if (!target || target.runId !== runId || !/^[0-9a-f]{8}$/.test(runId) ||
    target.api !== process.env.E2E_API_URL || target.mail !== process.env.E2E_MAIL_URL ||
    !/^[a-f0-9]{64}$/.test(target.id)) throw new Error("E2E DB 실행 정보 불일치");
  if (target.project !== "teum-booking-local-test") {
    selectLookupStack(target.project, target.port, target.id);
  } else if (target.port !== 54322 || isolated) throw new Error("E2E DB 포트 불일치");
  const db = localTestDb();
  if (db.target.id !== target.id) throw new Error("E2E DB 교체 감지");
  return db;
}
