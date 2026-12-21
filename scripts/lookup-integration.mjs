// No inherited app configuration, .env files, test hooks in the app, or saved HTTP traces.
import { fork, spawn, spawnSync } from "node:child_process";
import { randomBytes, createHmac, createHash, randomInt } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { request } from "node:http";
import { createServer, request as tlsRequest } from "node:https";
import { createServer as socket } from "node:net";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { startStack } from "./disposable-stack.mjs";
import { localTestDb } from "./local-test-db.mjs";
import { createClient } from "@supabase/supabase-js";
import { suite } from "./lookup-integration.test.mjs";

const { app, values } = await startStack(true);
const db = localTestDb();
if (!db.isolated) throw Error("전용 스택 필요");
const sql = (query) => {
  const r = db.psql(query);
  if (r.status !== 0) throw Error(`격리 DB 검사 실패 ${r.stderr.match(/ERROR:\s+(\w{5}):/)?.[1] ?? ""}`);
  return r.stdout.trim().split("\n").at(-1);
};
const listen = async (server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
};
const reserve = socket();
const port = await listen(reserve);
await new Promise((r) => reserve.close(r));
const clean = { HOME: process.env.HOME, PATH: process.env.PATH, NEXT_TELEMETRY_DISABLED: "1" };
const runner = randomBytes(32),
  project = db.target.project,
  api = Number(new URL(values.API_URL).port);
const key = () => randomBytes(32).toString("base64url");
const appEnv = {
  ...clean,
  NEXT_PUBLIC_SUPABASE_URL: values.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: values.PUBLISHABLE_KEY,
};
const next = join(app, "node_modules/.bin/next");
const children = new Set();
process.once("exit", () => {
  for (const child of children) child.kill("SIGKILL");
});
function track(child) {
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}
let log = "";
function start(args, env, command = next) {
  const child = track(spawn(command, args, { cwd: app, env, stdio: ["ignore", "pipe", "pipe"] }));
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", (data) => {
      log += data;
    });
  return child;
}
const built = start(["run", "build"], appEnv, "npm");
if ((await once(built, "exit"))[0] !== 0) throw Error("격리 빌드 실패");
console.log("격리 Next.js 빌드 통과");
const sms = track(
  fork(new URL("./lookup-sms-server.mjs", import.meta.url), [], {
    env: clean,
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  }),
);
const records = [];
sms.on("message", (m) => {
  if (m.event === "sms") records.push(m);
});
async function ipc(msg, event) {
  const controller = new AbortController();
  try {
    const result = new Promise((resolve, reject) => {
      const listener = (data) => {
        if (data.event === event) resolve(data);
      };
      sms.on("message", listener);
      controller.signal.onabort = () => sms.off("message", listener);
      const timer = setTimeout(() => reject(Error("IPC 시간 초과")), 3000);
      controller.signal.addEventListener("abort", () => clearTimeout(timer));
    });
    sms.send(msg);
    return await result;
  } finally {
    controller.abort();
  }
}

// A self-signed loopback TLS endpoint is used only by the two isolated browser contexts.
writeFileSync(
  join(app, "local.cnf"),
  "[req]\ndistinguished_name=dn\nprompt=no\nx509_extensions=ext\n[dn]\nCN=127.0.0.1\n[ext]\nsubjectAltName=IP:127.0.0.1\n",
);
if (
  spawnSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-config",
      "local.cnf",
      "-keyout",
      "local.key",
      "-out",
      "local.crt",
    ],
    { cwd: app, env: clean, stdio: "ignore" },
  ).status !== 0
)
  throw Error("시험 TLS 준비 실패");
const cert = readFileSync(join(app, "local.crt"));
function sign(ip, stamp) {
  const h = createHmac("sha256", runner);
  for (const v of ["teum/lookup/ingress", 1, project, origin, api, ip, stamp]) {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(typeof v === "string" ? Buffer.byteLength(v) : v);
    h.update(b);
    if (typeof v === "string") h.update(v);
  }
  return h.digest("hex");
}
const access = key();
const edge = createServer({ key: readFileSync(join(app, "local.key")), cert }, (req, res) => {
  if (req.headers["x-test-access"] !== access) return res.writeHead(403).end();
  const headers = { ...req.headers };
  delete headers["x-test-access"];
  const ip = headers["x-fixture-address"] ?? "127.0.0.1";
  delete headers["x-fixture-address"];
  const stamp = String(Date.now());
  headers["x-lookup-ip"] = ip;
  headers["x-lookup-run"] = `${stamp}.${sign(ip, stamp)}`;
  const upstream = request({ host: "127.0.0.1", port, path: req.url, method: req.method, headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  upstream.on("error", () => res.writeHead(502).end());
  req.pipe(upstream);
});
const origin = `https://127.0.0.1:${await listen(edge)}`;
const { port: smsPort } = await ipc({ init: { key: runner.toString("base64url"), project, origin, api } }, "port");
const env = {
  ...appEnv,
  SUPABASE_SECRET_KEY: values.SECRET_KEY,
  BOOKING_APP_ORIGIN: origin,
  BOOKING_LOOKUP_API_PORT: String(api),
  BOOKING_LOOKUP_PROJECT: project,
  BOOKING_LOOKUP_TARGET: "isolated",
  BOOKING_LOOKUP_RUNNER: runner.toString("base64url"),
  BOOKING_LOOKUP_PORT: String(smsPort),
  BOOKING_LOOKUP_OTP_SECRET: key(),
  BOOKING_LOOKUP_IDENTITY_SECRET: key(),
  BOOKING_LOOKUP_OTP_VERSION: "1",
  BOOKING_LOOKUP_IDENTITY_VERSION: "1",
};
let server;
async function stop() {
  if (server?.exitCode === null && !server.signalCode) {
    const done = once(server, "exit");
    server.kill("SIGKILL");
    await done;
  }
}
async function boot(settings = env) {
  await stop();
  server = start(["start", "-H", "127.0.0.1", "-p", String(port)], settings);
  for (let n = 0; n < 80; n++) {
    try {
      if (
        (
          await fetch(`http://127.0.0.1:${port}/api/health`, {
            redirect: "error",
            signal: AbortSignal.timeout(1000),
          })
        ).ok
      )
        return;
    } catch {}
    await delay(100);
  }
  throw Error("격리 앱 준비 실패");
}
function post(op, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const t = performance.now();
    const req = tlsRequest(
      `${origin}/api/booking-lookup/${op}`,
      {
        method: "POST",
        ca: cert,
        agent: false,
        signal: AbortSignal.timeout(12000),
        headers: {
          origin,
          "x-test-access": access,
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
          ...headers,
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (b) => {
          raw += b;
        });
        res.on("error", reject);
        res.on("end", () => {
          try {
            resolve({
              status: res.statusCode,
              body: raw ? JSON.parse(raw) : null,
              headers: res.headers,
              size: Buffer.byteLength(raw),
              end: Date.now(),
              ms: performance.now() - t,
            });
          } catch {
            reject(Error("응답 형식 오류"));
          }
        });
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

let failed = false;
try {
  await boot({ ...appEnv, BOOKING_LOOKUP_TARGET: "isolated" });
  for (const op of ["prepare", "request", "resend", "verify", "abandon","list","logout","confirm","report","cancel"]) {
    if ((await post(op, {})).status !== 404) throw Error("운영 기본 차단 실패");
  }
  await boot({ ...env, RENDER: "true" });
  if ((await post("prepare", {})).status !== 404) throw Error("배포 차단 실패");
  if (sql("select count(*) from lookup_private.tickets") !== "0") throw Error("비활성 DB 쓰기");
  console.log("운영 비활성 10개 API 및 모의 설정+배포 거절");
  await boot();
  const phone = `010${randomInt(10000000, 100000000)}`;
  const seed = readFileSync(new URL("../supabase/verify/lookup_fixture.sql", import.meta.url), "utf8").split(
    "create function pg_temp.ticket",
  )[0];
  sql(seed.replaceAll("010-0000 0000", phone));
  const markers = [
    phone,
    env.BOOKING_LOOKUP_RUNNER,
    env.BOOKING_LOOKUP_OTP_SECRET,
    env.BOOKING_LOOKUP_IDENTITY_SECRET,
    values.SECRET_KEY,
    access,
  ];
  const witness = async (p, u, code) => {
    const mac = (k, purpose, ...fields) => {
      const h = createHmac("sha256", Buffer.from(k, "base64url"));
      const int = (n) => Buffer.from(n.toString(16).padStart(8, "0"), "hex");
      for (const item of [`teum/lookup/${purpose}`, 1, ...fields]) {
        if (typeof item === "string") h.update(int(Buffer.byteLength(item))).update(item);
        else h.update(typeof item === "number" ? int(item) : item);
      }
      return h.digest();
    };
    const hex = (s) => Buffer.from(s, "hex");
    const browser = hex(p.h.cookie.split("=")[1]);
    const proof = mac(env.BOOKING_LOOKUP_IDENTITY_SECRET, "flow", browser, hex(p.h["x-lookup-tab"]), u(p.flow));
    const candidate = mac(
      env.BOOKING_LOOKUP_OTP_SECRET,
      "otp",
      u(p.flow),
      1,
      u(p.requestKey.split(".")[4]),
      Buffer.from(code),
    );
    const api = createClient(values.API_URL, values.SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const bytes = (b) => `\\x${b.toString("hex")}`;
    const { data, error } = await api
      .rpc("lookup_admit_ip", {
        p_op: "verify",
        p_ip: bytes(randomBytes(32)),
        p_identity_version: 1,
        p_otp_version: 1,
        p_flow: p.flow,
        p_generation: 1,
        p_proof: bytes(proof),
      })
      .retry(false);
    if (
      error ||
      data?.challenge !== createHash("sha256").update(u(data.ticket)).update(candidate).digest("hex") ||
      JSON.stringify(data).includes(candidate.toString("hex"))
    )
      throw Error("challenge 불일치");
    const params = {
      p_ticket: data.ticket,
      p_shop: p.requestKey.split(".")[4],
      p_slug: "find-1",
      p_name: "다른 고객",
      p_phone: phone,
      ...Object.fromEntries(
        ["browser", "identity", "candidate", "token", "context", "binding"].map((k) => [
          `p_${k}`,
          bytes(randomBytes(32)),
        ]),
      ),
    };
    for (let n = 0; n < 2; n++) {
      const answer = await api.rpc("lookup_verify", params).retry(false);
      if (
        answer.error ||
        answer.data !== "restart" ||
        sql("select count(*) from lookup_private.tickets") !== "0"
      )
        throw Error("티켓 소비 오류");
    }
    return candidate.toString("hex");
  };
  await suite({
    origin,
    phone,
    sql,
    access,
    witness,
    post,
    records,
    mode: (mode) => ipc({ mode }, "set"),
    boot,
    keyVersion: (otp, identity = 1) =>
      boot({
        ...env,
        BOOKING_LOOKUP_OTP_VERSION: String(otp),
        BOOKING_LOOKUP_IDENTITY_VERSION: String(identity),
      }),
    stop,
    markers,
    sms,
    values,
  });
  if (markers.some((v) => log.includes(v)) || log.includes("가 A")) throw Error("서버 로그 표식 유출");
  const build = join(app, ".next");
  for (const file of readdirSync(build, { recursive: true }).filter((x) =>
    /^(static|server)\/.*\.(js|map|json)$/.test(x),
  )) {
    const source = readFileSync(join(build, file), "utf8");
    if (
      source.includes("lookup-sms-server.mjs") ||
      source.includes("전용 실행기 필요") ||
      markers.slice(0, 6).some((v) => source.includes(v))
    )
      throw Error("번들 표식 유출");
  }
  console.log("로그·번들 표식 검사 통과");
} catch (e) {
  failed = true;
  const at = e.stack?.match(/lookup-(?:browser|integration|ui)(?:\.test)?\.mjs:\d+:\d+/g);
  console.error("통합 실패", at?.slice(0, 3), e.code?.match(/^[A-Z_]+$/)?.[0] ?? "");
} finally {
  await stop();
  edge.closeAllConnections();
  edge.close();
  if (sms.connected) sms.disconnect();
  records.length = 0;
  if (failed) process.exitCode = 1;
}
