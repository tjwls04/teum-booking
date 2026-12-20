import { randomBytes, randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import {
  allowPrepare,
  configuration,
  ingress,
  lookupSettings,
  network,
  openKey,
  prepareKey,
  readJson,
} from "../../lib/booking-lookup/security";
import { mac } from "../../lib/booking-lookup/crypto";

function config() {
  const settings = {
    BOOKING_APP_ORIGIN: "http://127.0.0.1:4000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:4001",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_placeholder",
    SUPABASE_SECRET_KEY: "sb_secret_placeholder",
    BOOKING_LOOKUP_PROJECT: `teum-find-${"a".repeat(24)}`,
    BOOKING_LOOKUP_TARGET: "isolated",
    BOOKING_LOOKUP_PORT: "4002",
    BOOKING_LOOKUP_API_PORT: "4001",
    BOOKING_LOOKUP_RUNNER: randomBytes(32).toString("base64url"),
    BOOKING_LOOKUP_OTP_SECRET: randomBytes(32).toString("base64url"),
    BOOKING_LOOKUP_IDENTITY_SECRET: randomBytes(32).toString("base64url"),
    BOOKING_LOOKUP_OTP_VERSION: "1",
    BOOKING_LOOKUP_IDENTITY_VERSION: "1",
  };
  for (const [k, v] of Object.entries(settings)) vi.stubEnv(k, v);
  const c = configuration();
  if (!c) throw Error("시험 구성 실패");
  return c;
}
it("FIND-53/69 표식 단독·키 재사용·배포·외부 목적지 거절", () => {
  vi.stubEnv("BOOKING_LOOKUP_TARGET", "isolated");
  expect(configuration()).toBeNull();
  const c = config();
  vi.stubEnv("BOOKING_LOOKUP_OTP_SECRET", c.identity.toString("base64url"));
  expect(configuration()).toBeNull();
  config();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  expect(configuration()).toBeNull();
  config();
  vi.stubEnv("RENDER", "true");
  expect(configuration()).toBeNull();
});
it("FIND-69 격리 실행기의 키와 DB 설정 오류는 서비스 중지로 분류한다", () => {
  config();
  vi.stubEnv("BOOKING_LOOKUP_OTP_VERSION", "0");
  expect(lookupSettings()).toBe("unavailable");
  config();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
  expect(lookupSettings()).toBe("unavailable");
  expect(configuration()).toBeNull();
  vi.stubEnv("RENDER", "true");
  expect(lookupSettings()).toBeNull();
});
it("FIND-59 IPv6 /64와 IPv4 매핑", () => {
  expect(network("2001:db8:0:0:1::1")).toEqual(network("2001:0db8::abcd"));
  expect(network("2001:db8::1")).not.toEqual(network("2001:db8:0:1::1"));
  expect(network("::ffff:192.0.2.1")).toEqual(network("192.0.2.1"));
  expect(network("::ffff:c000:201")).toEqual(network("192.0.2.1"));
  for (const ip of ["::1%lo", "a", "1.1.1.1, 2.2.2.2", "127.0.0.1:80", null]) expect(network(ip)).toBeNull();
});
it("FIND-20 Origin·Host·증명·요청 크기와 준비 제한", async () => {
  const c = config(),
    stamp = String(Date.now()),
    ip = "::1";
  const headers = new Headers({
    host: new URL(c.origin).host,
    origin: c.origin,
    "sec-fetch-site": "same-origin",
    "x-lookup-ip": ip,
    "x-lookup-run":
      `${stamp}.${mac(c.runner, "ingress", 1, c.project, c.origin, c.apiPort, ip, stamp).toString("hex")}`,
    "content-type": "application/json",
  });
  const req = (body: string) => new Request(c.origin, { method: "POST", headers, body });
  const bucket = ingress(req("{}"), c);
  if (!bucket) throw Error();
  for (let i = 0; i < 13; i++) expect(allowPrepare(bucket)).toBe(i < 12);
  for (const k of ["origin", "host", "sec-fetch-site", "x-lookup-ip", "x-lookup-run"]) {
    const r = req("{}");
    r.headers.delete(k);
    expect(ingress(r, c)).toBeNull();
  }
  expect(await readJson(req(`{}${" ".repeat(4095)}`))).toBeNull();
  expect(await readJson(req("[]"))).toBeNull();
});
it("요청키 24시간·브라우저·탭·세대·샵 고정", () => {
  const c = config(),
    b = randomBytes(32),
    t = randomBytes(32),
    s = randomUUID(),
    f = randomUUID();
  const clock = vi.spyOn(Date, "now").mockReturnValue(1800000000000);
  const k = prepareKey(c, b, t, "shop", s, f, 1);
  expect(openKey(c, t, b, "shop", k, false)).toBeNull();
  expect(openKey(c, b, t, "stale", k, false)).toBeNull();
  expect(openKey(c, b, t, "shop", k, true)).toBeNull();
  expect(openKey(c, b, t, "shop", `${k}0`, false)).toBeNull();
  clock.mockReturnValue(1800086399999);
  expect(openKey(c, b, t, "shop", k, false)?.flow).toBe(f);
  clock.mockReturnValue(1800086400000);
  expect(openKey(c, b, t, "shop", k, false)).toBeNull();
});
