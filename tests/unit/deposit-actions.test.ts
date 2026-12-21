import { beforeEach, describe, expect, it, vi } from "vitest";
import { form, ids, run } from "../support/actions";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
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

const { recordDeposit } = await import("../../app/dashboard/deposits/actions");

const inputError = { error: "직접 확인 여부, 금액과 사유를 입력해 주세요." };

beforeEach(() => {
  mocks.rpc.mockReset().mockImplementation((name: string) => {
    throw new Error(`응답을 지정하지 않은 RPC: ${name}`);
  });
  mocks.requireBusiness.mockReset().mockResolvedValue({ supabase: { rpc: mocks.rpc } });
  mocks.revalidatePath.mockReset();
  mocks.headers = new Headers({ origin: "https://app.example" });
});

// PAY-03/09/10/11 입력층. 금액 누계·상태 전이·멱등성은 PG 통합 테스트가 정본이다.
describe("recordDeposit", () => {
  const base = {
    shop: ids.shop, booking: ids.booking, requestId: ids.request, revision: "6",
    operation: "confirm", amount: "5000", reason: "", checked: "yes",
  };
  const record = (patch: Record<string, string> = {}) => run(() => recordDeposit({}, form({ ...base, ...patch })));

  it.each([
    ["confirm", "5000", "", 5000, null, "deposit_verified"],
    ["confirm", "3000", " 부족 입금 ", 3000, "부족 입금", "deposit_discrepancy"],
    ["receipt", "6500", " 종료 후 입금 ", 6500, "종료 후 입금", "deposit_verified_after_close"],
    ["refund", "3000", " 고객 요청 ", 3000, "고객 요청", "manual_refund_recorded"],
    ["no_refund", "9999", "미수납", 0, "미수납", "no_refund_recorded"],
    ["no_refund", "", "미수납", 0, "미수납", "no_refund_recorded"],
  ] as const)("%s 입력 금액 %j의 RPC 인자와 성공 후 상세 이동을 확인한다", async (
    operation, amount, reason, expectedAmount, expectedReason, result,
  ) => {
    mocks.rpc.mockResolvedValueOnce({ data: result, error: null });
    expect(await record({ operation, amount, reason })).toEqual({ redirect: `/dashboard/deposits/${ids.booking}?saved=1` });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("r7_record", {
      p_shop: ids.shop, p_booking: ids.booking, p_revision: 6, p_operation: operation, p_amount: expectedAmount,
      p_reason: expectedReason, p_checked: true, p_key: ids.request,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it.each([1, 2147483647])("입금액 경계 %i원을 정수로 전달한다", async (amount) => {
    mocks.rpc.mockResolvedValueOnce({ data: "deposit_verified", error: null });
    expect(await record({ amount: String(amount) })).toHaveProperty("redirect");
    expect(mocks.rpc).toHaveBeenCalledWith("r7_record", expect.objectContaining({ p_operation: "confirm", p_amount: amount }));
  });

  it.each([
    ["확인 체크 누락", { checked: "" }],
    ["확인 체크가 'no'", { checked: "no" }],
    ["금액 0", { amount: "0" }],
    ["금액 음수", { amount: "-5000" }],
    ["금액 소수", { amount: "5000.5" }],
    ["금액에 쉼표", { amount: "5,000" }],
    ["금액 문자", { amount: "오천" }],
    ["금액 누락", { amount: "" }],
    ["금액 정수 상한 초과", { amount: "2147483648" }],
    ["금액 11자리", { amount: "10000000000" }],
    ["수납 기록에 사유 없음", { operation: "receipt", reason: "" }],
    ["환불 기록에 사유 없음", { operation: "refund", reason: "" }],
    ["환불 없음에 사유 없음", { operation: "no_refund", reason: "" }],
    ["사유 201자", { operation: "refund", reason: "가".repeat(201) }],
    ["사유에 제어문자", { operation: "refund", reason: "a\u0000b" }],
    ["알 수 없는 작업", { operation: "delete" }],
    ["버전 0", { revision: "0" }],
    ["버전 소수", { revision: "1.5" }],
    ["버전 상한 초과", { revision: "2147483648" }],
    ["버전 누락", { revision: "" }],
    ["샵 ID 오류", { shop: "x" }],
    ["예약 ID 오류", { booking: "../x" }],
    ["요청 ID 오류", { requestId: "x" }],
  ])("%s이면 RPC 없이 입력 오류를 반환한다", async (_name, patch) => {
    expect(await record(patch)).toEqual({ state: inputError });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("사유 200자 경계는 허용한다", async () => {
    mocks.rpc.mockResolvedValue({ data: "manual_refund_recorded", error: null });
    expect(await record({ operation: "refund", reason: "가".repeat(200) })).toHaveProperty("redirect");
  });

  it.each([
    ["r7_stale", {}, "그사이 예약이나 입금 상태가 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요."],
    ["r7_state", {}, "현재 상태에서는 이 처리를 기록할 수 없어요."],
    ["r7_missing", {}, "예약을 찾을 수 없거나 입금 상태를 변경할 수 없어요."],
    ["r7_amount", { operation: "refund", amount: "5001", reason: "고객 요청" }, "기록한 입금액에서 이전 환불액을 뺀 금액을 넘길 수 없어요."],
    ["r7_reason", { amount: "3000" }, "입금액이 예약금과 다르면 사유를 입력해 주세요."],
    ["r7_duplicate", { amount: "3000", reason: "부족 입금" }, "같은 금액과 사유가 이미 기록됐어요."],
    ["r7_key", {}, "이미 다른 내용으로 처리된 작업이에요. 상태를 다시 확인해 주세요."],
  ] as const)("거절 결과 %s는 이동하지 않고 안내 문구를 보여준다", async (data, patch, text) => {
    mocks.rpc.mockResolvedValueOnce({ data, error: null });
    expect(await record(patch)).toEqual({ state: { error: text } });
    expect(mocks.rpc).toHaveBeenCalledWith("r7_record", expect.objectContaining({ p_operation: { ...base, ...patch }.operation }));
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    ["알 수 없는 문자열", "something_else"],
    ["prototype 키", "toString"],
    ["null", null],
    ["숫자", 1],
  ])("알 수 없는 RPC 결과(%s)는 성공으로 취급하지 않는다", async (_name, data) => {
    mocks.rpc.mockResolvedValue({ data, error: null });
    expect(await record()).toEqual({ state: { error: "처리 결과를 확인할 수 없어요." } });
  });

  // P3-02: 다른 샵의 예약(소유권 오류)과 없는 예약(r7_missing)은 같은 문구로 보여 존재 여부를 드러내지 않는다.
  it("소유권 오류는 미발견과 같은 안내, 그 밖의 오류는 일반 안내로 바꾼다", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "r4_owner" } });
    const owner = await record();
    mocks.rpc.mockResolvedValueOnce({ data: "r7_missing", error: null });
    expect(await record()).toEqual(owner);
    expect(owner).toEqual({ state: { error: "예약을 찾을 수 없거나 입금 상태를 변경할 수 없어요." } });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "internal detail" } });
    expect(await record()).toEqual({ state: { error: "저장 결과를 확인하지 못했어요. 같은 화면에서 다시 시도해 주세요." } });
  });

  it("Origin 검사에 실패하면 인증·DB 접근 없이 거절한다", async () => {
    mocks.headers = new Headers({ origin: "https://app.example", "sec-fetch-site": "cross-site" });
    expect(await record()).toEqual({ state: { error: "페이지를 다시 열고 시도해 주세요." } });
    expect(mocks.requireBusiness).not.toHaveBeenCalled();
  });
});
