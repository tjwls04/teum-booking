import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { after, type NextRequest, NextResponse } from "next/server";
import { validSlug } from "../../../../lib/booking/types";
import { generation, hex32, identity, uuid } from "../../../../lib/booking-lookup/crypto";
import {
  allowPrepare,
  lookupSettings,
  ingress,
  openKey,
  prepareKey,
  readJson,
} from "../../../../lib/booking-lookup/security";
import {
  abandon,
  approve,
  lookupClient,
  shopId,
  verify,
  sessionRequest,
} from "../../../../lib/booking-lookup/server";
import { dispatch, ready } from "../../../../lib/booking-lookup/sms";

export const runtime = "nodejs";
const sessionCookie = "__Host-teum-lookup";
const browserCookie = "__Host-teum-lookup-browser";
const cookie = { httpOnly: true, secure: true, sameSite: "strict", path: "/" } as const;
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers });
}
const bad = () => json({ status: "invalid", message: "입력 정보를 다시 확인해 주세요." }, 400);
const closed = () => json({ status: "unavailable" }, 404);
const restart = () => json({ status: "restart", message: "인증을 처음부터 다시 시작해 주세요." }, 400);
const unavailable = () =>
  json(
    {
      status: "unavailable",
      message: "현재 인증 서비스를 이용할 수 없어요. 잠시 후 다시 시도해 주세요.",
    },
    503,
  );
const limited = () => json({ status: "limited", message: "잠시 뒤 다시 시도해 주세요." }, 429);
async function padded(start: number, response: NextResponse) {
  const ms = Math.ceil(300 - (performance.now() - start));
  if (ms > 0) await delay(ms);
  return response;
}

/**
 * The server's time as it answers, for the browser to count the code's deadlines on its monotonic clock. It is
 * never earlier than the database issue time, so a fresh code is never shown as valid longer than the database
 * allows even if this server's clock lags. Fixed-length ISO keeps matched, unmatched and blocked answers the same size.
 */
function stamp(issued: number, res: NextResponse) {
  res.headers.set("X-Lookup-Server-Time", new Date(Math.max(Date.now(), issued)).toISOString());
  return res;
}

export async function POST(req: NextRequest, { params }: RouteContext<"/api/booking-lookup/[operation]">) {
  const { operation } = await params;
  if (
    ![
      "prepare",
      "request",
      "resend",
      "verify",
      "abandon",
      "list",
      "logout",
      "confirm",
      "report",
      "cancel",
    ].includes(operation)
  )
    return closed();
  try {
    const c = lookupSettings();
    if (c === "unavailable") return unavailable();
    if (!c) return closed();
    const ip = ingress(req, c);
    if (!ip) return json({ status: "forbidden" }, 403);
    const body = await readJson(req);
    const tabHex = req.headers.get("x-lookup-tab");
    if (!body || !hex32(tabHex)) return bad();
    const fields = (...keys: string[]) =>
      Object.keys(body).length === keys.length && keys.every((k) => Object.hasOwn(body, k));
    const raw = req.cookies.get(browserCookie)?.value;
    const action = operation === "confirm" || operation === "report" || operation === "cancel";
    if (operation === "list" || operation === "logout" || action) {
      const ctx = req.headers.get("x-lookup-context");
      const token = req.cookies.get(sessionCookie)?.value;
      const expiredOnly = operation === "logout" && body.expiredOnly === true;
      if (
        !validSlug(body.slug) ||
        !(action
          ? fields("slug", "bookingId") && uuid(body.bookingId)
          : expiredOnly
            ? fields("slug", "expiredOnly")
            : fields("slug"))
      )
        return bad();
      if (!hex32(ctx) || ctx === tabHex) return json({ status: "forbidden" }, 403);
      if (!hex32(raw) || !hex32(token)) return json({ status: "expired" }, 401);
      const result = await sessionRequest(lookupClient(c), operation, {
        slug: body.slug,
        ip,
        browser: Buffer.from(raw, "hex"),
        token: Buffer.from(token, "hex"),
        context: Buffer.from(ctx, "hex"),
        expiredOnly,
        bookingId: uuid(body.bookingId) ? body.bookingId : undefined,
      });
      if (result.status === "limited") return limited();
      if (result.status === "expired") return json(result, 401);
      if (result.status === "forbidden") return json(result, 403);
      if (result.status === "closed") {
        const res = new NextResponse(null, { status: 204, headers });
        res.cookies.set(sessionCookie, "", { ...cookie, maxAge: 0 });
        return res;
      }
      return json(result);
    }
    if ((raw !== undefined && !hex32(raw)) || (!raw && operation !== "prepare")) return restart();
    const tab = Buffer.from(tabHex, "hex");
    const browser = raw ? Buffer.from(raw, "hex") : randomBytes(32);
    if (operation === "prepare" && !allowPrepare(ip)) return limited();
    if (!(await ready(c))) return closed();
    const db = lookupClient(c);
    const { flow, generation: gen, slug } = body;
    if (operation === "abandon") {
      if (!fields("flow") || !uuid(flow)) return bad();
      await abandon(db, c, { flow, tab, browser });
      return new NextResponse(null, { status: 204, headers });
    }
    if (!validSlug(slug)) return bad();
    if (operation === "prepare") {
      const first = fields("slug");
      if (
        !first &&
        (!raw ||
          !fields("slug", "flow", "generation") ||
          !uuid(flow) ||
          !generation(gen) ||
          gen === 2147483647)
      )
        return bad();
      const shop = await shopId(db, slug);
      if (!shop) return bad();
      const id = uuid(flow) ? flow : randomUUID(),
        next = generation(gen) ? gen + 1 : 1;
      const res = json({
        flow: id,
        generation: next,
        requestKey: prepareKey(c, browser, tab, slug, shop, id, next),
      });
      if (!raw) res.cookies.set(browserCookie, browser.toString("hex"), { ...cookie, maxAge: 86400 });
      return res;
    }
    const who = identity(body.name, body.phone);
    if (!who) return bad();
    const start = performance.now();
    const common = { ...who, slug, browser, tab, ip };
    if (operation === "verify") {
      const ctx = req.headers.get("x-lookup-context");
      if (
        !fields("slug", "name", "phone", "flow", "generation", "code") ||
        !uuid(flow) ||
        !generation(gen) ||
        typeof body.code !== "string" ||
        !/^[0-9]{6}$/.test(body.code) ||
        !hex32(ctx) ||
        ctx === tabHex
      )
        return bad();
      const v = await verify(db, c, {
        ...common,
        flow,
        gen,
        code: body.code,
        context: Buffer.from(ctx, "hex"),
      });
      if (v.status === "restart") return padded(start, restart());
      if (v.status === "unavailable") return padded(start, unavailable());
      if (v.status === "limited") return padded(start, limited());
      if (v.status === "locked")
        return padded(start, json({ status: "locked", message: "30분 후 새로 인증해 주세요." }, 429));
      if (v.status !== "verified")
        return padded(start, json({ status: "invalid", message: "인증번호가 맞지 않거나 만료됐어요." }, 400));
      const res = json({ status: "verified" });
      res.cookies.set(sessionCookie, v.token, { ...cookie, maxAge: 1800 });
      res.cookies.set(browserCookie, browser.toString("hex"), { ...cookie, maxAge: 86400 });
      return res;
    }
    if (!fields("slug", "name", "phone", "requestKey")) return bad();
    const key = openKey(c, browser, tab, slug, body.requestKey, operation === "resend");
    if (!key) return padded(start, restart());
    const result = await approve(db, c, { ...common, ...key });
    if (result.status === "restart") return padded(start, restart());
    if (result.status === "unavailable") return padded(start, unavailable());
    if (result.status === "limited") return padded(start, limited());
    if (result.status === "stopped")
      return padded(
        start,
        json(
          {
            status: "stopped",
            message:
              "지금은 인증문자를 보낼 수 없어요. 기존 예약 확인 링크를 이용하거나 예약한 샵에 문의해 주세요.",
          },
          503,
        ),
      );
    const { issued, send } = result;
    // A replayed request key returns the original issue time, so the body stays the same on every replay.
    // The current server time therefore goes in a header (see stamp), never in the body.
    const res = json(
      {
        status: "accepted",
        flow: key.flow,
        generation: key.gen,
        expiresAt: new Date(issued + 180000).toISOString(),
        resendAt: new Date(issued + 60000).toISOString(),
        message:
          "입력하신 정보와 일치하는 예약이 있으면 인증번호를 보내드려요. 문자가 오지 않으면 이름과 휴대전화 번호를 확인해 주세요. 여러 번 시도하셨다면 30분 후 다시 시도하거나 샵에 문의해 주세요.",
      },
      202,
    );
    after(() => dispatch(send));
    return stamp(issued, await padded(start, res));
  } catch {
    return json({ status: "unavailable", message: "처리 결과를 확인할 수 없어요." }, 503);
  }
}
