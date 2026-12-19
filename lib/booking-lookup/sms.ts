import "server-only";
import { randomBytes, createHmac } from "node:crypto";
import { request } from "node:http";
import { equalHex, uuid } from "./crypto";
import { configuration, type Config } from "./security";
import { lookupClient } from "./server";

type Send = { attempt: string; flow: string; gen: number; issued: number; code: string; phone: string };
type SmsResult = { status: "accepted"; providerId: string } | { status: "rejected" | "uncertain" };

export function message(code: string) {
  if (!/^[0-9]{6}$/.test(code)) throw Error("단문 형식 오류");
  return `[틈예약] 인증번호 ${code} (3분 이내 입력)`;
}

// One local POST, no DNS, proxies, redirects, pooled socket replay or SDK retries.
function post(c: Config, path: "/ready" | "/sms", body: string) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const signature = createHmac("sha256", c.runner)
      .update(`${path}\n${body}`)
      .digest("hex");
    const req = request(
      {
        host: "127.0.0.1",
        port: c.smsPort,
        method: "POST",
        path,
        agent: false,
        signal: AbortSignal.timeout(2000),
        headers: { "content-type": "application/json", "x-signature": signature },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("error", reject);
        res.on("data", (chunk) => {
          text += chunk;
          if (text.length > 1024) res.destroy(Error("응답 초과"));
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}
export async function ready(c: Config) {
  try {
    const challenge = randomBytes(32).toString("hex");
    const body = JSON.stringify({ challenge, project: c.project, origin: c.origin, api: c.apiPort });
    const r = await post(c, "/ready", body);
    return (
      r.status === 200 &&
      equalHex(
        createHmac("sha256", c.runner)
          .update(`ready\n${body}`)
          .digest(),
        r.body,
      )
    );
  } catch {
    return false;
  }
}
async function deliver(c: Config, job: Send): Promise<SmsResult> {
  try {
    const r = await post(c, "/sms", JSON.stringify({ to: job.phone, text: message(job.code) }));
    const data = JSON.parse(r.body);
    if (r.status === 202 && data?.accepted === true && uuid(data.id))
      return { status: "accepted", providerId: data.id };
    if ([401, 429].includes(r.status) && data?.accepted === false) return { status: "rejected" };
  } catch {
    /* unknown delivery */
  }
  return { status: "uncertain" };
}
const day = (ms: number) => Math.floor((ms + 32400000) / 86400000);
export function sendable(issued: number, now: number) {
  return issued <= now && now - issued < 180000 && day(issued) === day(now);
}
export async function dispatch(job: Send | null) {
  if (!job) return;
  try {
    const c = configuration();
    if (!c || !sendable(job.issued, Date.now()) || !(await ready(c))) return;
    const db = lookupClient(c);
    const { data: claim, error } = await db
      .rpc("lookup_claim_send", { p_attempt: job.attempt, p_flow: job.flow, p_generation: job.gen })
      .retry(false);
    if (error || !uuid(claim)) return;
    const current = configuration();
    if (
      !current ||
      current.project !== c.project ||
      current.smsPort !== c.smsPort ||
      !current.runner.equals(c.runner) ||
      !sendable(job.issued, Date.now())
    )
      return;
    const result = await deliver(c, job);
    const finish = await db
      .rpc("lookup_finish_send", {
        p_attempt: job.attempt,
        p_claim: claim,
        p_result: result.status,
        p_provider: result.status === "accepted" ? result.providerId : null,
      })
      .retry(false);
    if (finish.error || finish.data !== true) console.warn("lookup_finish_unconfirmed");
  } catch {
    console.warn("lookup_dispatch_unconfirmed");
  }
}
