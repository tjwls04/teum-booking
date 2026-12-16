import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  bookingClient: vi.fn(),
  deliver: vi.fn(),
  vapidConfig: vi.fn(),
}));

vi.mock("../../lib/booking/server", () => ({ bookingClient: mocks.bookingClient }));
vi.mock("../../lib/notifications/push", () => ({ deliver: mocks.deliver, vapidConfig: mocks.vapidConfig }));

const { POST } = await import("../../app/api/internal/notifications/route");

const key = "k".repeat(40);
const vapid = { subject: "mailto:ops@example.com", publicKey: "pub", privateKey: "priv" };
const jobs = [
  { id: "job-1", lease_token: "lease-1", notification_id: "n1", kind: "created", endpoint: "e", p256dh: "p", auth_secret: "a" },
  { id: "job-2", lease_token: "lease-2", notification_id: "n2", kind: "today", endpoint: "e", p256dh: "p", auth_secret: "a" },
];

const call = (authorization: string | null = `Bearer ${key}`) =>
  POST(new Request("https://app.example/api/internal/notifications", {
    method: "POST",
    headers: authorization === null ? {} : { authorization },
  }));

function database(overrides: Partial<Record<string, unknown>> = {}) {
  mocks.rpc.mockImplementation(async (name: string) => {
    if (Object.hasOwn(overrides, name)) {
      const value = overrides[name];
      if (value instanceof Error) throw value;
      return value;
    }
    if (name === "r8_scan") return { data: null, error: null };
    if (name === "r8_claim") return { data: jobs, error: null };
    if (name === "r8_finish") return { data: true, error: null };
    throw new Error(`예상하지 않은 RPC: ${name}`);
  });
}

beforeEach(() => {
  vi.stubEnv("NOTIFICATION_WORKER_KEY", key);
  mocks.rpc.mockReset();
  mocks.bookingClient.mockReset().mockReturnValue({ rpc: mocks.rpc });
  mocks.vapidConfig.mockReset().mockReturnValue(vapid);
  mocks.deliver.mockReset().mockResolvedValue({ result: "sent", error: null });
  database();
});
afterEach(() => {
  vi.unstubAllEnvs();
  // 워커가 예외를 503이나 미기록 건수로 처리해도 RPC 오타가 가려지지 않게 한다.
  for (const [name] of mocks.rpc.mock.calls) expect(["r8_scan", "r8_claim", "r8_finish"]).toContain(name);
});

// MSG-07: 워커 키가 맞을 때만 작업을 처리한다. 임대·재수집(MSG-05)은 PG 통합 테스트 범위다.
describe("내부 알림 워커 인증", () => {
  it.each([
    ["Authorization 없음", null],
    ["빈 값", ""],
    ["키만 있고 Bearer 없음", key],
    ["다른 키", `Bearer ${"x".repeat(40)}`],
    ["키 앞부분만 일치", `Bearer ${key.slice(0, 39)}`],
    ["뒤에 문자 추가", `Bearer ${key}x`],
    ["스킴 대소문자 다름", `bearer ${key}`],
    ["Basic 스킴", `Basic ${key}`],
  ])("%s이면 401이고 DB를 열지 않는다", async (_name, authorization) => {
    const response = await call(authorization);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(mocks.bookingClient).not.toHaveBeenCalled();
    expect(mocks.deliver).not.toHaveBeenCalled();
  });

  it.each([
    ["서버에 키가 설정되지 않음", undefined],
    ["서버 키가 공백뿐", "   "],
    ["서버 키가 32자 미만", "k".repeat(31)],
  ])("%s이면 어떤 요청도 503이다 (빈 키로 통과 불가)", async (_name, configured) => {
    vi.stubEnv("NOTIFICATION_WORKER_KEY", configured);
    for (const authorization of [`Bearer ${configured ?? ""}`, "Bearer ", null]) {
      const response = await call(authorization);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "unavailable" });
    }
    expect(mocks.bookingClient).not.toHaveBeenCalled();
  });

  it("서버 키는 앞뒤 공백을 제거해 비교한다", async () => {
    vi.stubEnv("NOTIFICATION_WORKER_KEY", `  ${key}  `);
    expect((await call()).status).toBe(200);
  });

  it("응답은 캐시되지 않는다", async () => {
    expect((await call()).headers.get("cache-control")).toBe("no-store");
    expect((await call(null)).headers.get("cache-control")).toBe("no-store");
  });
});

describe("내부 알림 워커 처리", () => {
  it("스캔 후 작업을 가져와 전송하고 결과를 임대 토큰과 함께 기록한다", async () => {
    mocks.deliver
      .mockResolvedValueOnce({ result: "sent", error: null })
      .mockResolvedValueOnce({ result: "retry", error: "http_429", retrySeconds: 30 });
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ claimed: 2, unrecorded: 0 });

    const names = mocks.rpc.mock.calls.map(([name]) => name);
    expect(names.slice(0, 2)).toEqual(["r8_scan", "r8_claim"]);
    expect(mocks.deliver).toHaveBeenCalledWith(jobs[0], vapid);
    expect(mocks.rpc).toHaveBeenCalledWith("r8_finish", {
      p_id: "job-1", p_lease: "lease-1", p_result: "sent", p_error: null, p_retry_seconds: null,
    });
    expect(mocks.rpc).toHaveBeenCalledWith("r8_finish", {
      p_id: "job-2", p_lease: "lease-2", p_result: "retry", p_error: "http_429", p_retry_seconds: 30,
    });
  });

  it("처리할 작업이 없어도 성공이다", async () => {
    database({ r8_claim: { data: [], error: null } });
    const response = await call();
    expect(await response.json()).toEqual({ claimed: 0, unrecorded: 0 });
    expect(mocks.deliver).not.toHaveBeenCalled();
  });

  it("스캔 실패는 503이며 작업을 가져오지 않는다", async () => {
    database({ r8_scan: { data: null, error: { message: "boom" } } });
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "scan_failed" });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("VAPID 설정이 없으면 작업을 가져오지 않고 503이다 (미설정은 전송 성공이 아님)", async () => {
    mocks.vapidConfig.mockReturnValue(null);
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "push_unconfigured" });
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual(["r8_scan"]);
  });

  it.each([
    ["claim 오류", { data: null, error: { message: "x" } }],
    ["claim 결과가 배열 아님", { data: { jobs: [] }, error: null }],
    ["claim 결과 null", { data: null, error: null }],
  ])("%s이면 503 claim_failed다", async (_name, claim) => {
    database({ r8_claim: claim });
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "claim_failed" });
    expect(mocks.deliver).not.toHaveBeenCalled();
  });

  it("결과 기록에 실패한 작업 수를 알리고 503으로 재실행을 유도한다", async () => {
    database({ r8_finish: { data: false, error: null } });
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ claimed: 2, unrecorded: 2 });
  });

  it("한 작업의 전송 예외가 다른 작업의 기록을 막지 않는다", async () => {
    mocks.deliver.mockRejectedValueOnce(new Error("crash")).mockResolvedValueOnce({ result: "sent", error: null });
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ claimed: 2, unrecorded: 1 });
    expect(mocks.rpc).toHaveBeenCalledWith("r8_finish", expect.objectContaining({ p_id: "job-2", p_result: "sent" }));
  });

  it("기록 RPC 오류와 예외도 미기록으로 센다", async () => {
    let finishes = 0;
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "r8_claim") return { data: jobs, error: null };
      if (name === "r8_scan") return { data: null, error: null };
      if (name !== "r8_finish") throw new Error(`예상하지 않은 RPC: ${name}`);
      finishes += 1;
      if (finishes === 1) return { data: null, error: { message: "x" } };
      throw new Error("network");
    });
    const response = await call();
    expect(await response.json()).toEqual({ claimed: 2, unrecorded: 2 });
  });

  it("예기치 못한 예외는 내용을 숨기고 503 worker_failed다", async () => {
    mocks.bookingClient.mockImplementation(() => {
      throw new Error("SUPABASE_SECRET_KEY=sb_secret_leak");
    });
    const response = await call();
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).toBe(JSON.stringify({ error: "worker_failed" }));
    expect(text).not.toContain("sb_secret");
  });
});
