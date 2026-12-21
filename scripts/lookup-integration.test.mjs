import { lookupUI } from "./lookup-ui.mjs";
import { sessions } from "./lookup-browser.mjs";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { once } from "node:events";
import { chromium, webkit } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

let assertions = 0;
function check(ok) {
  assertions++;
  if (!ok) throw Error("검증 실패");
}
const hex = () => randomBytes(32).toString("hex");
const wrong = (code) => String((Number(code) + 1) % 1000000).padStart(6, "0");
async function until(test) {
  for (let i = 0; i < 60; i++) {
    if (test()) return;
    await delay(70);
  }
  throw Error("대기 초과");
}
export async function suite({
  origin,
  phone,
  sql,
  post,
  records,
  mode,
  boot,
  keyVersion,
  stop,
  markers,
  sms,
  values,
  access,
  witness,
}) {
  const slug = "find-1",
    name = "　가 A\u00a0";
  const customer = { slug, name, phone };
  const api = createClient(values.API_URL, values.SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const h = Buffer.from(`0080ff${"ab".repeat(29)}`, "hex");
  const bytes = `\\x${h.toString("hex")}`;
  const flow = randomUUID();
  const args = {
    p_op: "verify",
    p_ip: bytes,
    p_identity_version: 1,
    p_otp_version: 1,
    p_flow: flow,
    p_generation: 1,
    p_proof: bytes,
  };
  const rpc = await api.rpc("lookup_admit_ip", args).retry(false);
  check(!rpc.error && /^[a-f0-9]{64}$/.test(rpc.data?.challenge));
  const id = rpc.data.ticket;
  check(/^[a-f0-9-]{36}$/.test(id));
  check(
    sql(
      `select encode(uuid_send(id),'hex')=replace(id::text,'-','') and proof=decode('${h.toString("hex")}','hex') and octet_length(proof)=32 from lookup_private.tickets where id='${id}'`,
    ) === "t",
  );
  for (const size of [31, 33]) {
    const result = await api
      .rpc("lookup_admit_ip", { ...args, p_ip: `\\x${"00".repeat(size)}` })
      .retry(false);
    check(!result.error && result.data === null);
  }
  const anon = createClient(values.API_URL, values.PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  check((await anon.rpc("lookup_admit_ip", args).retry(false)).error?.code === "42501");
  console.log("PostgREST bytea·UUID·길이·anon 거절 통과");

  const query = (s) => sql(`set search_path=lookup_private,public; ${s}`);
  const count = (table) => Number(query(`select count(*) from ${table}`));
  const state = () => query("select state from send_attempts order by approved_at desc limit 1");
  const budget = () => Number(query("select coalesce(sum(used),0) from send_budgets"));
  let next = 1;
  const headers = () => ({
    "x-lookup-tab": hex(),
    "x-lookup-context": hex(),
    "x-fixture-address": `192.0.2.${next++}`,
  });
  async function reset() {
    await mode("ok");
    query(
      "begin;delete from session_bookings;delete from sessions;delete from send_attempts;delete from requests;delete from flows;delete from rate_limits;delete from send_budgets;delete from tickets;update send_control set sending_enabled=true;commit;",
    );
    records.length = 0;
  }
  async function prepare(h = headers(), prior) {
    const p = await post(
      "prepare",
      prior ? { slug, flow: prior.flow, generation: prior.generation } : { slug },
      h,
    );
    check(p.status === 200);
    if (!prior) {
      const cookie = p.headers["set-cookie"]?.[0];
      check(cookie?.includes("HttpOnly") && cookie.includes("Secure") && /SameSite=strict/i.test(cookie));
      h.cookie = cookie.split(";")[0];
      markers.push(h.cookie.split("=")[1]);
    }
    return { ...p.body, h };
  }
  const ask = (p, match = true) =>
    post(
      p.generation === 1 ? "request" : "resend",
      { ...customer, name: match ? name : "다른 고객", requestKey: p.requestKey },
      p.h,
    );
  const verify = (p, code) =>
    post("verify", { ...customer, flow: p.flow, generation: p.generation, code }, p.h);
  const age = () => query("update flows set issued_at=clock_timestamp()-interval '61 seconds'");
  const sent = async (n = 1) => {
    await until(() => records.length === n);
    const record = records[n - 1];
    check(record.to === phone && /^\d{6}$/.test(record.code));
    markers.push(record.code);
    return record.code;
  };
  await lookupUI({origin,access,customer,reset,check,sent,query});
  await reset();
  // A locked flow, a new flow on its blocked number, a key conflict and a stale server version.
  const originalFlow = await prepare();
  const receipt = await ask(originalFlow);
  const initialCode = await sent();
  const conflict = await ask(originalFlow, false);
  for (let i = 1; i <= 5; i++)
    check((await verify(originalFlow, wrong(initialCode))).status === (i === 5 ? 429 : 400));
  const blocked = await prepare();
  const masked = await ask(blocked);
  const closed = await ask(await prepare(originalFlow.h, originalFlow));
  check(JSON.stringify((await ask(blocked)).body) === JSON.stringify(masked.body));
  const decoyError = await verify(blocked, initialCode);
  age();
  // One real admission + blocked initial + closed resend + blocked resend. Simulate the next 10-min bucket.
  query("delete from rate_limits where kind=3 and seconds=600");
  const maskedNext = await prepare(blocked.h, blocked);
  const nextReceipt = await ask(maskedNext);
  check(nextReceipt.status === 202 && nextReceipt.body.generation === 2 && nextReceipt.size === receipt.size);
  check(query(`select code_hmac is null and failed_count=1 from flows where id='${blocked.flow}'`) === "t");
  check(JSON.stringify((await ask(maskedNext)).body) === JSON.stringify(nextReceipt.body));
  await keyVersion(0);
  const configError = await ask(blocked);
  await keyVersion(2);
  const outage = await ask(blocked);
  await boot();
  console.log(
    "R-01 새 흐름 / R-02 지문·종료 / R-04 버전",
    masked.status,
    conflict.status,
    closed.status,
    outage.status,
  );
  check(
    masked.status === 202 &&
      receipt.status === 202 &&
      masked.size === receipt.size &&
      masked.body.message === receipt.body.message,
  );
  for (const response of [conflict, closed]) {
    check(
      response.status === 400 &&
        response.body.status === "restart" &&
        response.body.message === "인증을 처음부터 다시 시작해 주세요.",
    );
  }
  check(
    outage.status === 503 &&
      outage.body.status === "unavailable" &&
      outage.body.message === "현재 인증 서비스를 이용할 수 없어요. 잠시 후 다시 시도해 주세요.",
  );
  check(configError.status === 503 && JSON.stringify(configError.body) === JSON.stringify(outage.body));
  check(records.length === 1 && budget() === 2 && count("send_attempts") === 1);
  check(count("sessions") === 0 && count("session_bookings") === 0);
  query("update rate_limits set blocked_until=now()-interval '1 second',failures='{}' where kind=6");
  const recoveredFlow = await prepare();
  check((await ask(recoveredFlow)).status === 202);
  const recovered = await sent(2);
  check((await verify(recoveredFlow, recovered)).status === 200);
  await reset();
  const bad = headers();
  check((await post("prepare", { slug }, { ...bad, origin: "https://example.invalid" })).status === 403);
  check((await post("prepare", { slug }, { ...bad, "x-fixture-address": "::1, ::2" })).status === 403);
  check((await post("prepare", { slug: slug.repeat(1024) }, bad)).status === 400);
  check((await post("prepare", { slug, owner_id: randomUUID() }, bad)).status === 400);
  const first = await prepare();
  const p = await prepare();
  check(p.flow !== first.flow && count("tickets") === 0 && count("flows") === 0 && budget() === 0);
  const dbNow = () => Number(query("select floor(extract(epoch from clock_timestamp())*1000)"));
  const askedAt = dbNow(),
    sentAt = Date.now();
  const result = await ask(p);
  const answeredAt = dbNow(),
    gotAt = Date.now();
  // P2-01: the code is issued at database time within the request; expiresAt is exactly 3 minutes later.
  const issuedAt = Date.parse(result.body.expiresAt) - 180000;
  check(result.status === 202 && !("serverNow" in result.body));
  check(askedAt <= issuedAt && issuedAt <= answeredAt && Date.parse(result.body.resendAt) - issuedAt === 60000);
  // NEW-P2-01: the current server time is a fixed-length header, never before the issue, read within the request.
  const stamped = result.headers["x-lookup-server-time"];
  check(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(stamped));
  check(Date.parse(stamped) >= issuedAt && sentAt <= Date.parse(stamped) && Date.parse(stamped) <= gotAt);
  const code = await sent();
  // Compare real verify challenge to an independent implementation, without retrieving the stored MAC.
  const u = (s) => Buffer.from(s.replaceAll("-", ""), "hex");
  const proofHex = await witness(p, u, code);
  markers.push(proofHex);
  await until(() => state() === "accepted");
  const replayedAt = Date.now();
  const retry = await ask(p);
  check(retry.status === 202 && JSON.stringify(result.body) === JSON.stringify(retry.body));
  // NEW-P2-01: the replayed body keeps the original deadlines; only the header tells the current server time.
  const restamped = retry.headers["x-lookup-server-time"];
  check(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(restamped) && Date.parse(restamped) >= replayedAt);
  check(Date.parse(restamped) > Date.parse(stamped));
  check((await ask(p, false)).status === 400 && budget() === 2 && records.length === 1);
  check((await verify(p, wrong(code))).status === 400 && query("select failed_count from flows") === "1");
  const both = await Promise.all([verify(p, code), verify(p, code)]);
  check(
    both
      .map((x) => x.status)
      .sort()
      .join(",") === "200,400" &&
      count("sessions") === 1 &&
      count("session_bookings") === 2,
  );
  const good = both.find((x) => x.status === 200);
  const cookie = good.headers["set-cookie"].find((x) => x.startsWith("__Host-teum-lookup="));
  check(
    cookie.includes("Max-Age=1800") &&
      cookie.includes("HttpOnly") &&
      cookie.includes("Secure") &&
      /SameSite=strict/i.test(cookie),
  );
  const token = cookie.split(";")[0].split("=")[1];
  markers.push(token);
  const session = { ...p.h, cookie: `${p.h.cookie}; ${cookie.split(";")[0]}` };
  const list = () => post("list", { slug }, session);
  const summary = await list();
  check(summary.status === 200 && summary.body.upcoming.length === 2 && !summary.headers["set-cookie"]);
  check(
    summary.headers["cache-control"] === "private, no-store" &&
      summary.headers["referrer-policy"] === "no-referrer",
  );
  check(!JSON.stringify(summary.body).includes(phone) && !JSON.stringify(summary.body).includes("가 A"));
  check((await post("list", { slug }, { ...session, origin: "https://other.invalid" })).status === 403);
  check((await post("list", { slug, owner: "x" }, session)).status === 400);
  const bookingId = summary.body.upcoming[0].bookingId;
  const detail = await post("confirm", { slug, bookingId }, session);
  check(
    detail.body.status === "detail" &&
      detail.body.booking.shopSlug === slug &&
      !JSON.stringify(detail.body).includes(phone),
  );
  for (const op of ["confirm", "report", "cancel"]) {
    const foreign = await post(op, { slug, bookingId: randomUUID() }, session);
    check(foreign.status === 403 && !foreign.body.booking);
    check((await post(op, { slug, bookingId }, { ...session, "x-lookup-context": hex() })).status === 401);
  }
  const staleLogout = await post("logout", { slug }, { ...session, "x-lookup-context": hex() });
  check(staleLogout.status === 401 && !staleLogout.headers["set-cookie"]);
  query("alter function public.lookup_list(bytea,bytea,bytea,text,bytea) rename to lookup_temporarily_down");
  check((await list()).status === 503);
  query("alter function public.lookup_temporarily_down(bytea,bytea,bytea,text,bytea) rename to lookup_list");
  query("notify pgrst,'reload schema'");
  let restored = await list();
  for (let i = 0; i < 10 && restored.status === 503; i++) {
    await delay(200);
    restored = await list();
  }
  check(restored.status === 200 && restored.body.expiresAt === summary.body.expiresAt);
  query(`with extras as (
    insert into bookings select (jsonb_populate_record(null::bookings,to_jsonb(b)||jsonb_build_object(
      'id',gen_random_uuid(),'idempotency_key',gen_random_uuid(),'confirmation_token_hash',sha256(uuid_send(gen_random_uuid())),
      'service_name','Large fixture'))).* from (select * from bookings where customer_name='가 A' limit 1) b cross join generate_series(1,1001)
    returning id,shop_id)
    insert into session_bookings select s.id,s.shop_id,e.id from sessions s join extras e on e.shop_id=s.shop_id`);
  check((await list()).body.upcoming.length === 1003);
  query(
    "delete from session_bookings where booking_id in(select id from bookings where service_name='Large fixture');delete from bookings where service_name='Large fixture'",
  );
  query("update sessions set issued_at=now()-interval '30 minutes',expires_at=now()");
  check((await list()).status === 401);
  const cleared = await post("logout", { slug, expiredOnly: true }, session);
  check(cleared.status === 204 && cleared.headers["set-cookie"][0].includes("Max-Age=0"));
  check(
    JSON.stringify(good.body) === '{"status":"verified"}' &&
      query(
        `select token_hash=decode('${createHash("sha256").update(Buffer.from(token, "hex")).digest("hex")}','hex') and expires_at-issued_at=interval '30 min' from sessions`,
      ) === "t",
  );
  check((await verify(p, code)).status === 400 && count("sessions") === 1 && count("tickets") === 0);
  console.log("prepare 유실·동일키·지문·오답 커밋·동시 검증·세션·쿠키 통과");
  await reset();

  const shared = await prepare(),
    other = await prepare();
  await ask(shared);
  const c1 = await sent();
  await ask(other);
  const c2 = await sent(2);
  for (let n = 0; n < 5; n++) {
    const user = n % 2 ? other : shared;
    const r = await verify(user, wrong(n % 2 ? c2 : c1));
    check(r.status === 400 && r.body.status === "invalid");
  }
  const blockEnd = () => query("select blocked_until from rate_limits where kind=6");
  const end = blockEnd();
  const denied = await verify(other, c2);
  check(denied.status === 400 && denied.body.status === "invalid" && !denied.headers["set-cookie"]);
  check(end && end === blockEnd() && count("sessions") === 0 && count("session_bookings") === 0);
  check(query("select max(failed_count) from flows") === "3");
  await reset();
  const lockedIp = await prepare({ ...headers(), "x-fixture-address": "2001:db8::1" });
  for (let n = 0; n < 6; n++) {
    lockedIp.h["x-fixture-address"] = `2001:db8::${n + 1}`;
    const response = await ask(lockedIp, false);
    check(
      response.status === (n === 5 ? 429 : 202) &&
        response.body.status === (n === 5 ? "limited" : "accepted"),
    );
  }
  lockedIp.h["x-fixture-address"] = "2001:db8:0:1::1";
  check((await ask(lockedIp, false)).status === 202);
  age();
  const decoyNext = await prepare(lockedIp.h, lockedIp);
  check((await ask(decoyNext, false)).status === 202 && records.length === 0 && budget() === 0);
  await reset();
  console.log("Origin·본문·번호 공통 실패·IPv6 /64 제한·미일치 재전송 통과");
  const parallel = await prepare();
  const [a, b] = await Promise.all([ask(parallel), ask(parallel)]);
  check(a.status === 202 && b.status === 202);
  const old = await sent();
  await until(() => state() === "accepted");
  check(budget() === 2 && records.length === 1);
  const early = await prepare(parallel.h, parallel);
  const tooSoon = await ask(early);
  check(tooSoon.status === 429 && tooSoon.body.status === "limited");
  for (let n = 0; n < 4; n++) check((await verify(parallel, wrong(old))).status === 400);
  age();
  const resend = await prepare(parallel.h, parallel);
  check((await ask(resend)).status === 202);
  const fresh = await sent(2);
  check(query("select failed_count=4 and generation=2 from flows") === "t");
  const stale = await verify(parallel, old);
  check(stale.status === 400 && stale.body.status === "restart");
  check((await verify(resend, wrong(fresh))).status === 429);
  check((await verify(resend, fresh)).status === 429 && count("sessions") === 0);
  check(
    query("select cardinality(failures)=5 and blocked_until>now() from rate_limits where kind=6") === "t",
  );
  console.log("동일키 경합·재전송 대기·세대 교체·오답 5회 잠금 통과");
  await reset();
  const fake = await prepare();
  const fakeRes = await ask(fake, false);
  check(
    fakeRes.status === 202 && fakeRes.size === result.size && fakeRes.body.message === result.body.message,
  );
  for (let i = 0; i < 5; i++) {
    const v = await post(
      "verify",
      { ...customer, name: "다른 고객", flow: fake.flow, generation: 1, code: wrong(old) },
      fake.h,
    );
    check(v.status === (i === 4 ? 429 : 400));
    if (!i) {
      for (const other of [decoyError, denied])
        check(
          other.status === v.status &&
            other.size === v.size &&
            JSON.stringify(other.body) === JSON.stringify(v.body),
        );
    }
  }
  check(
    records.length === 0 &&
      budget() === 0 &&
      count("sessions") === 0 &&
      query("select cardinality(failures) from rate_limits where kind=6") === "0",
  );
  const fakeClosed = await ask(await prepare(fake.h, fake), false);
  check(fakeClosed.status === 400 && JSON.stringify(fakeClosed.body) === JSON.stringify(closed.body));
  const fakeConflict = await ask(fake);
  check(fakeConflict.status === 400 && JSON.stringify(fakeConflict.body) === JSON.stringify(conflict.body));
  check(query("select count(distinct kind) from rate_limits where kind in (1,3,4,5)") === "4");
  await reset();
  const owner = await prepare(),
    stranger = await prepare();
  await ask(owner);
  const valid = await sent();
  check((await verify({ ...owner, h: stranger.h }, valid)).status === 400);
  check((await post("abandon", { flow: owner.flow }, stranger.h)).status === 204);
  check(query("select failed_count=0 and closed_at is null from flows") === "t");
  check((await post("abandon", { flow: owner.flow }, owner.h)).status === 204);
  check((await verify(owner, valid)).status === 400 && query("select code_hmac is null from flows") === "t");
  console.log("미일치 0건·코드 없는 잠금·타 브라우저 격리·폐기 통과");
  await reset();
  for (const [kind, expected] of [
    ["401", "rejected"],
    ["429", "rejected"],
    ["500", "uncertain"],
    ["malformed", "uncertain"],
    ["disconnect", "uncertain"],
    ["redirect", "uncertain"],
    ["timeout", "uncertain"],
  ]) {
    await mode(kind);
    const user = await prepare();
    check((await ask(user)).status === 202);
    const otp = await sent();
    await until(() => state() === expected);
    check((await ask(user)).status === 202 && records.length === 1 && budget() === 2);
    check((await verify(user, otp)).status === (expected === "rejected" ? 400 : 200));
    await reset();
  }
  console.log("공급자 오류 7종·재호출 0·거절과 불확실 코드 수명 통과");
  await mode("late");
  const late = await prepare();
  await ask(late);
  await sent();
  await mode("ok");
  age();
  const newer = await prepare(late.h, late);
  await ask(newer);
  const live = await sent(2);
  await until(() => query("select count(*) from send_attempts where state='rejected'") === "1");
  check((await verify(newer, live)).status === 200);
  await reset();

  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ headless: true });
    try {
      const ctx = await browser.newContext({
        ignoreHTTPSErrors: true,
        extraHTTPHeaders: { "x-test-access": access },
      });
      const pages = await Promise.all([ctx.newPage(), ctx.newPage()]);
      for (const page of pages) {
        await page.route(`${origin}/client`, (route) =>
          route.fulfill({ contentType: "text/html", body: "<!doctype html><title>test</title>" }),
        );
        await page.goto(`${origin}/client`);
      }
      const tabIds = [hex(), hex()];
      const call = (i, op, body) =>
        pages[i].evaluate(
          async ({ op, body, tab }) => {
            if (!sessionStorage.getItem("context"))
              sessionStorage.setItem(
                "context",
                Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) =>
                  x.toString(16).padStart(2, "0"),
                ).join(""),
              );
            const r = await fetch(`/api/booking-lookup/${op}`, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-lookup-tab": tab,
                "x-lookup-context": sessionStorage.getItem("context"),
              },
              body: JSON.stringify(body),
            });
            return {
              s: r.status,
              b: await r.json(),
              hidden: !document.cookie.includes("__Host-teum-lookup"),
            };
          },
          { op, body, tab: tabIds[i] },
        );
      const pre = await Promise.all(pages.map((_, i) => call(i, "prepare", { slug })));
      check(pre.every((x) => x.s === 200 && x.hidden) && pre[0].b.flow !== pre[1].b.flow);
      // Simultaneous first Set-Cookie can invalidate one prepared key. Only prepare again before admission.
      for (let i = 0; i < 2; i++) {
        let prepared = pre[i].b;
        const submit = () => call(i, "request", { ...customer, requestKey: prepared.requestKey });
        let r = await submit();
        if (r.s === 400) {
          prepared = (await call(i, "prepare", { slug })).b;
          r = await submit();
        }
        check(r.s === 202);
        const otp = await sent(i + 1);
        const body = { ...customer, flow: prepared.flow, generation: 1, code: otp };
        const response = await call(i, "verify", body);
        check(response.s === 200 && response.hidden && response.b.status === "verified");
        const cookie = (await ctx.cookies()).find((c) => c.name === "__Host-teum-lookup");
        check(cookie?.secure && cookie.httpOnly && cookie.sameSite === "Strict" && cookie.path === "/");
        markers.push(cookie.value);
        await pages[i].reload();
        check((await call(i, "verify", body)).s === 400);
      }
      check(
        query("select count(*) from sessions where revoked_at is null") === "1" && count("sessions") === 2,
      );
      check(
        query("select count(distinct context_hash)=2 and count(distinct browser_hash)=1 from sessions") ===
          "t",
      );
      console.log(engine.name(), "TLS 쿠키·동시 탭·문맥 교체·재제출 거절 통과");
    } finally {
      await browser.close();
    }
    await reset();
  }

  for (const [month, day] of [
    [899, 0],
    [0, 39],
    [899, 39],
  ]) {
    query(
      `insert into send_budgets values ('day',lookup_private.period_start(now(),'day'),${day}),('month',lookup_private.period_start(now(),'month'),${month})`,
    );
    const one = await prepare(),
      two = await prepare();
    const race = await Promise.all([ask(one), ask(two)]);
    check(
      race
        .map((r) => r.status)
        .sort()
        .join(",") === "202,503",
    );
    await sent();
    await until(() => state() === "accepted");
    check(budget() === month + day + 2 && records.length === 1);
    const miss = await ask(await prepare(), false);
    check(miss.status === 503);
    check((await verify(race[0].status === 202 ? one : two, records[0].code)).status === 200);
    await reset();
  }
  console.log("월·일·동시 마지막 1회 경쟁과 한도 소진 후 기발송 검증 통과");
  query("alter table send_attempts add constraint fail_approval check(false) not valid");
  check((await ask(await prepare())).status === 503 && budget() === 0 && records.length === 0);
  query("alter table send_attempts drop constraint fail_approval");
  const rollback = await prepare();
  await ask(rollback);
  const retryCode = await sent();
  await until(() => state() === "accepted");
  query("alter table session_bookings add constraint fail_grant check(false) not valid");
  check((await verify(rollback, retryCode)).status === 503 && count("sessions") === 0);
  query("alter table session_bookings drop constraint fail_grant");
  check((await verify(rollback, retryCode)).status === 200);
  await reset();
  query("alter table send_attempts add constraint fail_finish check(state<>'accepted') not valid");
  const fail = await prepare();
  await ask(fail);
  await sent();
  await delay(250);
  check((await ask(fail)).status === 202 && state() === "claimed" && records.length === 1 && budget() === 2);
  query("alter table send_attempts drop constraint fail_finish");
  await reset();
  const pending = await prepare();
  const lost = ask(pending).catch(() => null);
  await until(() => state() === "approved");
  await stop();
  await lost;
  check(state() === "approved" && records.length === 0 && budget() === 2);
  await boot();
  check((await ask(pending)).status === 202 && records.length === 0);
  check(query("select lookup_claim_send(id,flow_id,generation) is not null from send_attempts") === "t");
  await stop();
  await boot();
  check(query("select lookup_claim_send(id,flow_id,generation) is null from send_attempts") === "t");
  check((await ask(pending)).status === 202 && records.length === 0 && budget() === 2);
  query(
    "update send_attempts set approved_at=clock_timestamp()-interval '6 minutes';select lookup_private.cleanup('attempts')",
  );
  check(state() === "uncertain");
  console.log("승인·세션 롤백, 결과 기록 실패, 승인 후 앱 중단·미결 실행권 재사용 방지 통과");
  await reset();
  await mode("timeout");
  const interrupted = await prepare();
  await ask(interrupted);
  await sent();
  await stop();
  check(state() === "claimed");
  await boot();
  check(
    (await ask(interrupted)).status === 202 &&
      state() === "claimed" &&
      records.length === 1 &&
      budget() === 2,
  );
  await reset();
  const stolen = await prepare();
  check((await ask(stolen)).status === 202);
  const original = await sent();
  await until(() => state() === "accepted");
  const lostResult = await verify(stolen, original);
  check(lostResult.status === 200 && count("sessions") === 1);
  // Deliberately discard Set-Cookie and repeat with only the pre-authentication cookie.
  check((await verify(stolen, original)).status === 400 && count("sessions") === 1 && records.length === 1);
  await reset();
  const racing = await prepare();
  await ask(racing);
  const before = await sent();
  await until(() => state() === "accepted");
  age();
  const nextGen = await prepare(racing.h, racing);
  const [auth, issued] = await Promise.all([verify(racing, before), ask(nextGen)]);
  check((auth.status === 200 && issued.status === 400) || (auth.status === 400 && issued.status === 202));
  if (issued.status === 202) await until(() => records.length === 2 && state() === "accepted");
  check(count("sessions") === (auth.status === 200 ? 1 : 0));
  await reset();
  const size = result.size;
  const groups = [[], [], [], [], [], []];
  for (let i = 0; i <= 20; i++) {
    const slow = i % 2 === 1;
    await mode(slow ? "delay" : "ok");
    const pair = i % 4 < 2 ? [true, false] : [false, true];
    for (const match of pair) {
      const test = await prepare();
      const r = await ask(test, match);
      check(
        r.status === 202 &&
          r.size === size &&
          r.body.message === result.body.message &&
          r.body.generation === 1 &&
          Object.keys(r.body).join() === Object.keys(result.body).join() &&
          !r.headers["set-cookie"] &&
          Date.parse(r.body.expiresAt) - Date.parse(r.body.resendAt) === 120000 &&
          r.headers["x-lookup-server-time"]?.length === 24,
      );
      if (i) groups[Number(slow) * 2 + Number(match)].push(r.ms);
      if (match) {
        await sent();
        check(records[0].time >= r.end - 5);
      }
    }
    await until(() => state() === "accepted");
    query(`insert into rate_limits(kind,subject,seconds,starts_at,blocked_until,ends_at)
      select 6,phone_tag,1800,'epoch',now()+interval '30 minutes',now()+interval '30 minutes' from flows limit 1`);
    const maskedSample = await ask(await prepare());
    check(
      maskedSample.status === 202 &&
        maskedSample.size === size &&
        maskedSample.body.message === result.body.message &&
        maskedSample.body.generation === 1 &&
        !maskedSample.headers["set-cookie"] &&
        Object.keys(maskedSample.body).join() === Object.keys(result.body).join() &&
        Date.parse(maskedSample.body.expiresAt) - Date.parse(maskedSample.body.resendAt) === 120000 &&
        maskedSample.headers["x-lookup-server-time"]?.length === 24,
    );
    if (i) groups[4 + Number(slow)].push(maskedSample.ms);
    check(budget() === 2 && records.length === 1 && count("send_attempts") === 1);
    await reset();
  }
  for (const [i, values] of groups.entries()) {
    values.sort((a, b) => a - b);
    console.log(
      ["일반 미일치", "일반 일치", "지연 미일치", "지연 일치", "일반 번호 차단", "지연 번호 차단"][i],
      "n",
      values.length,
      "bytes",
      size,
      "ms min/median/p95/max",
      [values[0], (values[4] + values[5]) / 2, values[Math.ceil(values.length * 0.95) - 1], values.at(-1)]
        .map((n) => n.toFixed(1))
        .join("/"),
    );
  }
  const failures = [[], [], [], []];
  for (let run = 0; run < 3; run++) {
    const real = await prepare(),
      fake = await prepare();
    check((await ask(real)).status === 202 && (await ask(fake, false)).status === 202);
    const badCode = wrong(await sent());
    for (let n = 1; n <= 5; n++) {
      const realCall = () => verify(real, badCode);
      const fakeCall = () =>
        post(
          "verify",
          { ...customer, name: "다른 고객", flow: fake.flow, generation: 1, code: badCode },
          fake.h,
        );
      const [a, b] = n % 2 ? [await realCall(), await fakeCall()] : [await fakeCall(), await realCall()];
      check(
        a.status === (n === 5 ? 429 : 400) &&
          a.status === b.status &&
          a.size === b.size &&
          JSON.stringify(a.body) === JSON.stringify(b.body),
      );
      failures[n === 5 ? 2 : 0].push(a.ms);
      failures[n === 5 ? 3 : 1].push(b.ms);
    }
    check(count("sessions") === 0 && budget() === 2 && records.length === 1);
    await reset();
  }
  for (const [i, group] of failures.entries()) {
    group.sort((a, b) => a - b);
    const mid = (group[Math.floor((group.length - 1) / 2)] + group[Math.floor(group.length / 2)]) / 2;
    console.log(
      ["오답 일치", "오답 미일치", "잠금 일치", "잠금 미일치"][i],
      "n",
      group.length,
      "ms median/p95",
      mid.toFixed(1),
      group[Math.ceil(group.length * 0.95) - 1].toFixed(1),
    );
  }
  const active = await prepare();
  await ask(active);
  const activeResult = await verify(active, await sent());
  const liveHeaders = {
    ...active.h,
    cookie:
      active.h.cookie +
      "; " +
      activeResult.headers["set-cookie"].find((x) => x.startsWith("__Host-teum-lookup=")).split(";")[0],
  };
  query(
    "delete from rate_limits;delete from send_budgets;delete from send_attempts;delete from flows;delete from requests",
  );
  records.length = 0;
  const refused = await prepare();
  await mode("refuse");
  check((await ask(refused)).status === 202);
  await until(() => state() === "uncertain");
  check(records.length === 0 && budget() === 2);
  check((await post("list", { slug }, liveHeaders)).status === 200);
  check((await post("logout", { slug }, liveHeaders)).status === 204);
  await mode("restore");
  check((await ask(refused)).status === 202 && records.length === 0);
  await reset();
  await sessions({ origin, access, customer, reset, check, sent, query });
  const rotate = await prepare();
  await ask(rotate);
  const obsolete = await sent();
  await until(() => state() === "accepted");
  query("update send_control set otp_version=otp_version+1");
  check((await verify(rotate, obsolete)).status === 503 && count("sessions") === 0 && budget() === 2);
  check(query("select code_hmac is null and closed_at is not null from flows") === "t");
  await reset();
  query("update send_control set identity_version=2");
  await keyVersion(2, 2);
  const paused = await ask(await prepare());
  check(paused.status === 503 && JSON.stringify(paused.body) === JSON.stringify(outage.body));
  check(count("tickets") === 0 && count("send_attempts") === 0 && budget() === 0);
  sms.kill();
  await once(sms, "exit");
  check(
    (await post("prepare", { slug }, headers())).status === 404 && count("tickets") === 0 && budget() === 0,
  );
  console.log("연결 거부·모의 서버 중단 차단·비용 잔존 0", "suite 단언", assertions);
}
