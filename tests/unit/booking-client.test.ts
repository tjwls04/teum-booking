import { afterEach, describe, expect, it, vi } from "vitest";
import { bookingRequest } from "../../lib/booking/client";

const unavailable = {
  ok: false,
  code: "unavailable",
  message: "응답을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
};

function respond(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

// NET-01: 생성 응답의 계약과 불확실한 응답의 분류를 확인한다.
describe("bookingRequest", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([{}, null, { status: "confirmed", cancelResult: "cancelled" }, { status: "cancelled" }])(
    "취소 응답이 누락되거나 모순되면 성공으로 처리하지 않는다 (%j)",
    async (body) => {
      respond(body);
      expect(await bookingRequest("cancel", {})).toEqual(unavailable);
    },
  );

  it.each([true, false])("예약 생성 결과 created=%s를 성공 응답으로 전달한다", async (created) => {
    respond({ created });
    expect(await bookingRequest("create", {})).toEqual({ ok: true, data: { created } });
  });

  it.each([
    ["빈 객체", {}],
    ["null 본문", null],
    ["배열 본문", [{ created: true }]],
    ["boolean 본문", true],
    ["문자열 created", { created: "false" }],
    ["숫자 created", { created: 1 }],
    ["null created", { created: null }],
    ["오류 구조", { code: "r5_time", message: "시간 충돌" }],
  ])("HTTP 200 생성 응답이 규격과 다르면(%s) unavailable이다", async (_name, body) => {
    respond(body);
    expect(await bookingRequest("create", {})).toEqual(unavailable);
  });

  it("POST JSON으로 보내고 캐시를 쓰지 않으며 토큰은 Authorization 헤더로만 보낸다", async () => {
    const fetchMock = respond({ created: true });
    const token = "ab".repeat(32);
    await bookingRequest("create", { slug: "s" }, token);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/booking/create");
    expect(init).toMatchObject({
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ slug: "s" }),
    });
    expect(url).not.toContain(token);
    expect(init.body).not.toContain(token);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("토큰이 없으면 Authorization 헤더를 보내지 않는다", async () => {
    const fetchMock = respond([]);
    await bookingRequest("slots", {});
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ "Content-Type": "application/json" });
  });

  it("서버 오류 응답의 code와 message를 그대로 전달한다", async () => {
    respond({ code: "r5_time", message: "시간 충돌" }, 409);
    expect(await bookingRequest("create", {})).toEqual({ ok: false, code: "r5_time", message: "시간 충돌" });
  });

  it.each([
    ["code 누락", { message: "x" }],
    ["message 누락", { code: "x" }],
    ["숫자 code", { code: 5, message: "x" }],
    ["null 본문", null],
    ["배열 본문", []],
  ])("오류 응답이 규격과 다르면(%s) unavailable이다", async (_name, body) => {
    respond(body, 500);
    expect(await bookingRequest("create", {})).toEqual(unavailable);
  });

  it("오류 응답이 JSON이 아니면(프록시 오류 페이지 등) unavailable이다", async () => {
    respond("<html>502</html>", 502);
    expect(await bookingRequest("create", {})).toEqual(unavailable);
  });

  it("성공 상태인데 본문이 JSON이 아니면 성공으로 취급하지 않는다", async () => {
    respond("not json", 200);
    expect(await bookingRequest("create", {})).toEqual(unavailable);
  });

  it.each([
    ["네트워크 오류", new TypeError("Failed to fetch")],
    ["타임아웃", new DOMException("timeout", "TimeoutError")],
  ])("%s는 예외를 던지지 않고 unavailable이다", async (_name, error) => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(error));
    expect(await bookingRequest("create", {})).toEqual(unavailable);
  });
});
