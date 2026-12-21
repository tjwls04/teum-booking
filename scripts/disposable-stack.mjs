// The caller cannot supply a project, port, DB URL or credentials. Only HTTP tests start the full stack.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { constants, cpSync, mkdirSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { localDockerEnv } from "./local-docker.mjs";
import { selectLookupStack } from "./local-test-db.mjs";

export async function startStack(full = false, upgrade = false) {
  if (
    process.argv.length !== 2 ||
    Object.keys(process.env).some((k) =>
      /^(PG|POSTGRES|DATABASE_|DIRECT_URL|DB_|SUPABASE_|NEXT_PUBLIC_SUPABASE_|DOCKER_(HOST|CONTEXT|CONFIG|TLS|CERT))/i.test(
        k,
      ),
    )
  )
    throw new Error("추가 인수 또는 외부 연결 설정 거부");
  const env = localDockerEnv();
  const root = fileURLToPath(new URL("../", import.meta.url));
  const project = `teum-find-${randomBytes(12).toString("hex")}`;
  const label = `com.supabase.cli.project=${project}`;
  const network = `supabase_network_${project}`;
  const freePort = () =>
    new Promise((resolve, reject) => {
      const server = createServer().once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const { port } = server.address();
        server.close(() => resolve(port));
      });
    });
  const port = await freePort();
  const reserved = new Set([port]);
  async function anotherPort() {
    if (!full) return;
    let value;
    do {
      value = await freePort();
    } while (reserved.has(value));
    reserved.add(value);
    return value;
  }
  const api = await anotherPort(),
    mail = await anotherPort(),
    studio = await anotherPort();
  function docker(...args) {
    const r = spawnSync("docker", args, { env, encoding: "utf8", timeout: 30000 });
    if (r.status !== 0) throw new Error("Docker 대상 확인 실패");
    return r.stdout.trim();
  }
  function empty() {
    return ["container", "volume", "network"].every(
      (type) =>
        !docker(type, "ls", ...(type === "container" ? ["-a"] : []), "-q", "--filter", `label=${label}`) &&
        !docker(type, "ls", ...(type === "container" ? ["-a"] : []), "-q", "--filter", `name=${project}`),
    );
  }
  if (!empty()) throw new Error("기존 프로젝트가 있어 중단");
  const work = mkdtempSync(join(tmpdir(), "teum-find-"));
  const cli = (...args) =>
    spawnSync(join(root, "node_modules/.bin/supabase"), args, {
      cwd: work,
      encoding: "utf8",
      timeout: 180000,
      env: {
        ...env,
        SUPABASE_HOME: join(work, ".supabase"),
        SUPABASE_NO_KEYRING: "1",
        SUPABASE_TELEMETRY_DISABLED: "1",
        SUPABASE_NO_UPDATE_NOTIFIER: "1",
      },
    });
  const dir = join(work, "supabase");
  mkdirSync(dir);
  const config = full
    ? readFileSync(join(root, "supabase/config.toml"), "utf8")
        .replace("teum-booking-local-test", project)
        .replace(/^port = (5432[1-4])$/gm, (_, n) => `port = ${[api, port, studio, mail][Number(n) - 54321]}`)
    : `project_id = "${project}"
[db]
port = ${port}
major_version = 17
[db.seed]
enabled = false
`;
  if (
    !config.includes(`project_id = "${project}"`) ||
    [...reserved].some((n) => !config.includes(`port = ${n}\n`))
  )
    throw new Error("격리 설정 생성 실패");
  writeFileSync(join(dir, "config.toml"), config);
  const pending = ["20261220010000_lookup_review.sql", "20261221010000_lookup_sessions.sql","20261221020000_lookup_actions.sql"];
  const source = join(root, "supabase/migrations");
  const migrations = join(dir, "migrations");
  cpSync(source, migrations, {
    recursive: true,
    filter: (path) => !upgrade || !pending.some((file) => path === join(source, file)),
  });
  console.log(`격리 ${project} · 127.0.0.1:${port}`);
  const net = docker(
    "network",
    "create",
    "--driver",
    "bridge",
    "--opt",
    "com.docker.network.bridge.host_binding_ipv4=127.0.0.1",
    "--label",
    label,
    network,
  );
  process.once("exit", () => {
    try {
      if (cli("stop", "--project-id", project, "--no-backup").status !== 0) throw new Error("격리 스택 종료 실패");
      if (docker("network", "ls", "-q", "--no-trunc", "--filter", `id=${net}`) === net)
        docker("network", "rm", net);
      if (!empty()) throw new Error("격리 자원 잔존");
      console.log(`${project} · 컨테이너·볼륨·네트워크 잔존 0`);
    } catch (err) {
      console.error(project, err.message);
      process.exitCode = 1;
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => process.exit(1));
  const start = full ? cli("start") : cli("db", "start");
  if (start.status !== 0) {
    const progress = start.stderr?.match(
      /(?:Applying migration [\w.]+|SQLSTATE [A-Z0-9]{5}|At statement \d+|[Ee]rror [a-z ]{1,45})/g,
    );
    throw new Error(`전용 DB 시작 실패 ${start.status} ${progress?.slice(-4)}`);
  }
  const id = docker("inspect", "--type", "container", "--format", "{{.Id}}", `supabase_db_${project}`);
  selectLookupStack(project, port, id);
  if (upgrade) {
    return () => {
      const file = pending.shift();
      if (!file) throw Error("적용할 마이그레이션 없음");
      cpSync(join(source, file), join(migrations, file));
      if (cli("migration", "up", "--local").status !== 0) throw Error("격리 순차 적용 실패");
    };
  }
  if (!full) return;
  const status = cli("status", "-o", "env");
  if (status.status !== 0) throw new Error("격리 API 확인 실패");
  const values = Object.fromEntries(
    [...status.stdout.matchAll(/^([A-Z_]+)="([^"]*)"$/gm)].map(([, k, v]) => [k, v]),
  );
  const ids = docker("ps", "--filter", `label=${label}`, "-q").split("\n");
  const ports = ids.flatMap((id) =>
    Object.values(JSON.parse(docker("inspect", "--format", "{{json .NetworkSettings.Ports}}", id)))
      .flat()
      .filter(Boolean),
  );
  for (const [key, expected] of [
    ["API_URL", api],
    ["MAILPIT_URL", mail],
  ]) {
    if (values[key] !== `http://127.0.0.1:${expected}`) throw new Error("격리 API 포트 불일치");
    const bindings = ports.filter((p) => p.HostPort === String(expected));
    if (!bindings.length || !bindings.every((p) => ["127.0.0.1", "::1"].includes(p.HostIp)))
      throw new Error("격리 API 노출");
  }
  if (!values.SECRET_KEY?.startsWith("sb_secret_") || !values.PUBLISHABLE_KEY?.startsWith("sb_publishable_"))
    throw new Error("격리 키 누락");
  // Isolate Next build output and exclude local env files even on concurrent runs.
  const app = join(work, "app-root");
  mkdirSync(app);
  for (const name of [
    "app",
    "lib",
    "public",
    "node_modules",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "proxy.ts",
    "postcss.config.mjs",
    "next.config.ts",
  ]) {
    cpSync(join(root, name), join(app, name), {
      recursive: true,
      verbatimSymlinks: true,
      mode: constants.COPYFILE_FICLONE,
    });
  }
  return { app, values };
}
