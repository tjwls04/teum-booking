import { beforeEach, describe, expect, it, vi } from "vitest";
import { form, ids, run } from "../support/actions";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  serverRpc: vi.fn(),
  requireBusiness: vi.fn(),
  headers: new Headers(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => mocks.headers }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", async () => {
  const { Redirected } = await import("../support/actions");
  return {
    redirect: (path: string) => {
      throw new Redirected(path);
    },
  };
});
vi.mock("../../lib/dashboard/server", () => ({ requireBusiness: mocks.requireBusiness }));
vi.mock("../../lib/booking/server", () => ({ bookingClient: () => ({ rpc: mocks.serverRpc }) }));

const { changeBooking, createBlock, manualBooking, releaseBlock } = await import("../../app/dashboard/schedule/actions");

const inputError = { error: "입력값을 확인해 주세요. 시간은 서울 기준 15분 단위예요." };
const actor = "523e4567-e89b-12d3-a456-426614174001";

beforeEach(() => {
  mocks.rpc.mockReset().mockImplementation(async (name: string) => {
    switch (name) {
      case "r6_manual": return { data: ids.booking, error: null };
      case "r6_block": return { data: ids.request, error: null };
      case "r6_change":
      case "r6_unblock": return { data: null, error: null };
      default: throw new Error(`예상하지 않은 RPC: ${name}`);
    }
  });
  mocks.serverRpc.mockReset().mockResolvedValue({ error: null });
  mocks.requireBusiness.mockReset().mockResolvedValue({ supabase: { rpc: mocks.rpc }, user: { id: actor } });
  mocks.revalidatePath.mockReset();
  mocks.headers = new Headers({ origin: "https://app.example" });
});

// OWN-01/04/05/07 입력층. 점유·상태 전이·경합 판정은 PG 통합 테스트가 정본이다.
describe("요청 출처 검사 (모든 일정 액션 공통)", () => {
  it.each([
    ["manualBooking", () => manualBooking({}, form({}))],
    ["changeBooking", () => changeBooking({}, form({}))],
    ["createBlock", () => createBlock({}, form({}))],
    ["releaseBlock", () => releaseBlock({}, form({}))],
  ])("%s: Origin 누락·'null'·cross-site이면 인증·DB 접근 없이 거절한다", async (_name, act) => {
    const rejected: Record<string, string>[] = [{}, { origin: "null" }, { origin: "https://app.example", "sec-fetch-site": "cross-site" }];
    for (const headers of rejected) {
      mocks.headers = new Headers(headers);
      expect(await run(act)).toEqual({ state: inputError });
    }
    expect(mocks.requireBusiness).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("manualBooking", () => {
  const base = {
    shop: ids.shop, requestId: ids.request, service: `${ids.service}:3`, policy: "2",
    start: "2026-12-20T10:15", name: " 홍길동 ", phone: "010 1234-5678", channel: "kakao",
  };

  it("서울 시각과 정규화한 전화번호로 수동 예약을 만들고 상세로 이동한다", async () => {
    expect(await run(() => manualBooking({}, form(base)))).toEqual({
      redirect: `/dashboard/schedule/${ids.booking}?saved=1`,
    });
    expect(mocks.rpc).toHaveBeenCalledWith("r6_manual", {
      p_shop: ids.shop, p_service: ids.service, p_service_revision: 3, p_policy: 2, p_key: ids.request,
      p_start: "2026-12-20T10:15:00+09:00", p_name: "홍길동", p_phone: "01012345678", p_channel: "kakao",
    });
  });

  it("전화 채널도 허용한다", async () => {
    expect(await run(() => manualBooking({}, form({ ...base, channel: "phone" })))).toHaveProperty("redirect");
  });

  it.each([
    ["15분 단위가 아닌 시각", { start: "2026-12-20T10:10" }],
    ["수동 예약 시작 24:00", { start: "2026-12-20T24:00" }],
    ["시각 형식 오류", { start: "2026-12-20 10:15" }],
    ["존재하지 않는 날짜", { start: "2026-02-30T10:15" }],
    ["이름 없음", { name: "" }],
    ["이름 61자", { name: "가".repeat(61) }],
    ["이름에 제어문자", { name: "홍\u0007길동" }],
    ["전화번호에 문자", { phone: "010-abcd-5678" }],
    ["전화번호 자릿수 부족", { phone: "0101234" }],
    ["휴대전화 아님", { phone: "02-123-4567" }],
    ["허용하지 않는 채널", { channel: "online" }],
    ["채널 누락", { channel: "" }],
    ["시술에 버전 없음", { service: ids.service }],
    ["시술 버전 0", { service: `${ids.service}:0` }],
    ["시술 ID 오류", { service: "x:1" }],
    ["정책 버전 0", { policy: "0" }],
    ["정책 버전 누락", { policy: "" }],
    ["요청 ID 오류", { requestId: "x" }],
    ["샵 ID 오류", { shop: "x" }],
  ])("%s이면 RPC 없이 입력 오류를 반환한다", async (_name, patch) => {
    expect(await run(() => manualBooking({}, form({ ...base, ...patch })))).toEqual({ state: inputError });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("RPC가 예약 ID가 아닌 값을 돌려주면 이동하지 않고 확인 안내를 보여준다", async () => {
    for (const data of [null, "../x", 5]) {
      mocks.rpc.mockResolvedValue({ data, error: null });
      expect(await run(() => manualBooking({}, form(base)))).toEqual({
        state: { error: "예약 결과를 확인할 수 없어요. 같은 화면에서 다시 시도해 주세요." },
      });
    }
  });

  it.each([
    ["r6_time", "이미 점유된 시간이거나 영업시간·휴식·예약 가능 기간 조건을 충족하지 않아요."],
    ["r6_key", "이미 처리된 요청과 내용이 달라요. 화면을 다시 열어 결과를 확인해 주세요."],
    ["r6_stale", "예약 또는 설정이 변경됐어요. 새로고침한 뒤 다시 확인해 주세요."],
    ["r6_deposit", "이 시술은 예약금 안내와 계좌가 필요해요. 예약 정책을 확인해 주세요."],
    ["r4_owner", "이 샵의 일정을 변경할 권한이 없어요."],
    ["raw database text", "저장 결과를 확인하지 못했어요. 같은 화면에서 다시 시도해 주세요."],
  ])("DB 오류 %s를 안내 문구로 바꾼다", async (message, text) => {
    const code = message === "r4_owner" ? "42501" : message === "raw database text" ? "XX000" : "PT409";
    mocks.rpc.mockResolvedValue({ data: null, error: { code, message } });
    expect(await run(() => manualBooking({}, form(base)))).toEqual({ state: { error: text } });
  });

  it("함수 미배포(PGRST202)는 준비 중 안내를 보여준다", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "x" } });
    expect(await run(() => manualBooking({}, form(base)))).toEqual({
      state: { error: "예약 관리 기능이 아직 준비되지 않았어요." },
    });
  });
});

describe("changeBooking", () => {
  const base = { shop: ids.shop, booking: ids.booking, requestId: ids.request, revision: "4" };
  const change = (extra: Record<string, string>) => run(() => changeBooking({}, form({ ...base, ...extra })));

  it("이동은 서울 시각으로 변환해 전달한다", async () => {
    expect(await change({ operation: "move", start: "2026-12-21T14:00" })).toEqual({
      redirect: `/dashboard/schedule/${ids.booking}?saved=1`,
    });
    expect(mocks.rpc).toHaveBeenCalledWith("r6_change", {
      p_shop: ids.shop, p_booking: ids.booking, p_revision: 4, p_operation: "move",
      p_start: "2026-12-21T14:00:00+09:00", p_reason: null, p_key: ids.request,
    });
  });

  it("취소는 사유가 필요하고 시작 시각은 무시한다", async () => {
    await change({ operation: "cancel", reason: " 사업자 사정 ", start: "2026-12-21T14:00" });
    expect(mocks.rpc).toHaveBeenCalledWith("r6_change", expect.objectContaining({
      p_operation: "cancel", p_start: null, p_reason: "사업자 사정",
    }));
  });

  it.each(["complete", "no_show"])("%s는 사유 없이 허용한다", async (operation) => {
    expect(await change({ operation })).toHaveProperty("redirect");
    expect(mocks.rpc).toHaveBeenCalledWith("r6_change", expect.objectContaining({ p_operation: operation, p_reason: null }));
  });

  it.each([
    ["이동에 시각 없음", { operation: "move" }],
    ["이동 시각이 격자 밖", { operation: "move", start: "2026-12-21T14:10" }],
    ["취소 사유 없음", { operation: "cancel" }],
    ["취소 사유 공백뿐", { operation: "cancel", reason: "   " }],
    ["사유 201자", { operation: "complete", reason: "가".repeat(201) }],
    ["사유에 제어문자", { operation: "cancel", reason: "a\u0000b" }],
    ["알 수 없는 작업", { operation: "delete" }],
    ["작업 누락", {}],
    ["버전 0", { operation: "complete", revision: "0" }],
    ["버전 누락", { operation: "complete", revision: "" }],
    ["버전 상한 초과", { operation: "complete", revision: "2147483648" }],
    ["예약 ID 오류", { operation: "complete", booking: "x" }],
  ])("%s이면 RPC 없이 거절한다", async (_name, extra) => {
    expect(await change(extra)).toEqual({ state: inputError });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("사유 200자 경계는 허용한다", async () => {
    expect(await change({ operation: "cancel", reason: "가".repeat(200) })).toHaveProperty("redirect");
  });

  it("DB의 버전 불일치(r6_stale)와 상태 오류(r6_state)를 구분해 안내한다", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PT409", message: "r6_stale" } });
    expect(await change({ operation: "complete" })).toEqual({
      state: { error: "예약 또는 설정이 변경됐어요. 새로고침한 뒤 다시 확인해 주세요." },
    });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PT409", message: "r6_state" } });
    expect(await change({ operation: "complete" })).toEqual({
      state: { error: "현재 예약 상태나 시작 시각에서는 이 작업을 할 수 없어요." },
    });
  });
});

describe("완료·노쇼 정정 (OWN-08)", () => {
  const base = {
    shop: ids.shop, booking: ids.booking, requestId: ids.request, revision: "4",
    operation: "correct", targetStatus: "no_show", reason: " 방문 기록 재확인 ",
  };
  const correct = (extra: Record<string, string> = {}) => run(() => changeBooking({}, form({ ...base, ...extra })));

  it.each(["no_show", "completed"])("%s로 정정할 때 검증된 행위자와 원요청 키를 전달한다", async (targetStatus) => {
    expect(await correct({ targetStatus, actor: ids.block, owner_id: ids.block })).toEqual({
      redirect: `/dashboard/schedule/${ids.booking}?saved=1`,
    });
    expect(mocks.requireBusiness).toHaveBeenCalledWith(true);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.serverRpc).toHaveBeenCalledWith("r6_correct_status", {
      p_actor: actor, p_shop: ids.shop, p_booking: ids.booking, p_revision: 4,
      p_status: targetStatus, p_reason: "방문 기록 재확인", p_key: ids.request,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it.each<Record<string, string>>([
    { reason: "" }, { reason: " \t " }, { reason: "가".repeat(201) }, { reason: "가\n나" },
    { targetStatus: "" }, { targetStatus: "confirmed" }, { targetStatus: "cancelled" },
    { revision: "0" }, { requestId: "invalid" },
  ])("유효하지 않은 정정 입력을 거절한다 (%j)", async (extra) => {
    expect(await correct(extra)).toHaveProperty("state.error");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.serverRpc).not.toHaveBeenCalled();
  });

  it("세션을 잃으면 서버 역할 RPC를 호출하지 않는다", async () => {
    const { Redirected } = await import("../support/actions");
    mocks.requireBusiness.mockRejectedValueOnce(new Redirected("/auth/login"));
    expect(await correct()).toEqual({ redirect: "/auth/login" });
    expect(mocks.serverRpc).not.toHaveBeenCalled();
  });

  it.each([
    ["PT409", "r6_stale", "예약 또는 설정이 변경됐어요. 새로고침한 뒤 다시 확인해 주세요."],
    ["PT409", "r6_key", "이미 처리된 요청과 내용이 달라요. 화면을 다시 열어 결과를 확인해 주세요."],
    ["PT409", "r6_state", "현재 예약 상태나 시작 시각에서는 이 작업을 할 수 없어요."],
    ["42501", "r4_owner", "이 샵의 일정을 변경할 권한이 없어요."],
    ["42501", "r6_missing", "이 일정을 변경할 권한이 없어요."],
  ])("DB의 %s / %s를 화면 오류로 전달한다", async (code, message, error) => {
    mocks.serverRpc.mockResolvedValueOnce({ error: { code, message } });
    expect(await correct()).toEqual({ state: { error } });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("응답이 불확실하면 성공으로 표시하지 않고 원래 요청을 재시도한다", async () => {
    mocks.serverRpc.mockResolvedValueOnce({ error: { code: "", message: "raw connection error" } });
    expect(await correct()).toEqual({
      state: { error: "저장 결과를 확인하지 못했어요. 같은 화면에서 다시 시도해 주세요." },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(await correct()).toHaveProperty("redirect");
    const [first, second] = mocks.serverRpc.mock.calls;
    expect(first).toBeDefined();
    expect(second).toEqual(first);
  });
});

describe("createBlock / releaseBlock", () => {
  const block = { shop: ids.shop, requestId: ids.request, start: "2026-12-20T14:00", end: "2026-12-20T15:00", reason: " 점심 " };

  it("차단은 서울 시각 구간으로 저장하고 해당 날짜 일정으로 이동한다", async () => {
    expect(await run(() => createBlock({}, form(block)))).toEqual({ redirect: "/dashboard/schedule?date=2026-12-20&saved=1" });
    expect(mocks.rpc).toHaveBeenCalledWith("r6_block", {
      p_shop: ids.shop, p_key: ids.request, p_start: "2026-12-20T14:00:00+09:00",
      p_end: "2026-12-20T15:00:00+09:00", p_reason: "점심",
    });
  });

  it("여러 날에 걸친 차단도 시작 날짜로 이동한다", async () => {
    expect(await run(() => createBlock({}, form({ ...block, end: "2026-12-22T09:00" })))).toEqual({
      redirect: "/dashboard/schedule?date=2026-12-20&saved=1",
    });
  });

  it.each([
    ["종료가 시작과 같음", { end: "2026-12-20T14:00" }],
    ["종료가 시작보다 이름", { end: "2026-12-20T13:45" }],
    ["시작이 격자 밖", { start: "2026-12-20T14:05" }],
    ["종료가 격자 밖", { end: "2026-12-20T15:10" }],
    ["종료 누락", { end: "" }],
    ["사유 없음", { reason: "" }],
    ["사유 121자", { reason: "가".repeat(121) }],
    ["사유에 제어문자", { reason: "a\tb" }],
    ["요청 ID 오류", { requestId: "x" }],
  ])("차단: %s이면 RPC 없이 거절한다", async (_name, patch) => {
    expect(await run(() => createBlock({}, form({ ...block, ...patch })))).toEqual({ state: inputError });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("차단 사유 120자 경계는 허용한다", async () => {
    expect(await run(() => createBlock({}, form({ ...block, reason: "가".repeat(120) })))).toHaveProperty("redirect");
  });

  it("해제는 차단 ID로 호출하고 입력한 날짜 일정으로 이동한다", async () => {
    expect(await run(() => releaseBlock({}, form({ shop: ids.shop, block: ids.block, date: "2026-12-20" })))).toEqual({
      redirect: "/dashboard/schedule?date=2026-12-20&saved=1",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("r6_unblock", { p_shop: ids.shop, p_block: ids.block });
  });

  it.each([
    ["날짜 오류", { date: "2026-02-30" }],
    ["날짜 누락", { date: "" }],
    ["차단 ID 오류", { block: "x" }],
    ["샵 ID 오류", { shop: "x" }],
  ])("해제: %s이면 RPC 없이 거절한다", async (_name, patch) => {
    const values = { shop: ids.shop, block: ids.block, date: "2026-12-20", ...patch };
    expect(await run(() => releaseBlock({}, form(values)))).toEqual({ state: inputError });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
