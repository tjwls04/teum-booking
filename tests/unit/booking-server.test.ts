import { createHash, createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientBucket, hashToken } from "../../lib/booking/server";

const secret = "sb_secret_unit_test_value";

function request(headers: Record<string, string>) {
  return new Request("https://app.example/api/booking/create", { method: "POST", headers });
}

// SEC-02/SEC-04: 토큰은 해시만 저장하고, 신뢰된 IP 헤더가 유효할 때만 비밀값 기반 버킷을 만든다.
describe("hashToken", () => {
  it("64자 16진수 토큰의 바이트를 SHA-256으로 해시한다", () => {
    // sha256 of 32 zero bytes (known value)
    expect(hashToken("00".repeat(32))).toBe("66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925");
  });

  it("입력이 같으면 같고, 다르면 다르다", () => {
    const a = "ab".repeat(32);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(hashToken("cd".repeat(32)));
  });

  it("문자열이 아니라 16진수 바이트를 해시한다", () => {
    const token = "ab".repeat(32);
    expect(hashToken(token)).not.toBe(createHash("sha256").update(token).digest("hex"));
  });
});

describe("clientBucket", () => {
  afterEach(() => vi.unstubAllEnvs());

  function configure(header = "x-client-ip", key = secret) {
    vi.stubEnv("BOOKING_TRUSTED_IP_HEADER", header);
    vi.stubEnv("SUPABASE_SECRET_KEY", key);
  }

  it("유효한 IP를 HMAC 버킷으로 바꾸고 원본 IP를 노출하지 않는다", () => {
    configure();
    const bucket = clientBucket(request({ "x-client-ip": "203.0.113.7" }));
    expect(bucket).toBe(createHmac("sha256", secret).update("r5-traffic:").update("203.0.113.7").digest("hex"));
    expect(bucket).not.toContain("203.0.113.7");
  });

  it("IPv6와 대소문자·공백이 섞인 헤더 이름 설정을 처리한다", () => {
    configure("  X-Client-IP ");
    expect(clientBucket(request({ "x-client-ip": " 2001:db8::1 " }))).toMatch(/^[0-9a-f]{64}$/);
  });

  it("다른 IP는 다른 버킷이다", () => {
    configure();
    expect(clientBucket(request({ "x-client-ip": "203.0.113.7" }))).not.toBe(
      clientBucket(request({ "x-client-ip": "203.0.113.8" })),
    );
  });

  it.each([
    ["IP가 아닌 값", "not-an-ip"],
    ["여러 IP", "203.0.113.7, 203.0.113.8"],
    ["빈 값", ""],
    ["포트 포함", "203.0.113.7:443"],
  ])("%s이면 null이다", (_name, value) => {
    configure();
    expect(clientBucket(request({ "x-client-ip": value }))).toBeNull();
  });

  it("헤더가 없으면 null이다", () => {
    configure();
    expect(clientBucket(request({}))).toBeNull();
  });

  it.each([
    ["헤더 이름 미설정", "", secret],
    ["잘못된 헤더 이름", "x client ip", secret],
    ["비밀값 없음", "x-client-ip", ""],
  ])("%s이면 신뢰 IP가 있어도 null이다", (_name, header, key) => {
    configure(header, key);
    expect(clientBucket(request({ "x-client-ip": "203.0.113.7" }))).toBeNull();
  });
});
