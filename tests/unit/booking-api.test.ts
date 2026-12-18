import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Catalog, Confirmation } from "../../lib/booking/types";

const rpc = vi.fn();
const bookingClient = vi.fn(() => ({ rpc }));

vi.mock("../../lib/booking/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/booking/server")>()),
  bookingClient,
}));

const { POST } = await import("../../app/api/booking/[operation]/route");
const { hashToken } = await import("../../lib/booking/server");

const origin = "https://app.example";
const token = "ab".repeat(32);
const service = "123e4567-e89b-12d3-a456-426614174000";
const key = "223e4567-e89b-12d3-a456-426614174000";

const createBody = {
  slug: "my-shop",
  service,
  start: "2026-12-20T10:15:00+09:00",
  revision: 3,
  policy: 2,
  name: "홍길동",
  phone: "010-1234-5678",
  consent: "r5-privacy-v1",
  key,
};
const slotsBody = { slug: "my-shop", service, day: "2026-12-20", revision: 3, policy: 2 };

const catalog = {
  name: "샵", today: "2026-12-16", lastDay: "2027-01-14", policyRevision: 2,
  cancellationPolicy: "하루 전까지", depositPolicy: "", depositAccountRevision: null, reportMinutes: 60, cancellationMinutes: 1440,
  services: [{ id: service, name: "커트", description: "", revision: 3, duration: 30, buffer: 15, price: 30000, deposit: 0 }],
} satisfies Catalog;
const slots = ["2026-12-20T01:15:00+00:00", "2026-12-20T01:30:00+00:00"];
const confirmation = {
  shopName: "샵", serviceName: "커트", startsAt: slots[0], endsAt: "2026-12-20T01:45:00+00:00",
  status: "confirmed", depositStatus: "not_required", followup: "none", price: 30000, deposit: 0,
  serverNow: "2026-12-16T01:00:00Z", cancelBefore: "2026-12-19T01:15:00Z", cancelResult: null,
  dueAt: null, cancellationPolicy: "하루 전까지", depositPolicy: "", phoneLast4: "5678", canReport: false, account: null,
} satisfies Confirmation;
const reported = {
  ...confirmation, status: "pending_deposit", depositStatus: "reported", deposit: 5000,
  dueAt: "2026-12-16T02:00:00+00:00", depositPolicy: "계좌 이체",
} satisfies Confirmation;
const operationRpc = new Map([
  ["catalog", "r5_catalog"], ["slots", "r5_slots"], ["create", "r5_create"],
  ["cancel", "customer_cancel"], ["confirm", "r5_confirmation"], ["report", "r5_confirmation"],
]);

type Init = { headers?: Record<string, string | null>; body?: BodyInit | object | null; token?: string | null };

async function call(operation: string, { headers = {}, body = {}, token: bearer = token }: Init = {}) {
  const merged: Record<string, string | null> = {
    "content-type": "application/json",
    origin,
    ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    ...headers,
  };
  const clean = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== null)) as Record<string, string>;
  const raw = body === null ? undefined : typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body);
  const request = new Request(`${origin}/api/booking/${operation}`, { method: "POST", headers: clean, body: raw as BodyInit | undefined });
  const before = rpc.mock.calls.length;
  const response = await POST(request, { params: Promise.resolve({ operation }) });
  // POST가 RPC 예외를 503으로 바꾸므로 예상 밖의 호출은 라우트 밖에서도 검사한다.
  const names = rpc.mock.calls.slice(before).map(([name]) => name);
  if (names.length || response.ok) {
    const expected = operationRpc.get(operation);
    expect(expected, operation).toBeDefined();
    const admission = rpc.mock.settledResults[before];
    const allowed = admission?.type === "fulfilled" && admission.value?.data === "allowed" && !admission.value.error;
    expect(names).toEqual(allowed ? ["r9_allow_booking", expected] : ["r9_allow_booking"]);
  }
  return response;
}

async function json(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

function database(admission: unknown = "allowed", result?: { data: unknown; error: unknown }) {
  rpc.mockImplementation(async (name: string, args: { p_report?: boolean }) => {
    switch (name) {
      case "r9_allow_booking": return { data: admission, error: null };
      case "r5_catalog": return { data: catalog, error: null };
      case "r5_slots": return { data: slots, error: null };
      case "r5_create": return result ?? { data: { created: true }, error: null };
      case "customer_cancel": return result;
      case "r5_confirmation": return result ?? { data: args.p_report ? reported : confirmation, error: null };
      default: throw new Error(`예상하지 않은 RPC: ${name}`);
    }
  });
}

const dbCalls = () => rpc.mock.calls.filter(([name]) => name !== "r9_allow_booking");

beforeEach(() => {
  vi.stubEnv("SUPABASE_SECRET_KEY", undefined);
  vi.stubEnv("BOOKING_TRUSTED_IP_HEADER", "");
  vi.stubEnv("BOOKING_APP_ORIGIN", "");
  database();
});
afterEach(() => {
  vi.unstubAllEnvs();
  rpc.mockReset();
  bookingClient.mockClear();
});

// SEC-03: 출처 403, 나머지 입력 400, 저장 0. 정상 대조 요청은 허용. DB 판정은 PG 통합 테스트가 맡는다.
describe("공통 요청 검사", () => {
  it("정상 catalog 요청은 허용 확인 후 카탈로그를 반환하고 캐시·Referrer를 막는다", async () => {
    const response = await call("catalog", { body: { slug: "my-shop" }, token: null });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual(catalog);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(rpc).toHaveBeenNthCalledWith(1, "r9_allow_booking", {
      p_operation: "catalog", p_slug: "my-shop", p_client: null, p_token_hash: null,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "r5_catalog", { p_slug: "my-shop" });
  });

  it("알 수 없는 작업은 404이고 DB를 열지 않는다", async () => {
    const response = await call("drop-table", { body: { slug: "my-shop" } });
    expect(response.status).toBe(404);
    expect((await json(response)).code).toBe("r5_missing");
    expect(bookingClient).not.toHaveBeenCalled();
  });

  it.each([
    ["Origin 누락", { origin: null }],
    ["외부 Origin", { origin: "https://evil.example" }],
    ["Origin 'null'", { origin: "null" }],
    ["하위 도메인 Origin", { origin: "https://x.app.example" }],
    ["cross-site 요청", { "sec-fetch-site": "cross-site" }],
  ])("%s이면 403이고 DB를 열지 않는다", async (_name, headers) => {
    const response = await call("create", { headers, body: createBody });
    expect(response.status).toBe(403);
    expect(bookingClient).not.toHaveBeenCalled();
  });

  it.each(["same-origin", "same-site"])("Origin이 일치하면 Sec-Fetch-Site %s를 허용한다", async (site) => {
    expect((await call("catalog", { headers: { "sec-fetch-site": site }, body: { slug: "my-shop" } })).status).toBe(200);
  });

  it("BOOKING_APP_ORIGIN이 설정되면 그 Origin만 허용한다", async () => {
    vi.stubEnv("BOOKING_APP_ORIGIN", "https://book.example");
    expect((await call("catalog", { body: { slug: "my-shop" } })).status).toBe(403);
    expect((await call("catalog", { headers: { origin: "https://book.example" }, body: { slug: "my-shop" } })).status).toBe(200);
  });

  it.each([
    ["Content-Type 없음", { "content-type": null }, { slug: "my-shop" }],
    ["JSON이 아닌 Content-Type", { "content-type": "text/plain" }, { slug: "my-shop" }],
    ["깨진 JSON", {}, "{not json"],
    ["JSON 배열", {}, "[1]"],
    ["JSON null", {}, "null"],
    ["JSON 문자열", {}, '"x"'],
    ["본문 없음", {}, null],
    // 잘못된 바이트를 대체 문자로 읽으면 유효한 JSON과 slug가 남는다.
    ["잘못된 UTF-8", {}, Buffer.concat([Buffer.from('{"slug":"my-shop","pad":"'), Buffer.from([0xff]), Buffer.from('"}')])],
  ] as const)("%s이면 400이다", async (_name, headers, body) => {
    const response = await call("catalog", { headers: { ...headers }, body: body as Init["body"] });
    expect(response.status).toBe(400);
    expect((await json(response)).code).toBe("r5_input");
    expect(bookingClient).not.toHaveBeenCalled();
  });

  it("charset가 붙은 application/json은 허용한다", async () => {
    const response = await call("catalog", {
      headers: { "content-type": "application/json; charset=utf-8" }, body: { slug: "my-shop" },
    });
    expect(response.status).toBe(200);
  });

  it("본문 4096바이트는 허용하고 4097바이트는 400이다", async () => {
    const pad = (size: number) => {
      const base = JSON.stringify({ slug: "my-shop", pad: "가" });
      return JSON.stringify({ slug: "my-shop", pad: `가${"x".repeat(size - Buffer.byteLength(base))}` });
    };
    expect(Buffer.byteLength(pad(4096))).toBe(4096);
    expect(Buffer.byteLength(pad(4097))).toBe(4097);
    expect((await call("catalog", { body: pad(4096) })).status).toBe(200);
    rpc.mockClear();
    expect((await call("catalog", { body: pad(4097) })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("실제 본문이 작아도 Content-Length가 4096을 넘으면 400이다", async () => {
    const response = await call("catalog", { headers: { "content-length": "5000" }, body: { slug: "my-shop" } });
    expect(response.status).toBe(400);
    expect(bookingClient).not.toHaveBeenCalled();
  });

  it.each(["", "My-Shop", "-shop", "shop--x", "a".repeat(61), 5, null])("잘못된 slug %j는 400이다", async (slug) => {
    expect((await call("catalog", { body: { slug } })).status).toBe(400);
    expect(bookingClient).not.toHaveBeenCalled();
  });
});

describe("slots 입력", () => {
  it("정상 요청은 가능 시간 RPC에 값을 그대로 전달한다", async () => {
    const response = await call("slots", { body: slotsBody, token: null });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(slots);
    expect(rpc).toHaveBeenNthCalledWith(1, "r9_allow_booking", {
      p_operation: "slots", p_slug: "my-shop", p_client: null, p_token_hash: null,
    });
    expect(dbCalls()).toEqual([
      ["r5_slots", { p_slug: "my-shop", p_service: service, p_day: "2026-12-20", p_revision: 3, p_policy: 2 }],
    ]);
  });

  it.each([
    ["존재하지 않는 날짜", { day: "2026-02-30" }],
    ["연도 범위 밖", { day: "1999-12-31" }],
    ["날짜 형식 아님", { day: "2026-12-20T00:00" }],
    ["날짜 누락", { day: undefined }],
    ["서비스가 UUID 아님", { service: "../x" }],
    ["revision 0", { revision: 0 }],
    ["revision 소수", { revision: 1.5 }],
    ["revision 문자열", { revision: "3" }],
    ["revision 상한 초과", { revision: 2_147_483_648 }],
    ["policy 음수", { policy: -1 }],
    ["policy 누락", { policy: undefined }],
  ])("%s이면 400이고 DB 호출이 없다", async (_name, patch) => {
    const response = await call("slots", { body: { ...slotsBody, ...patch } });
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("revision 상한(2147483647)은 허용한다", async () => {
    expect((await call("slots", { body: { ...slotsBody, revision: 2_147_483_647 } })).status).toBe(200);
  });
});

// WEB-01: 이름 공백·전화번호 문자 포함·동의 누락 거절, 정상값만 전달. 저장 0건은 PG 테스트가 확인한다.
describe("create 입력", () => {
  it("정상 요청은 토큰 해시와 함께 생성 RPC에 전달한다 (원본 토큰은 전달하지 않는다)", async () => {
    const response = await call("create", { body: createBody });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ created: true });
    expect(dbCalls()).toEqual([
      ["r5_create", {
        p_slug: "my-shop", p_service: service, p_start: "2026-12-20T10:15:00+09:00", p_revision: 3, p_policy: 2,
        p_name: "홍길동", p_phone: "010-1234-5678", p_consent: "r5-privacy-v1", p_key: key,
        p_token_hash: hashToken(token),
      }],
    ]);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(token);
    expect(rpc).toHaveBeenNthCalledWith(1, "r9_allow_booking", {
      p_operation: "create", p_slug: "my-shop", p_client: null, p_token_hash: hashToken(token),
    });
  });

  it("원요청 재시도 결과 created=false도 그대로 반환한다", async () => {
    database("allowed", { data: { created: false }, error: null });
    const response = await call("create", { body: createBody });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({ created: false });
  });

  it.each([
    "2026-12-20T10:15:00Z",
    "2026-12-20T10:15:00.000Z",
    "2026-12-20T10:15:00-05:00",
    "2026-12-20T23:45:00+09:00",
    "2026-12-20T24:00:00+09:00",
    "2026-12-20T24:00:00Z",
  ])("현행 API는 start %s를 변환 없이 DB 판정에 넘긴다", async (start) => {
    expect((await call("create", { body: { ...createBody, start } })).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("r5_create", expect.objectContaining({ p_start: start }));
  });

  it.each([
    ["이름이 비어 있음", { name: "" }],
    ["이름이 공백뿐", { name: "   " }],
    ["이름 61자", { name: "가".repeat(61) }],
    ["이름에 제어문자", { name: "홍\u0000길동" }],
    ["이름에 줄바꿈", { name: "홍\n길동" }],
    ["이름이 문자열 아님", { name: 7 }],
    ["전화번호에 문자", { phone: "010-12ab-5678" }],
    ["전화번호 자릿수 부족", { phone: "010123456" }],
    ["전화번호 자릿수 초과", { phone: "010123456789" }],
    ["휴대전화가 아닌 번호", { phone: "02-1234-5678" }],
    ["국가번호 포함", { phone: "+82 10 1234 5678" }],
    ["전화번호 21자", { phone: `010${"-".repeat(10)}12345678` }],
    ["전화번호 누락", { phone: undefined }],
    ["동의 누락", { consent: undefined }],
    ["동의 빈 문자열", { consent: "" }],
    ["동의 형식 오류", { consent: "R5 Privacy" }],
    ["동의 41자", { consent: "a".repeat(41) }],
    ["키가 UUID 아님", { key: "not-a-uuid" }],
    ["키 누락", { key: undefined }],
    ["시작 시각에 시간대 없음", { start: "2026-12-20T10:15:00" }],
    ["시작 시각의 초가 0이 아님", { start: "2026-12-20T10:15:30+09:00" }],
    ["시작 날짜가 존재하지 않음", { start: "2026-02-30T10:15:00+09:00" }],
    ["시작 시각이 24시 1분", { start: "2026-12-20T24:01:00+09:00" }],
    ["시작 시각이 25시", { start: "2026-12-20T25:00:00+09:00" }],
    ["시작 시각 누락", { start: undefined }],
    ["시작 시각이 문자열 아님", { start: 1766193300000 }],
  ])("%s이면 400이고 RPC를 호출하지 않는다", async (_name, patch) => {
    const response = await call("create", { body: { ...createBody, ...patch } });
    expect(response.status).toBe(400);
    expect((await json(response)).code).toBe("r5_input");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("전화번호의 공백·하이픈은 허용하고 원본 그대로 전달한다", async () => {
    for (const phone of ["01012345678", "010 1234 5678", "011-123-4567", "019-1234-5678", `010${"-".repeat(9)}12345678`]) {
      expect((await call("create", { body: { ...createBody, phone } })).status).toBe(200);
      expect(rpc).toHaveBeenLastCalledWith("r5_create", expect.objectContaining({ p_phone: phone }));
    }
  });

  it("이름 60자 경계는 허용한다", async () => {
    expect((await call("create", { body: { ...createBody, name: "가".repeat(60) } })).status).toBe(200);
    expect((await call("create", { body: { ...createBody, name: ` ${"가".repeat(60)} ` } })).status).toBe(200);
  });

  it.each([
    ["Authorization 없음", { token: null }],
    ["짧은 토큰", { token: "ab".repeat(31) }],
    ["대문자 토큰", { token: "AB".repeat(32) }],
  ])("%s이면 400이다", async (_name, init) => {
    expect((await call("create", { body: createBody, ...init })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("Bearer 이외의 스킴은 400이다", async () => {
    const response = await call("create", { token: null, headers: { authorization: `Basic ${token}` }, body: createBody });
    expect(response.status).toBe(400);
  });
});

// SEC-02: 예약 확인·입금 알림은 토큰 해시로만 조회한다.
describe("confirm / report", () => {
  it.each([
    ["confirm", false],
    ["report", true],
  ])("%s는 slug 없이 토큰 해시로 조회한다 (report=%s)", async (operation, report) => {
    const response = await call(operation, { body: {} });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual(report ? reported : confirmation);
    expect(rpc).toHaveBeenNthCalledWith(1, "r9_allow_booking", {
      p_operation: operation, p_slug: null, p_client: null, p_token_hash: hashToken(token),
    });
    expect(dbCalls()).toEqual([["r5_confirmation", { p_token_hash: hashToken(token), p_report: report }]]);
  });

  it.each(["confirm", "report", "cancel"])("%s는 토큰이 없으면 400이다", async (operation) => {
    expect((await call(operation, { token: null })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("허용량 확인(r9_allow_booking)", () => {
  it.each([
    ["missing", 404, "r5_missing"],
    ["limited", 429, "rate_limit"],
    ["unexpected", 503, "unavailable"],
    [null, 503, "unavailable"],
  ])("결과 %j는 %i %s로 응답하고 본 작업을 실행하지 않는다", async (admission, status, code) => {
    database(admission);
    const response = await call("catalog", { body: { slug: "my-shop" } });
    expect(response.status).toBe(status);
    expect((await json(response)).code).toBe(code);
    expect(dbCalls()).toEqual([]);
  });

  it("허용량 확인 오류는 503이고 본 작업을 실행하지 않는다", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    const response = await call("catalog", { body: { slug: "my-shop" } });
    expect(response.status).toBe(503);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["catalog", { slug: "my-shop" }, "my-shop", null],
    ["slots", slotsBody, "my-shop", null],
    ["create", createBody, "my-shop", token],
    ["confirm", {}, null, token],
    ["report", {}, null, token],
  ] as const)("%s의 신뢰 IP 버킷과 요청 제한 인자를 전달하고 제한 시 중단한다", async (operation, body, slug, bearer) => {
    const secret = "sb_secret_unit_test_value";
    vi.stubEnv("BOOKING_TRUSTED_IP_HEADER", "x-client-ip");
    vi.stubEnv("SUPABASE_SECRET_KEY", secret);
    database("limited");
    const response = await call(operation, { headers: { "x-client-ip": "203.0.113.7" }, body, token: bearer });
    expect(response.status).toBe(429);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("r9_allow_booking", {
      p_operation: operation, p_slug: slug, p_token_hash: bearer ? hashToken(bearer) : null,
      p_client: createHmac("sha256", secret).update("r5-traffic:203.0.113.7").digest("hex"),
    });
  });
});

describe("DB 오류 변환", () => {
  const fail = (code: string, message: string) => database("allowed", { data: null, error: { code, message } });

  it.each([
    ["PT409", "r5_time", 409, "선택한 시간은 예약할 수 없어요. 가능한 시간을 다시 확인해 주세요."],
    ["PT409", "r5_revision", 409, "시술 또는 예약 조건이 변경됐어요. 최신 조건을 다시 확인해 주세요."],
    ["PT409", "r5_key", 409, "이 요청에 이미 다른 예약 정보가 기록됐어요."],
    ["PT409", "r5_conflict", 409, "동시에 다른 요청이 처리됐어요. 예약 결과와 시간을 다시 확인해 주세요."],
    ["PT404", "r5_missing", 404, "예약 정보를 찾을 수 없어요."],
    ["22023", "r5_input", 400, "예약 정보를 다시 확인해 주세요."],
  ])("%s %s는 %i와 안내 문구로 변환한다", async (code, message, status, text) => {
    fail(code, message);
    const response = await call("create", { body: createBody });
    expect(response.status).toBe(status);
    expect(await json(response)).toEqual({ code: message, message: text });
  });

  it.each([
    ["알 수 없는 메시지(내부 오류 문구 노출 금지)", "PT409", 'duplicate key value violates unique constraint "x"'],
    ["prototype 키 메시지", "PT409", "toString"],
    ["알 수 없는 코드", "42501", "r5_time"],
  ])("%s는 503 unavailable로 숨긴다", async (_name, code, message) => {
    fail(code, message);
    const response = await call("create", { body: createBody });
    expect(response.status).toBe(503);
    expect(await json(response)).toEqual({
      code: "unavailable",
      message: "예약 서버 응답을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
    });
  });

  it("결과가 null이면 404 r5_missing이다", async () => {
    database("allowed", { data: null, error: null });
    const response = await call("confirm", { body: {} });
    expect(response.status).toBe(404);
    expect((await json(response)).code).toBe("r5_missing");
  });

  it("DB 호출이 예외를 던지면 503이며 원본 오류를 노출하지 않는다", async () => {
    rpc.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:5432"));
    const response = await call("create", { body: createBody });
    expect(response.status).toBe(503);
    expect(await json(response)).toEqual({
      code: "unavailable",
      message: "예약 서버 응답을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
    });
  });

  it("서버 설정 오류(클라이언트 생성 실패)도 503이다", async () => {
    bookingClient.mockImplementationOnce(() => {
      throw new Error("예약 서버 설정을 확인해 주세요.");
    });
    expect((await call("catalog", { body: { slug: "my-shop" } })).status).toBe(503);
  });
});

describe("WEB-07 고객 직접 취소", () => {
  it("취소 전용 제한을 거쳐 확인 링크 해시만 취소 RPC에 전달하고, 설정되지 않은 IP 헤더는 쓰지 않는다", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_unit_test_value");
    const data = { ...confirmation, status: "cancelled", cancelBefore: null, cancelResult: "cancelled" };
    database("allowed", { data, error: null });
    const response = await call("cancel", {
      headers: { "x-forwarded-for": "203.0.113.7", "cf-connecting-ip": "203.0.113.7", "x-real-ip": "203.0.113.7" },
    });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual(data);
    expect(rpc.mock.calls).toEqual([
      ["r9_allow_booking", { p_operation: "cancel", p_slug: null, p_client: null, p_token_hash: hashToken(token) }],
      ["customer_cancel", { p_token_hash: hashToken(token) }],
    ]);
  });

  it("다른 예약 지정, 잘못된 토큰과 교차 출처는 거부한다", async () => {
    expect((await call("cancel", { body: { bookingId: key } })).status).toBe(400);
    expect((await call("cancel", { token: "bad" })).status).toBe(400);
    expect((await call("cancel", { headers: { origin: "https://other.example" } })).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([["missing", 404], ["limited", 429]] as const)("허용량 판정 %s이면 쓰지 않는다", async (code, status) => {
    database(code);
    expect((await call("cancel")).status).toBe(status);
    expect(dbCalls()).toEqual([]);
  });
});
