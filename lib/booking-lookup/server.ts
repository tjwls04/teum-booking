import "server-only";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { bookingClient } from "../booking/server";
import { bytea, codeMac, compareCode, mac, newCode, sessionValues, sha, uuid, uuidBytes } from "./crypto";
import { type Config, proof } from "./security";

export function lookupClient(c: Config) {
  return bookingClient(`http://127.0.0.1:${c.apiPort}`);
}
type DB = ReturnType<typeof lookupClient>;
export async function shopId(db: DB, slug: string) {
  const { data, error } = await db.from("shops").select("id").eq("slug", slug).maybeSingle().retry(false);
  if (error || (data && !uuid(data.id))) throw Error("샵 조회 실패");
  return data?.id as string | undefined;
}

type Result = { data: unknown; error: { code: string } | null };
// PostgREST POSTs have retry disabled. Only a confirmed rollback may repeat.
export async function admission(call: () => PromiseLike<Result>, main: boolean) {
  for (let n = 0; n < 3; n++) {
    const { data, error } = await call();
    if (
      error
        ? error.code !== "40001"
        : !(main && data && typeof data === "object" && "status" in data && data.status === "retry")
    ) {
      if (error) throw Error("인증 DB 오류");
      return data;
    }
    if (n < 2) await delay(20 * (n + 1));
  }
  throw Error("승인 재판정 종료");
}

type Input = {
  slug: string;
  name: string;
  phone: string;
  browser: Buffer;
  tab: Buffer;
  ip: Buffer;
  flow: string;
  gen: number;
};
function browserArgs(c: Config, x: Pick<Input, "browser" | "tab" | "flow">) {
  return { p_browser: bytea(sha(x.browser)), p_proof: bytea(proof(c, x.browser, x.tab, x.flow)) };
}
async function ticket(db: DB, c: Config, x: Input, op: "request" | "resend" | "verify") {
  const args = {
    p_op: op,
    p_ip: bytea(x.ip),
    p_identity_version: c.iv,
    p_otp_version: c.ov,
    p_flow: x.flow,
    p_generation: x.gen,
    p_proof: browserArgs(c, x).p_proof,
  };
  const t = await admission(() => db.rpc("lookup_admit_ip", args).retry(false), false);
  if (t === null) return { status: "limited" } as const;
  if (t && typeof t === "object" && "status" in t && t.status === "unavailable")
    return { status: "unavailable" } as const;
  if (!t || typeof t !== "object" || !("ticket" in t) || !uuid(t.ticket)) throw Error("티켓 오류");
  return {
    status: "admitted" as const,
    id: t.ticket,
    challenge: "challenge" in t ? t.challenge : null,
  };
}
function customer(c: Config, x: Input, shop: string, ticket: string) {
  return {
    p_ticket: ticket,
    p_shop: shop,
    p_slug: x.slug,
    p_name: x.name,
    p_phone: x.phone,
    p_browser: browserArgs(c, x).p_browser,
    p_identity: bytea(mac(c.identity, "identity", c.iv, uuidBytes(shop), x.name, x.phone)),
  };
}

export async function approve(db: DB, c: Config, x: Input & { id: string; shop: string }) {
  const t = await ticket(db, c, x, x.gen === 1 ? "request" : "resend");
  if (t.status !== "admitted") return t;
  const code = newCode();
  const args = {
    ...customer(c, x, x.shop, t.id),
    p_key: x.id,
    p_number: bytea(mac(c.identity, "number", c.iv, x.phone)),
    p_code: bytea(codeMac(c.otp, c.ov, x.flow, x.gen, x.shop, code)),
  };
  const result = await admission(() => db.rpc("lookup_request", args).retry(false), true);
  if (!result || typeof result !== "object" || !("status" in result)) throw Error("승인 오류");
  if (result.status === "invalid") return { status: "restart" } as const;
  if (result.status === "unavailable") return { status: "unavailable" } as const;
  if (result.status === "limited") return { status: "limited" } as const;
  if (result.status === "stopped") return { status: "stopped" } as const;
  if (
    result.status !== "accepted" ||
    !("issued" in result) ||
    typeof result.issued !== "string" ||
    !Number.isFinite(Date.parse(result.issued)) ||
    ("attempt" in result && !uuid(result.attempt))
  )
    throw Error("승인 형식 오류");
  const issued = Date.parse(result.issued);
  const send =
    "attempt" in result && uuid(result.attempt)
      ? { attempt: result.attempt, flow: x.flow, gen: x.gen, issued, code, phone: x.phone }
      : null;
  return { status: "accepted", issued, send } as const;
}

export async function abandon(db: DB, c: Config, x: Pick<Input, "browser" | "tab" | "flow">) {
  const { error } = await db
    .rpc("lookup_abandon_flow", { p_flow: x.flow, ...browserArgs(c, x) })
    .retry(false);
  if (error) throw Error("흐름 종료 오류");
}

export async function verify(db: DB, c: Config, x: Input & { code: string; context: Buffer }) {
  const t = await ticket(db, c, x, "verify");
  if (t.status !== "admitted") return t;
  const shop = await shopId(db, x.slug);
  if (!shop) return { status: "restart" } as const;
  const check = compareCode(t.id, t.challenge, codeMac(c.otp, c.ov, x.flow, x.gen, shop, x.code));
  const token = randomBytes(32);
  // A normal incorrect answer MUST reach lookup_verify and commit its failure count.
  const { data, error } = await db
    .rpc("lookup_verify", {
      ...customer(c, x, shop, t.id),
      p_candidate: check.candidate,
      ...sessionValues(token),
      p_context: bytea(sha(x.context)),
    })
    .retry(false);
  if (error) throw Error("인증 결과 불명");
  const status: unknown = data;
  if (status === "invalid" || status === "locked" || status === "restart" || status === "unavailable")
    return { status } as const;
  if (data !== "verified" || !check.matched) throw Error("인증 결과 오류");
  return { status: "verified", token: token.toString("hex") } as const;
}

import type { CustomerAction, LookupBooking, LookupList, LookupDetail } from "./types";

function summary(item: unknown): LookupBooking {
  const b = item as LookupBooking;
  if (
    !b ||
    !uuid(b.bookingId) ||
    typeof b.serviceName !== "string" ||
    !b.serviceName ||
    typeof b.startsAt !== "string" ||
    !Number.isFinite(Date.parse(b.startsAt)) ||
    !["pending_deposit", "confirmed", "completed", "no_show", "cancelled", "expired"].includes(b.status) ||
    !["not_required", "awaiting_transfer", "reported", "verified"].includes(b.depositStatus)
  )
    throw Error("목록 형식 오류");
  const { bookingId, serviceName, startsAt, status, depositStatus } = b;
  return { bookingId, serviceName, startsAt, status, depositStatus };
}

export function listResult(value: unknown): LookupList {
  const { status, serverNow, expiresAt, upcoming, ended } = value as LookupList;
  if (
    status !== "authenticated" ||
    typeof serverNow !== "string" ||
    typeof expiresAt !== "string" ||
    !Number.isFinite(Date.parse(serverNow)) ||
    !Number.isFinite(Date.parse(expiresAt)) ||
    !Array.isArray(upcoming) ||
    !Array.isArray(ended)
  )
    throw Error("목록 응답 오류");
  return { status, serverNow, expiresAt, upcoming: upcoming.map(summary), ended: ended.map(summary) };
}

export async function sessionRequest(
  db: DB,
  op: "list" | "logout" | CustomerAction,
  x: {
    slug: string;
    token: Buffer;
    browser: Buffer;
    context: Buffer;
    ip: Buffer;
    expiredOnly: boolean;
    bookingId?: string;
  },
) {
  const { p_token, p_binding } = sessionValues(x.token);
  const proof = {
    p_token,
    p_browser: bytea(sha(x.browser)),
    p_context: bytea(sha(x.context)),
    p_slug: x.slug,
  };
  const limit = await db.rpc("lookup_admit_session", { ...proof, p_op: op, p_ip: bytea(x.ip) }).retry(false);
  if (limit.error || typeof limit.data !== "boolean") throw Error("인입 확인 실패");
  if (!limit.data) return { status: "limited" } as const;
  if (op === "logout") {
    const { data, error } = await db
      .rpc("lookup_logout", { ...proof, p_expired_only: x.expiredOnly })
      .retry(false);
    if (error || typeof data !== "boolean") throw Error("종료 결과 불명");
    return data ? ({ status: "closed" } as const) : ({ status: "expired" } as const);
  }
  if (op !== "list") {
    const { data, error } = await db
      .rpc("lookup_action", { ...proof, p_binding, p_booking: x.bookingId, p_op: op })
      .retry(false);
    if (error) throw Error("예약 확인 실패");
    if (data?.status === "expired") return { status: "expired" } as const;
    if (data?.status === "forbidden") return { status: "forbidden" } as const;
    if (
      data?.status !== "detail" ||
      data.booking?.shopSlug !== x.slug ||
      !Number.isFinite(Date.parse(data.expiresAt)) ||
      !Number.isFinite(Date.parse(data.booking?.serverNow))
    )
      throw Error("상세 응답 오류");
    return data as LookupDetail;
  }
  const { data, error } = await db.rpc("lookup_list", { ...proof, p_binding }).retry(false);
  if (error) throw Error("조회 실패");
  if (data?.status === "expired") return { status: "expired" } as const;
  return listResult(data);
}
