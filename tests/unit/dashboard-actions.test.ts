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

const { saveHours, savePolicy, saveService, saveShop } = await import("../../app/dashboard/actions");

const requestError = { error: "페이지를 다시 열고 저장해 주세요." };

beforeEach(() => {
  mocks.rpc.mockReset().mockImplementation(async (name: string) => {
    switch (name) {
      case "r4_save_shop": return { data: ids.shop, error: null };
      case "r4_save_service":
      case "r5_create_service": return { data: ids.service, error: null };
      case "r4_save_hours":
      case "r4_save_policy": return { data: null, error: null };
      default: throw new Error(`예상하지 않은 RPC: ${name}`);
    }
  });
  mocks.requireBusiness.mockReset().mockResolvedValue({ supabase: { rpc: mocks.rpc } });
  mocks.revalidatePath.mockReset();
  mocks.headers = new Headers({ origin: "https://app.example" });
});

// SHOP-02/03 입력층. 겹침·범위·버전 판정은 DB가 정본이며 여기서는 RPC 호출 전 거절과 오류 문구 변환만 확인한다.
describe("요청 출처 검사 (모든 설정 액션 공통)", () => {
  const actions = [
    ["saveShop", () => saveShop({}, form({ name: "샵", slug: "my-shop" }))],
    ["saveService", () => saveService({}, form({}))],
    ["saveHours", () => saveHours({}, form({}))],
    ["savePolicy", () => savePolicy({}, form({}))],
  ] as const;

  it.each(actions)("%s: Origin이 없거나 'null'이거나 cross-site이면 인증·DB 접근 없이 거절한다", async (_name, act) => {
    const rejected: Record<string, string>[] = [{}, { origin: "null" }, { origin: "https://app.example", "sec-fetch-site": "cross-site" }];
    for (const headers of rejected) {
      mocks.headers = new Headers(headers);
      expect(await run(act)).toEqual({ state: requestError });
    }
    expect(mocks.requireBusiness).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("saveShop", () => {
  const create = { name: "  틈 샵  ", slug: " My-Shop " };

  it("새 샵은 이름을 다듬고 주소를 소문자로 바꿔 저장한 뒤 대시보드로 이동한다", async () => {
    expect(await run(() => saveShop({}, form(create)))).toEqual({ redirect: "/dashboard?saved=1" });
    expect(mocks.rpc).toHaveBeenCalledWith("r4_save_shop", {
      p_shop_id: null, p_revision: null, p_name: "틈 샵", p_slug: "my-shop",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it("기존 샵의 리비전 충돌은 이전 예약 링크를 숨길 수 있도록 구별한다", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PT409", message: "r4_stale" } });
    expect(await run(() => saveShop({}, form({ ...create, shop: ids.shop, revision: "4" })))).toEqual({
      state: { shopConflict: true, error: expect.stringMatching(/다른 화면에서.*새로고침.*예약 링크/) },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("기존 샵은 ID와 버전을 함께 전달한다", async () => {
    await run(() => saveShop({}, form({ ...create, shop: ids.shop, revision: "4" })));
    expect(mocks.rpc).toHaveBeenCalledWith("r4_save_shop", expect.objectContaining({ p_shop_id: ids.shop, p_revision: 4 }));
  });

  it.each([
    ["이름 없음", { name: "" }],
    ["이름 81자", { name: "가".repeat(81) }],
    ["주소 2자", { slug: "ab" }],
    ["주소 61자", { slug: "a".repeat(61) }],
    ["주소에 밑줄", { slug: "my_shop" }],
    ["주소가 하이픈으로 시작", { slug: "-shop" }],
    ["주소에 연속 하이픈", { slug: "my--shop" }],
    ["주소에 한글", { slug: "내샵샵" }],
    ["샵 ID가 UUID 아님", { shop: "x", revision: "1" }],
    ["기존 샵인데 버전 없음", { shop: ids.shop }],
    ["기존 샵인데 버전 0", { shop: ids.shop, revision: "0" }],
  ])("%s이면 RPC 없이 입력 오류를 반환한다", async (_name, patch) => {
    expect(await run(() => saveShop({}, form({ ...create, ...patch })))).toEqual({
      state: { error: "샵 이름과 예약 링크 주소를 확인해 주세요." },
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("주소 3자와 60자는 허용한다", async () => {
    expect(await run(() => saveShop({}, form({ ...create, slug: "abc" })))).toHaveProperty("redirect");
    expect(await run(() => saveShop({}, form({ ...create, slug: "a".repeat(60) })))).toHaveProperty("redirect");
  });

  it.each([
    [{ code: "PT409", message: "r4_slug_taken" }, "이미 사용 중인 예약 링크 주소예요. 다른 값을 입력해 주세요."],
    [{ code: "PT409", message: "r4_stale" }, "다른 화면에서 설정이 변경됐어요. 새로고침한 뒤 다시 입력해 주세요."],
    [{ code: "42501", message: "r4_owner" }, "이 설정을 변경할 권한이 없어요."],
    [{ code: "PGRST202", message: "not found" }, "샵 설정 기능이 아직 준비되지 않았어요."],
    [{ code: "XX000", message: 'relation "shops" does not exist' }, "설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요."],
  ])("DB 오류 %j를 안내 문구로 바꾸고 내부 문구는 숨기며 이동하지 않는다", async (error, message) => {
    mocks.rpc.mockResolvedValue({ data: null, error });
    expect(await run(() => saveShop({}, form(create)))).toEqual({ state: { error: message } });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("saveService", () => {
  const base = {
    shop: ids.shop, requestId: ids.request, name: " 커트 ", description: " 설명 ",
    duration: "45", buffer: "15", price: "30000", deposit: "5000", state: "public",
  };

  it("새 시술은 요청 ID로 생성 RPC를 호출한다", async () => {
    expect(await run(() => saveService({}, form(base)))).toEqual({ redirect: "/dashboard/services?saved=1" });
    expect(mocks.rpc).toHaveBeenCalledWith("r5_create_service", {
      p_shop_id: ids.shop, p_name: "커트", p_description: "설명", p_duration: 45, p_buffer: 15,
      p_price: 30000, p_deposit: 5000, p_state: "public", p_request_id: ids.request,
    });
  });

  it("기존 시술은 ID와 버전으로 수정 RPC를 호출한다", async () => {
    await run(() => saveService({}, form({ ...base, service: ids.service, revision: "2", requestId: "" })));
    expect(mocks.rpc).toHaveBeenCalledWith("r4_save_service", expect.objectContaining({
      p_service_id: ids.service, p_revision: 2, p_shop_id: ids.shop,
    }));
  });

  it.each([
    ["시술 15분", { duration: "15" }],
    ["준비 0분", { buffer: "0" }],
    ["예약금 없음", { deposit: "0" }],
    ["예약금이 가격과 같음", { deposit: "30000" }],
    ["시술+준비 1440분", { duration: "1425", buffer: "15" }],
    ["비공개 상태", { state: "private" }],
    ["비활성 상태", { state: "inactive" }],
  ])("경계값 허용: %s", async (_name, patch) => {
    expect(await run(() => saveService({}, form({ ...base, ...patch })))).toHaveProperty("redirect");
  });

  it.each([
    ["시술 14분", { duration: "14" }],
    ["시술 0분", { duration: "0" }],
    ["시술이 15분 단위 아님", { duration: "50" }],
    ["준비가 15분 단위 아님", { buffer: "10" }],
    ["시술+준비 1441분 이상", { duration: "1440", buffer: "15" }],
    ["가격 음수", { price: "-1" }],
    ["가격 소수", { price: "1.5" }],
    ["가격 문자", { price: "abc" }],
    ["가격 11자리", { price: "10000000000" }],
    ["가격 정수 상한 초과", { price: "2147483648" }],
    ["예약금이 가격 초과", { deposit: "30001" }],
    ["이름 없음", { name: "  " }],
    ["이름 81자", { name: "가".repeat(81) }],
    ["설명 1001자", { description: "가".repeat(1001) }],
    ["알 수 없는 상태", { state: "draft" }],
    ["샵 ID 오류", { shop: "x" }],
    ["새 시술인데 요청 ID 오류", { requestId: "x" }],
    ["기존 시술인데 버전 없음", { service: ids.service, revision: "" }],
    ["기존 시술 ID 오류", { service: "x", revision: "1" }],
  ])("%s이면 RPC 없이 입력 오류를 반환한다", async (_name, patch) => {
    expect(await run(() => saveService({}, form({ ...base, ...patch })))).toEqual({
      state: { error: "시술 시간과 가격, 예약금 및 공개 상태를 확인해 주세요." },
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("공개 조건 위반 오류를 안내 문구로 바꾼다", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "r4_deposit_requirements" } });
    expect(await run(() => saveService({}, form(base)))).toEqual({
      state: { error: "예약금이 있는 시술을 공개하려면 입금 계좌와 예약금·취소 안내를 모두 등록해야 해요." },
    });
  });
});

describe("saveHours (readPeriods)", () => {
  const send = (periods: unknown) =>
    run(() => saveHours({}, form({ shop: ids.shop, revision: "3", periods: typeof periods === "string" ? periods : JSON.stringify(periods) })));
  const period = { day: 1, kind: "opening", start: "09:00", end: "18:00" };
  const hoursError = { state: { error: "시작과 종료를 15분 단위로 입력해 주세요. 종료는 시작보다 늦어야 해요." } };

  it("영업·휴식 구간을 DB 형식으로 바꿔 저장한다", async () => {
    expect(await send([{ ...period, day: 7 }, { day: 7, kind: "break", start: "12:00", end: "13:00" }])).toEqual({
      redirect: "/dashboard/hours?saved=1",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("r4_save_hours", {
      p_shop_id: ids.shop,
      p_revision: 3,
      p_periods: [
        { iso_weekday: 7, period_kind: "opening", start_minute: 540, end_minute: 1080 },
        { iso_weekday: 7, period_kind: "break", start_minute: 720, end_minute: 780 },
      ],
    });
  });

  it("빈 영업표(전체 휴무)와 자정 종료(24:00)는 허용한다", async () => {
    expect(await send([])).toHaveProperty("redirect");
    expect(await send([{ ...period, start: "00:00", end: "24:00" }])).toHaveProperty("redirect");
    expect(mocks.rpc).toHaveBeenLastCalledWith("r4_save_hours", expect.objectContaining({
      p_periods: [{ iso_weekday: 1, period_kind: "opening", start_minute: 0, end_minute: 1440 }],
    }));
  });

  it("구간 96개는 허용하고 97개는 거절한다", async () => {
    const clock = (slot: number) => `${String(Math.floor(slot / 4)).padStart(2, "0")}:${["00", "15", "30", "45"][slot % 4]}`;
    const periods = Array.from({ length: 96 }, (_, i) => ({ ...period, start: clock(i), end: clock(i + 1) }));
    expect(await send(periods)).toHaveProperty("redirect");
    expect(mocks.rpc.mock.calls[0][1].p_periods).toHaveLength(96);
    expect(await send([...periods, { ...period, day: 2 }])).toEqual(hoursError);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["JSON이 아님", "{oops"],
    ["배열이 아님", { day: 1 }],
    ["null 항목", [null]],
    ["숫자 항목", [1]],
    ["요일 0", [{ ...period, day: 0 }]],
    ["요일 8", [{ ...period, day: 8 }]],
    ["요일이 소수", [{ ...period, day: 1.5 }]],
    ["요일이 문자열", [{ ...period, day: "1" }]],
    ["알 수 없는 종류", [{ ...period, kind: "lunch" }]],
    ["시작이 15분 단위 아님", [{ ...period, start: "09:10" }]],
    ["종료가 15분 단위 아님", [{ ...period, end: "17:50" }]],
    ["시작 24:00", [{ ...period, start: "24:00", end: "24:00" }]],
    ["종료 24:15", [{ ...period, end: "24:15" }]],
    ["시작과 종료가 같음", [{ ...period, end: "09:00" }]],
    ["종료가 시작보다 이름", [{ ...period, start: "18:00", end: "09:00" }]],
    ["시각 누락", [{ day: 1, kind: "opening", start: "09:00" }]],
  ])("%s이면 RPC 없이 거절한다", async (_name, periods) => {
    expect(await send(periods)).toEqual(hoursError);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("본문이 16000자를 넘으면 거절한다", async () => {
    expect(await send(`[${" ".repeat(16000)}]`)).toEqual(hoursError);
  });

  it("샵 ID가 잘못되었거나 버전이 없으면 거절한다", async () => {
    expect(await run(() => saveHours({}, form({ shop: "x", revision: "3", periods: "[]" })))).toEqual(hoursError);
    expect(await run(() => saveHours({}, form({ shop: ids.shop, periods: "[]" })))).toEqual(hoursError);
  });

  it("DB의 겹침 오류를 안내 문구로 바꾼다", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "r4_hours_overlap" } });
    expect(await send([period, { ...period, start: "12:00" }])).toEqual({ state: { error: "같은 요일의 영업시간 또는 휴식시간이 겹쳐요." } });
  });
});

describe("savePolicy", () => {
  const base = {
    shop: ids.shop, revision: "5", notice: "120", window: "90", cancellationNotice: "1440", report: "60",
    cancellationPolicy: "하루 전까지", depositPolicy: "계좌 이체", bank: "은행", accountNumber: "123-456-7890", accountHolder: "홍길동",
  };
  const policyError = {
    state: { error: "예약 가능 기간은 오늘을 포함해 최대 90일이에요. 예약 정책의 숫자와 안내 문구를 확인해 주세요." },
  };
  const bankError = { state: { error: "은행, 계좌번호, 예금주를 모두 올바르게 입력해 주세요." } };

  it("정상 값을 숫자로 바꿔 저장한다", async () => {
    expect(await run(() => savePolicy({}, form(base)))).toEqual({ redirect: "/dashboard/policy?saved=1" });
    expect(mocks.rpc).toHaveBeenCalledWith("r4_save_policy", {
      p_shop_id: ids.shop, p_revision: 5, p_notice: 120, p_window: 90, p_cancellation_notice: 1440, p_report: 60,
      p_cancellation_policy: "하루 전까지", p_deposit_policy: "계좌 이체",
      p_bank: "은행", p_account_number: "123-456-7890", p_account_holder: "홍길동",
    });
  });

  it("계좌 정보를 모두 비우면 계좌 없이 저장한다", async () => {
    await run(() => savePolicy({}, form({ ...base, bank: "", accountNumber: "", accountHolder: "" })));
    expect(mocks.rpc).toHaveBeenCalledWith("r4_save_policy", expect.objectContaining({ p_bank: "", p_account_number: "", p_account_holder: "" }));
  });

  it.each([30, 60, 120])("예약금 입금 및 알림 기한 %i분을 허용한다", async (report) => {
    expect(await run(() => savePolicy({}, form({ ...base, report: String(report) })))).toHaveProperty("redirect");
  });

  it("예약 가능 기간 1일과 90일은 허용한다", async () => {
    expect(await run(() => savePolicy({}, form({ ...base, window: "1" })))).toHaveProperty("redirect");
    expect(await run(() => savePolicy({}, form({ ...base, window: "90" })))).toHaveProperty("redirect");
  });

  it.each([
    ["예약 가능 기간 0일", { window: "0" }],
    ["예약 가능 기간 91일", { window: "91" }],
    ["예약금 입금 및 알림 기한 45분", { report: "45" }],
    ["예약금 입금 및 알림 기한 0분", { report: "0" }],
    ["최소 여유 음수", { notice: "-1" }],
    ["취소 마감 소수", { cancellationNotice: "1.5" }],
    ["최소 여유 누락", { notice: "" }],
    ["버전 누락", { revision: "" }],
    ["샵 ID 오류", { shop: "x" }],
    ["취소 안내 2001자", { cancellationPolicy: "가".repeat(2001) }],
    ["입금 안내 2001자", { depositPolicy: "가".repeat(2001) }],
  ])("%s이면 RPC 없이 정책 입력 오류를 반환한다", async (_name, patch) => {
    expect(await run(() => savePolicy({}, form({ ...base, ...patch })))).toEqual(policyError);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("안내 문구 2000자는 허용한다", async () => {
    expect(await run(() => savePolicy({}, form({ ...base, cancellationPolicy: "가".repeat(2000) })))).toHaveProperty("redirect");
  });

  it.each([
    ["은행 없음", { bank: "" }],
    ["예금주 없음", { accountHolder: "" }],
    ["계좌번호 없음", { accountNumber: "" }],
    ["계좌번호에 문자", { accountNumber: "12a-456" }],
    ["계좌번호가 하이픈으로 끝남", { accountNumber: "123-" }],
    ["계좌번호 연속 하이픈", { accountNumber: "123--456" }],
    ["숫자 4자리", { accountNumber: "12-34" }],
    ["숫자 25자리", { accountNumber: "1".repeat(25) }],
    ["계좌번호 41자", { accountNumber: `${"1".repeat(20)}-${"1".repeat(20)}` }],
    ["은행 61자", { bank: "은".repeat(61) }],
    ["예금주 61자", { accountHolder: "홍".repeat(61) }],
  ])("계좌 입력이 일부만 있거나 잘못되면(%s) 거절한다", async (_name, patch) => {
    expect(await run(() => savePolicy({}, form({ ...base, ...patch })))).toEqual(bankError);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("숫자 5자리와 24자리 계좌번호는 허용한다", async () => {
    expect(await run(() => savePolicy({}, form({ ...base, accountNumber: "12345" })))).toHaveProperty("redirect");
    expect(await run(() => savePolicy({}, form({ ...base, accountNumber: "1".repeat(24) })))).toHaveProperty("redirect");
  });

  it("버전 충돌과 서버 오류를 구분해 안내한다", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PT409", message: "r4_stale" } });
    expect(await run(() => savePolicy({}, form(base)))).toEqual({
      state: { error: "다른 화면에서 설정이 변경됐어요. 새로고침한 뒤 다시 입력해 주세요." },
    });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "08006", message: "connection lost" } });
    expect(await run(() => savePolicy({}, form(base)))).toEqual({
      state: { error: "설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요." },
    });
  });
});
