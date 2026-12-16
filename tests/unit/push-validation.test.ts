import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { validPushEndpoint, validSubscriptionKeys, vapidConfig } from "../../lib/notifications/push";
import { syntheticSubscription, syntheticVapid } from "../support/push";

// MSG-07: 허용된 푸시 서비스 endpoint와 올바른 구독 키만 받는다.
describe("validPushEndpoint", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abcdefgh12345",
    "https://updates.push.services.mozilla.com/wpush/v1/AbCdEf_12-34",
    "https://updates.push.services.mozilla.com/wpush/v2/AbCdEf_12-34",
    "https://web.push.apple.com/QWERTYUI12345",
    "https://a.b.push.apple.com/QWERTYUI12345",
  ])("허용 서비스 %s를 받는다", (endpoint) => {
    expect(validPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    ["http", "http://fcm.googleapis.com/fcm/send/abcdefgh12345"],
    ["다른 호스트", "https://example.com/fcm/send/abcdefgh12345"],
    ["접미사 위장", "https://fcm.googleapis.com.evil.example/fcm/send/abcdefgh12345"],
    ["접두 위장", "https://evilfcm.googleapis.com/fcm/send/abcdefgh12345"],
    ["Apple 위장 호스트", "https://web.push.apple.com.evil.example/QWERTYUI12345"],
    ["Apple 루트 도메인", "https://push.apple.com/QWERTYUI12345"],
    ["사용자 정보", "https://user@fcm.googleapis.com/fcm/send/abcdefgh12345"],
    ["포트", "https://fcm.googleapis.com:8443/fcm/send/abcdefgh12345"],
    ["쿼리", "https://fcm.googleapis.com/fcm/send/abcdefgh12345?x=1"],
    ["해시", "https://fcm.googleapis.com/fcm/send/abcdefgh12345#x"],
    ["짧은 ID", "https://fcm.googleapis.com/fcm/send/abc"],
    ["경로 순회", "https://fcm.googleapis.com/fcm/send/../../x1234567"],
    ["내부 주소", "https://127.0.0.1/fcm/send/abcdefgh12345"],
    ["대문자 호스트", "https://FCM.googleapis.com/fcm/send/abcdefgh12345"],
    ["공백 포함", "https://fcm.googleapis.com/fcm/send/abcdefgh 12345"],
    ["줄바꿈 포함", "https://fcm.googleapis.com/fcm/send/abcdefgh12345\n"],
    ["1600자 초과", `https://fcm.googleapis.com/fcm/send/${"a".repeat(1600)}`],
    ["빈 문자열", ""],
  ])("%s는 거절한다", (_name, endpoint) => {
    expect(validPushEndpoint(endpoint)).toBe(false);
  });

  it.each([null, undefined, 5, {}, ["https://fcm.googleapis.com/fcm/send/abcdefgh12345"]])("문자열이 아닌 %j는 거절한다", (value) => {
    expect(validPushEndpoint(value)).toBe(false);
  });
});

describe("validSubscriptionKeys", () => {
  it("곡선 위의 비압축 공개키와 16바이트 인증 비밀을 받는다", () => {
    const { p256dh, auth } = syntheticSubscription();
    expect(validSubscriptionKeys(p256dh, auth)).toBe(true);
  });

  it("공개키 길이·접두 바이트·곡선 위 여부를 확인한다", () => {
    const { p256dh, auth } = syntheticSubscription();
    const bytes = Buffer.from(p256dh, "base64url");
    expect(validSubscriptionKeys(bytes.subarray(0, 64).toString("base64url"), auth)).toBe(false);
    expect(validSubscriptionKeys(Buffer.concat([bytes, Buffer.from([0])]).toString("base64url"), auth)).toBe(false);
    expect(validSubscriptionKeys(Buffer.concat([Buffer.from([2]), bytes.subarray(1)]).toString("base64url"), auth)).toBe(false);
    // 길이와 접두는 맞지만 곡선 위의 점이 아님
    expect(validSubscriptionKeys(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url"), auth)).toBe(false);
  });

  it("인증 비밀은 정확히 16바이트 base64url이어야 한다", () => {
    const { p256dh } = syntheticSubscription();
    expect(validSubscriptionKeys(p256dh, randomBytes(15).toString("base64url"))).toBe(false);
    expect(validSubscriptionKeys(p256dh, randomBytes(17).toString("base64url"))).toBe(false);
    expect(validSubscriptionKeys(p256dh, "AAAAAAAAAAAAAAAAAAAAAA==")).toBe(false);
    expect(validSubscriptionKeys(p256dh, "AAAAAAAAAAAAAAAAAAAAAA")).toBe(true);
  });

  it("패딩·표준 base64 문자·비정규 인코딩·비문자열을 거절한다", () => {
    const { p256dh, auth } = syntheticSubscription();
    expect(validSubscriptionKeys(`${p256dh}=`, auth)).toBe(false);
    expect(validSubscriptionKeys(p256dh, `${auth}=`)).toBe(false);
    expect(validSubscriptionKeys(p256dh.replace(/[-_]/g, "+"), "AAAAAAAAAAAAAAAAAAAAA+")).toBe(false);
    // 마지막 문자의 남는 비트가 0이 아닌 비정규 형태 (같은 바이트로 디코드되지만 재인코딩이 다름)
    expect(validSubscriptionKeys(p256dh, "AAAAAAAAAAAAAAAAAAAAAB")).toBe(false);
    expect(validSubscriptionKeys(undefined, auth)).toBe(false);
    expect(validSubscriptionKeys(p256dh, null)).toBe(false);
    expect(validSubscriptionKeys(1, 2)).toBe(false);
  });
});

describe("vapidConfig", () => {
  afterEach(() => vi.unstubAllEnvs());

  function configure(values: Partial<{ publicKey: string; privateKey: string; subject: string }>) {
    const base = { ...syntheticVapid(), ...values };
    vi.stubEnv("VAPID_PUBLIC_KEY", base.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", base.privateKey);
    vi.stubEnv("VAPID_SUBJECT", base.subject);
    return base;
  }

  it("짝이 맞는 키와 연락처가 있으면 설정을 반환한다", () => {
    const vapid = configure({});
    expect(Buffer.from(vapid.privateKey, "base64url")).toHaveLength(32);
    expect(vapidConfig()).toEqual({ publicKey: vapid.publicKey, privateKey: vapid.privateKey, subject: vapid.subject });
  });

  it("https 연락처도 허용한다", () => {
    configure({ subject: "https://example.com/contact" });
    expect(vapidConfig()).not.toBeNull();
  });

  it.each(["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"])("%s가 없으면 null이다 (미설정은 설정됨으로 취급하지 않는다)", (name) => {
    configure({});
    vi.stubEnv(name, "");
    expect(vapidConfig()).toBeNull();
  });

  it("공개키와 개인키가 짝이 아니면 null이다", () => {
    configure({ publicKey: syntheticVapid().publicKey });
    expect(vapidConfig()).toBeNull();
  });

  it("형식이 잘못된 키나 연락처는 null이다", () => {
    configure({ privateKey: "short" });
    expect(vapidConfig()).toBeNull();
    configure({ subject: "not-a-url" });
    expect(vapidConfig()).toBeNull();
    configure({ publicKey: "short" });
    expect(vapidConfig()).toBeNull();
  });
});
