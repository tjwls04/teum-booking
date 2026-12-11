import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const [action, ...extraArgs] = process.argv.slice(2);
const commands = new Map([
  ["start", ["start"]],
  ["stop", ["stop"]],
  ["reset", ["db", "reset", "--local", "--no-seed"]],
]);
const command = commands.get(action);
if (!command || extraArgs.length > 0) {
  console.error("Use npm run db:start, db:stop, or db:reset without extra arguments.");
  process.exit(1);
}

const dockerEnv = { HOME: process.env.HOME, PATH: process.env.PATH };
const dockerHost = execFileSync(
  "docker",
  ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
  { encoding: "utf8", env: dockerEnv },
).trim();
if (!dockerHost.startsWith("unix:///")) {
  console.error("Select a local Docker context with a Unix socket.");
  process.exit(1);
}

const root = fileURLToPath(new URL("../", import.meta.url));
const workdir = mkdtempSync(join(tmpdir(), "teum-local-db-"));
try {
  // Give the CLI only the local config and SQL migrations, without app env or linked state.
  const projectDir = join(workdir, "supabase");
  mkdirSync(projectDir);
  copyFileSync(join(root, "supabase/config.toml"), join(projectDir, "config.toml"));
  cpSync(join(root, "supabase/migrations"), join(projectDir, "migrations"), {
    recursive: true,
  });

  const result = spawnSync(join(root, "node_modules/.bin/supabase"), command, {
    cwd: workdir,
    env: {
      ...dockerEnv,
      DOCKER_HOST: dockerHost,
      SUPABASE_HOME: join(workdir, ".supabase"),
      SUPABASE_NO_KEYRING: "1",
      SUPABASE_TELEMETRY_DISABLED: "1",
      SUPABASE_NO_UPDATE_NOTIFIER: "1",
    },
    // The CLI's start summary includes local keys and the DB password.
    stdio: action === "start" ? ["inherit", "ignore", "inherit"] : "inherit",
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
  if (action === "start" && result.status === 0) {
    console.log("Local Supabase is running. See README.md for connection addresses.");
  }
} finally {
  rmSync(workdir, { recursive: true, force: true });
}
