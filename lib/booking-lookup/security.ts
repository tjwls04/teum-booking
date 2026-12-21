import "server-only";
import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { getSupabaseConfig } from "../supabase/config";
import { equalHex, generation, mac, secret, uuid, uuidBytes } from "./crypto";

function port(s: string | undefined) {
  return s && /^[1-9]\d{3,4}$/.test(s) && +s >= 1024 && +s <= 65535 ? +s : null;
}
function version(s: string | undefined) {
  return s && /^[1-9]\d{0,9}$/.test(s) && generation(+s) ? +s : null;
}

// No production provider in E. The runner creates fresh independent keys and pins both listeners.
export function lookupSettings() {
  if (
    process.env.RENDER ||
    process.env.VERCEL ||
    process.env.BOOKING_LOOKUP_TARGET !== "isolated" ||
    Object.keys(process.env).some((k) => /^(?:NCP|SENS|NAVER_CLOUD)_/.test(k))
  )
    return null;
  const origin = process.env.BOOKING_APP_ORIGIN;
  const project = process.env.BOOKING_LOOKUP_PROJECT;
  const smsPort = port(process.env.BOOKING_LOOKUP_PORT);
  const apiPort = port(process.env.BOOKING_LOOKUP_API_PORT);
  const runner = secret(process.env.BOOKING_LOOKUP_RUNNER);
  const otp = secret(process.env.BOOKING_LOOKUP_OTP_SECRET);
  const identity = secret(process.env.BOOKING_LOOKUP_IDENTITY_SECRET);
  const iv = version(process.env.BOOKING_LOOKUP_IDENTITY_VERSION);
  const ov = version(process.env.BOOKING_LOOKUP_OTP_VERSION);
  if (
    !origin ||
    !/^https?:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
    !port(new URL(origin).port) ||
    !project ||
    !/^teum-find-[0-9a-f]{24}$/.test(project) ||
    !apiPort ||
    !smsPort ||
    new Set([apiPort, smsPort, Number(new URL(origin).port)]).size !== 3 ||
    !runner
  )
    return null;
  // Distinguish an isolated runner with broken credentials from an unrecognised deployment.
  if (
    !otp ||
    !identity ||
    !iv ||
    !ov ||
    runner.equals(otp) ||
    runner.equals(identity) ||
    otp.equals(identity) ||
    !process.env.SUPABASE_SECRET_KEY?.startsWith("sb_secret_")
  )
    return "unavailable" as const;
  try {
    if (getSupabaseConfig().url !== `http://127.0.0.1:${apiPort}/`) return "unavailable" as const;
  } catch {
    return "unavailable" as const;
  }
  return { origin, project, smsPort, apiPort, runner, otp, identity, iv, ov };
}

export function configuration() {
  const settings = lookupSettings();
  return settings === "unavailable" ? null : settings;
}
export type Config = NonNullable<ReturnType<typeof configuration>>;

export function network(value: string | null) {
  if (!value || value.includes("%") || !isIP(value)) return null;
  if (isIP(value) === 4) return Buffer.from([4, ...value.split(".").map(Number)]);
  const host = new URL(`http://[${value}]/`).hostname.slice(1, -1);
  const [head, tail] = host.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const bytes = Buffer.from(
    [...left, ...Array(8 - left.length - right.length).fill("0"), ...right]
      .map((x) => x.padStart(4, "0"))
      .join(""),
    "hex",
  );
  if (bytes.subarray(0, 12).equals(Buffer.from("00000000000000000000ffff", "hex")))
    return Buffer.concat([Buffer.from([4]), bytes.subarray(12)]);
  return Buffer.concat([Buffer.from([6]), bytes.subarray(0, 8)]);
}

// Only the local runner signs the one trusted IP header. Never consult forwarded IP chains.
export function ingress(request: Request, c: Config) {
  const h = request.headers;
  if(h.get("origin")!==c.origin || h.get("sec-fetch-site")!=="same-origin" || new URL(request.url).search) return null;
  return signedIngress(h,c);
}

export function signedIngress(h:Pick<Headers,"get">,c:Config) {
  const ip = h.get("x-lookup-ip");
  const net = network(ip);
  const [stamp, signature, ...extra] = (h.get("x-lookup-run") ?? "").split(".");
  if (
    !net ||
    !ip ||
    extra.length ||
    !/^\d{13}$/.test(stamp) ||
    Math.abs(Date.now() - Number(stamp)) > 10000 ||
    h.get("host") !== new URL(c.origin).host ||
    !equalHex(mac(c.runner, "ingress", 1, c.project, c.origin, c.apiPort, ip, stamp), signature)
  )
    return null;
  return mac(c.identity, "ip", c.iv, net);
}

export async function readJson(request: Request) {
  if (
    !/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get("content-type") ?? "") ||
    request.headers.has("content-encoding") ||
    Number(request.headers.get("content-length")) > 4096 ||
    !request.body
  )
    return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0,
    text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const o: unknown = JSON.parse(text + decoder.decode());
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// Small process-local guard for preflight only. Sending and verifying always use the DB limits.
const windows = new Map<string, number>();
let minute = 0;
export function allowPrepare(ip: Buffer) {
  const now = Math.floor(Date.now() / 60000);
  if (now !== minute) {
    windows.clear();
    minute = now;
  }
  const key = ip.toString("hex");
  const n = windows.get(key) ?? 0;
  if (n >= 12 || (!n && windows.size >= 1024)) return false;
  windows.set(key, n + 1);
  return true;
}

export function proof(c: Config, browser: Buffer, tab: Buffer, flow: string) {
  return mac(c.identity, "flow", c.iv, browser, tab, uuidBytes(flow));
}
export function prepareKey(
  c: Config,
  browser: Buffer,
  tab: Buffer,
  slug: string,
  shop: string,
  flow: string,
  gen: number,
) {
  const body = [randomUUID(), Date.now(), flow, gen, shop].join(".");
  return `${body}.${mac(c.identity, "request", c.iv, body, slug, browser, tab).toString("hex")}`;
}
export function openKey(c: Config, browser: Buffer, tab: Buffer, slug: string, key: unknown, resend: boolean) {
  if (typeof key !== "string") return null;
  const fields = key.split(".");
  const [id, time, flow, g, shop, signature] = fields;
  const age = Date.now() - Number(time);
  if (
    fields.length !== 6 ||
    !uuid(id) ||
    !uuid(flow) ||
    !uuid(shop) ||
    !generation(+g) ||
    +g > 1 !== resend ||
    !/^\d{13}$/.test(time) ||
    age < 0 ||
    age >= 86400000 ||
    !equalHex(mac(c.identity, "request", c.iv, fields.slice(0, 5).join("."), slug, browser, tab), signature)
  )
    return null;
  return { id, flow, gen: +g, shop };
}
