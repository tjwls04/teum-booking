import { spawnSync } from "node:child_process";

export function localDockerEnv() {
  const env = { HOME: process.env.HOME, PATH: process.env.PATH };
  const result = spawnSync(
    "docker",
    ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
    { encoding: "utf8", env },
  );
  const host = result.stdout?.trim();
  if (result.status !== 0 || !host?.startsWith("unix:///")) {
    console.error("Select a local Docker context with a Unix socket.");
    process.exit(1);
  }
  return { ...env, DOCKER_HOST: host };
}
