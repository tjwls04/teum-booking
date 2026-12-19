import { afterEach, describe, expect, it, vi } from "vitest";
import { getSupabaseConfig } from "../../lib/supabase/config";

const key = "sb_publishable_test_key";

function configure(url: string | undefined, ...rest: [publishableKey?: string | undefined]) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", rest.length ? rest[0] : key);
}

// BASE-01: 설정이 없거나 잘못되면 연결 성공으로 취급하지 않고 오류를 낸다. 가짜 값만 사용한다.
describe("getSupabaseConfig", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("워커 시작 시 셸에서 상속한 앱 설정이 모두 비어 있다", () => {
    const keys = [
      "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY",
      "BOOKING_APP_ORIGIN", "BOOKING_TRUSTED_IP_HEADER", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY",
      "VAPID_SUBJECT", "NOTIFICATION_WORKER_KEY",
      "BOOKING_LOOKUP_TARGET",
      "BOOKING_LOOKUP_PROJECT",
      "BOOKING_LOOKUP_PORT",
      "BOOKING_LOOKUP_API_PORT",
      "BOOKING_LOOKUP_RUNNER",
      "BOOKING_LOOKUP_OTP_SECRET",
      "BOOKING_LOOKUP_IDENTITY_SECRET",
      "BOOKING_LOOKUP_OTP_VERSION",
      "BOOKING_LOOKUP_IDENTITY_VERSION",
    ];
    // 실패해도 값은 출력하지 않는다.
    expect(keys.filter((key) => Boolean(process.env[key]))).toEqual([]);
  });

  it("유효한 로컬 URL과 publishable key를 정규화해 반환한다", () => {
    configure("  http://127.0.0.1:54321  ", `  ${key}  `);
    expect(getSupabaseConfig()).toEqual({ url: "http://127.0.0.1:54321/", publishableKey: key });
  });

  it("호스팅 프로젝트 URL(루트 경로)을 허용한다", () => {
    configure("https://abcdefghij.supabase.co");
    expect(getSupabaseConfig().url).toBe("https://abcdefghij.supabase.co/");
  });

  it.each([
    ["URL 없음", undefined, key],
    ["빈 URL", "  ", key],
    ["키 없음", "http://127.0.0.1:54321", undefined],
    ["빈 키", "http://127.0.0.1:54321", " "],
  ])("%s이면 설정 안내 오류를 낸다", (_name, url, publishableKey) => {
    configure(url, publishableKey);
    expect(() => getSupabaseConfig()).toThrow("설정하세요");
  });

  it.each(["sb_secret_abc", "eyJhbGciOi.service.role", "anon-key"])("publishable이 아닌 키 %s를 거절한다", (value) => {
    configure("http://127.0.0.1:54321", value);
    expect(() => getSupabaseConfig()).toThrow("publishable key");
  });

  it.each([
    "not a url",
    "ftp://127.0.0.1:54321",
    "http://user:pass@127.0.0.1:54321",
    "http://127.0.0.1:54321?x=1",
    "http://127.0.0.1:54321#frag",
    "https://supabase.com/dashboard/project/abc",
    "https://www.supabase.com",
    "https://abcdefghij.supabase.co/rest/v1",
  ])("잘못된 URL %s를 거절한다", (url) => {
    configure(url);
    expect(() => getSupabaseConfig()).toThrow(/Project URL|프로젝트 URL/);
  });
});
