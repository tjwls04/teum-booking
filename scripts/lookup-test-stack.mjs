// The caller cannot supply a project, port, DB URL or credentials. PostgreSQL only.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { localDockerEnv } from "./local-docker.mjs";
import { selectLookupStack } from "./local-test-db.mjs";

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
const port = await new Promise((resolve, reject) => {
  const server = createServer().once("error", reject);
  server.listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});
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
writeFileSync(
  join(dir, "config.toml"),
  `project_id = "${project}"
[db]
port = ${port}
major_version = 17
[db.seed]
enabled = false
`,
);
cpSync(join(root, "supabase/migrations"), join(dir, "migrations"), { recursive: true });
console.log(`S7-9D ${project} · 127.0.0.1:${port}`);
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
    if (docker("network", "ls", "-q", "--no-trunc", "--filter", `id=${net}`) === net) docker("network", "rm", net);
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
const start = cli("db", "start");
if (start.status !== 0) {
  const progress = start.stderr?.match(
    /(?:Applying migration [\w.]+|SQLSTATE [A-Z0-9]{5}|At statement \d+|[Ee]rror [a-z ]{1,45})/g,
  );
  throw new Error(`전용 DB 시작 실패 ${start.status} ${progress?.slice(-4)}`);
}
const id = docker("inspect", "--type", "container", "--format", "{{.Id}}", `supabase_db_${project}`);
selectLookupStack(project, port, id);
await import("./test-db.mjs");
if (process.exitCode) process.exit(process.exitCode);
