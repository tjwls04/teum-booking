import { beforeEach, describe, expect, it, vi } from "vitest";
import { syntheticSubscription, syntheticVapid } from "../support/push";

const mocks = vi.hoisted(() => ({
  resolve4: vi.fn(),
  request: vi.fn(),
  details: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolve4 = mocks.resolve4;
  },
}));
vi.mock("node:https", () => ({ request: mocks.request }));
vi.mock("web-push", async (importOriginal) => {
  const actual = await importOriginal<typeof import("web-push")>();
  return {
    ...actual,
    generateRequestDetails: (...args: Parameters<typeof actual.generateRequestDetails>) => {
      mocks.details(...args);
      return actual.generateRequestDetails(...args);
    },
  };
});

const { deliver } = await import("../../lib/notifications/push");

const vapid = syntheticVapid();
const subscription = syntheticSubscription();
const notificationId = "123e4567-e89b-12d3-a456-426614174000";
const job = {
  id: "223e4567-e89b-12d3-a456-426614174000",
  lease_token: "lease",
  notification_id: notificationId,
  kind: "created" as const,
  endpoint: "https://fcm.googleapis.com/fcm/send/abcdefgh12345",
  p256dh: subscription.p256dh,
  auth_secret: subscription.auth,
};

type Scenario = { status: number; headers?: Record<string, string> } | { error: Error };

/** node:https.request 대체: 응답 또는 연결 오류를 흉내 낸다. 실제 네트워크는 사용하지 않는다. */
function serverResponds(scenario: Scenario) {
  mocks.request.mockImplementation((_options: unknown, onResponse: (response: unknown) => void) => {
    const handlers: Record<string, (error: Error) => void> = {};
    return {
      once: (event: string, handler: (error: Error) => void) => {
        handlers[event] = handler;
      },
      end: () => {
        queueMicrotask(() => {
          if ("error" in scenario) handlers.error?.(scenario.error);
          else onResponse({ statusCode: scenario.status, headers: scenario.headers ?? {}, destroy: vi.fn() });
        });
      },
    };
  });
}

beforeEach(() => {
  mocks.resolve4.mockReset().mockResolvedValue(["93.184.216.34"]);
  mocks.request.mockReset();
  mocks.details.mockReset();
  serverResponds({ status: 201 });
});

// MSG-06/07: 푸시 전송 보안과 결과 분류. 발송 시한·5회 한도 등 재시도 정책은 DB(r8_finish)가 정본이다.
describe("deliver: 전송 전 검사", () => {
  it.each([
    ["허용 목록 밖 endpoint", { endpoint: "https://evil.example/fcm/send/abcdefgh12345" }],
    ["잘못된 공개키", { p256dh: "bad" }],
    ["잘못된 인증 비밀", { auth_secret: "bad" }],
    ["알림 ID가 UUID 아님", { notification_id: "../../x" }],
    ["알 수 없는 알림 종류", { kind: "toString" as never }],
  ])("%s이면 DNS·네트워크 없이 invalid_subscription으로 실패한다", async (_name, patch) => {
    expect(await deliver({ ...job, ...patch }, vapid)).toEqual({ result: "failed", error: "invalid_subscription" });
    expect(mocks.resolve4).not.toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it.each([
    "0.0.0.0", "10.1.2.3", "100.64.0.1", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.255",
    "192.0.0.1", "192.0.2.1", "192.88.99.1", "192.168.1.1", "198.18.0.1", "198.51.100.1", "203.0.113.1",
    "224.0.0.1", "255.255.255.255",
  ])("DNS가 사설·예약 주소 %s를 돌려주면 전송하지 않는다", async (address) => {
    mocks.resolve4.mockResolvedValue([address]);
    expect(await deliver(job, vapid)).toEqual({ result: "failed", error: "blocked_address" });
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it.each(["8.8.8.8", "142.250.80.46", "172.15.0.1", "172.32.0.1", "100.63.255.255", "100.128.0.1"])(
    "공인 주소 %s는 차단 대역과 인접해도 허용한다",
    async (address) => {
      mocks.resolve4.mockResolvedValue([address]);
      expect((await deliver(job, vapid)).result).toBe("sent");
    },
  );

  it("공인 주소와 사설 주소가 섞여 있으면 (DNS 리바인딩 의심) 전송하지 않는다", async () => {
    mocks.resolve4.mockResolvedValue(["8.8.8.8", "10.0.0.1"]);
    expect(await deliver(job, vapid)).toEqual({ result: "failed", error: "blocked_address" });
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("DNS가 주소를 돌려주지 않으면 전송하지 않는다", async () => {
    mocks.resolve4.mockResolvedValue([]);
    expect(await deliver(job, vapid)).toEqual({ result: "failed", error: "blocked_address" });
  });

  it("DNS 실패는 재시도 대상 network 오류다", async () => {
    mocks.resolve4.mockRejectedValue(new Error("ETIMEOUT"));
    expect(await deliver(job, vapid)).toEqual({ result: "retry", error: "network" });
    expect(mocks.request).not.toHaveBeenCalled();
  });
});

describe("deliver: 요청 구성", () => {
  it("검증한 IP로 연결하되 TLS 서버 이름과 Host는 원래 호스트를 유지하고 인증서를 검증한다", async () => {
    await deliver(job, vapid);
    expect(mocks.request).toHaveBeenCalledTimes(1);
    const [options] = mocks.request.mock.calls[0];
    expect(options).toMatchObject({
      hostname: "93.184.216.34",
      servername: "fcm.googleapis.com",
      port: 443,
      path: "/fcm/send/abcdefgh12345",
      method: "POST",
      agent: false,
      rejectUnauthorized: true,
    });
    expect(options.headers.Host).toBe("fcm.googleapis.com");
  });

  it("페이로드는 알림 UUID와 종류뿐이고 개인정보 필드가 없다", async () => {
    await deliver(job, vapid);
    const [subscriptionArg, payload, options] = mocks.details.mock.calls[0];
    expect(JSON.parse(payload)).toEqual({ id: notificationId, kind: "created" });
    expect(subscriptionArg.endpoint).toBe(job.endpoint);
    expect(options).toMatchObject({ TTL: 900, contentEncoding: "aes128gcm" });
    expect(options.topic).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });
});

describe("deliver: 응답 분류", () => {
  it.each([302, 307])("%i 리다이렉트를 따라가지 않고 한 번만 전송한다", async (status) => {
    serverResponds({ status, headers: { location: "https://evil.example/redirect" } });
    expect(await deliver(job, vapid)).toEqual({ result: "failed", error: `http_${status}` });
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(mocks.resolve4).toHaveBeenCalledExactlyOnceWith("fcm.googleapis.com");
  });

  it.each([200, 201, 202, 299])("%i는 sent다", async (status) => {
    serverResponds({ status });
    expect(await deliver(job, vapid)).toEqual({ result: "sent", error: null });
  });

  it.each([404, 410])("%i는 구독 정리 대상(gone)이다", async (status) => {
    serverResponds({ status });
    expect(await deliver(job, vapid)).toEqual({ result: "gone", error: `http_${status}` });
  });

  it.each([408, 425, 429, 500, 502, 503, 599])("%i는 재시도(retry)다", async (status) => {
    serverResponds({ status });
    expect(await deliver(job, vapid)).toEqual({ result: "retry", error: `http_${status}`, retrySeconds: undefined });
  });

  it.each([400, 401, 403, 413, 422])("%i는 재시도하지 않는 failed다", async (status) => {
    serverResponds({ status });
    expect(await deliver(job, vapid)).toEqual({ result: "failed", error: `http_${status}` });
  });

  it("상태 코드를 알 수 없으면(0) network로 기록하며 재시도한다", async () => {
    serverResponds({ status: 0 });
    expect(await deliver(job, vapid)).toEqual({ result: "retry", error: "network", retrySeconds: undefined });
  });

  it("연결 오류는 retry network다", async () => {
    serverResponds({ error: new Error("ECONNRESET") });
    expect(await deliver(job, vapid)).toEqual({ result: "retry", error: "network" });
  });

  it("Retry-After 초 값을 전달하고 0~3600초로 제한한다", async () => {
    for (const [header, expected] of [["30", 30], ["0", 0], ["7200", 3600], ["99999999", 3600]] as const) {
      serverResponds({ status: 429, headers: { "retry-after": header } });
      expect(await deliver(job, vapid)).toMatchObject({ result: "retry", retrySeconds: expected });
    }
  });

  it("Retry-After가 HTTP 날짜이면 남은 초로 바꾸고, 과거 날짜는 0, 해석할 수 없으면 생략한다", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-16T00:00:00Z"));
      serverResponds({ status: 503, headers: { "retry-after": "Wed, 16 Dec 2026 00:02:00 GMT" } });
      expect(await deliver(job, vapid)).toMatchObject({ retrySeconds: 120 });
      serverResponds({ status: 503, headers: { "retry-after": "Tue, 15 Dec 2026 00:00:00 GMT" } });
      expect(await deliver(job, vapid)).toMatchObject({ retrySeconds: 0 });
      serverResponds({ status: 503, headers: { "retry-after": "soon" } });
      expect(await deliver(job, vapid)).toMatchObject({ retrySeconds: undefined });
    } finally {
      vi.useRealTimers();
    }
  });
});
