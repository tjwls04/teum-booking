import { beforeEach, describe, expect, it, vi } from "vitest";
import { form, ids } from "../support/actions";
import { syntheticSubscription, syntheticVapid } from "../support/push";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), requireShop: vi.fn(), revalidatePath: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../../lib/dashboard/server", () => ({ requireShop: mocks.requireShop }));

const { registerPush, removeCurrentPush, removePushDevice, setPushEnabled, updateRead } = await import(
  "../../app/dashboard/notifications/actions"
);

const requestError = "알림 설정을 저장하지 못했어요. 다시 시도해 주세요.";
const endpoint = "https://fcm.googleapis.com/fcm/send/abcdefgh12345";

beforeEach(() => {
  mocks.rpc.mockReset().mockImplementation(async (name: string) => {
    if (!["r8_read", "r8_set_enabled", "r8_register", "r8_remove"].includes(name)) {
      throw new Error(`예상하지 않은 RPC: ${name}`);
    }
    return { data: null, error: null };
  });
  mocks.requireShop.mockReset().mockResolvedValue({ supabase: { rpc: mocks.rpc }, shop: { id: ids.shop } });
  mocks.revalidatePath.mockReset();
});

// MSG-03/04: 알림 상태는 로그인한 사업자의 샵 범위로만 변경한다. 타 사업자 접근 차단(RLS/RPC)은 PG 테스트 범위다.
describe("updateRead", () => {
  it("한 건 읽음/안 읽음은 샵 범위와 알림 ID로 호출한다", async () => {
    expect(await updateRead(null, form({ id: ids.booking, read: "yes" }))).toBeNull();
    expect(mocks.rpc).toHaveBeenCalledWith("r8_read", { p_shop: ids.shop, p_id: ids.booking, p_read: true });
    await updateRead(null, form({ id: ids.booking, read: "no" }));
    expect(mocks.rpc).toHaveBeenLastCalledWith("r8_read", { p_shop: ids.shop, p_id: ids.booking, p_read: false });
  });

  it("전체 읽음은 ID 없이 호출한다", async () => {
    await updateRead(null, form({ id: "all", read: "yes" }));
    expect(mocks.rpc).toHaveBeenCalledWith("r8_read", { p_shop: ids.shop, p_id: null, p_read: true });
  });

  it.each([
    ["전체 안 읽음", { id: "all", read: "no" }],
    ["ID가 UUID 아님", { id: "x", read: "yes" }],
    ["ID 누락", { read: "yes" }],
    ["읽음 값 오류", { id: ids.booking, read: "maybe" }],
    ["읽음 값 누락", { id: ids.booking }],
  ])("%s이면 인증·RPC 없이 오류 문구를 반환한다", async (_name, values) => {
    expect(await updateRead(null, form(values))).toBe(requestError);
    expect(mocks.requireShop).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("DB 오류는 일반 문구로 숨기고 화면을 갱신하지 않는다", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "internal" } });
    expect(await updateRead(null, form({ id: "all", read: "yes" }))).toBe("읽음 상태를 저장하지 못했어요. 다시 시도해 주세요.");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("setPushEnabled", () => {
  it.each([["yes", true], ["no", false]])("%s를 %s로 저장한다", async (value, enabled) => {
    expect(await setPushEnabled(null, form({ enabled: value }))).toBeNull();
    expect(mocks.rpc).toHaveBeenCalledWith("r8_set_enabled", { p_shop: ids.shop, p_enabled: enabled });
  });

  it.each(["", "true", "1"])("허용하지 않는 값 %j는 거절한다", async (enabled) => {
    expect(await setPushEnabled(null, form({ enabled }))).toBe(requestError);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("DB 오류이면 오류 문구를 반환한다", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await setPushEnabled(null, form({ enabled: "yes" }))).toBe(requestError);
  });
});

describe("registerPush", () => {
  function configureVapid() {
    const vapid = syntheticVapid();
    vi.stubEnv("VAPID_PUBLIC_KEY", vapid.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", vapid.privateKey);
    vi.stubEnv("VAPID_SUBJECT", vapid.subject);
  }

  it("검증을 통과한 구독을 샵 범위로 등록한다", async () => {
    configureVapid();
    const { p256dh, auth } = syntheticSubscription();
    expect(await registerPush(endpoint, p256dh, auth)).toBeNull();
    expect(mocks.rpc).toHaveBeenCalledWith("r8_register", { p_shop: ids.shop, p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth });
  });

  it("VAPID 미설정, 잘못된 endpoint·키이면 인증·DB 접근 없이 안내한다", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", undefined);
    vi.stubEnv("VAPID_PRIVATE_KEY", undefined);
    vi.stubEnv("VAPID_SUBJECT", undefined);
    const { p256dh, auth } = syntheticSubscription();
    const message = "기기 알림 정보를 확인하지 못했어요. 새로고침한 뒤 다시 연결해 주세요.";
    expect(await registerPush(endpoint, p256dh, auth)).toBe("기기 알림은 아직 사용할 수 없어요."); // VAPID 없음
    configureVapid();
    expect(await registerPush("https://evil.example/x", p256dh, auth)).toBe(message);
    expect(await registerPush(endpoint, "bad", auth)).toBe(message);
    expect(await registerPush(endpoint, p256dh, undefined)).toBe(message);
    expect(await registerPush(undefined, undefined, undefined)).toBe(message);
    expect(mocks.requireShop).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("기기 한도와 다른 계정 점유를 구분해 안내한다", async () => {
    configureVapid();
    const { p256dh, auth } = syntheticSubscription();
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PT409", message: "r8_device_limit" } });
    expect(await registerPush(endpoint, p256dh, auth)).toBe("최대 10대까지 연결할 수 있어요. 사용하지 않는 기기를 먼저 해제해 주세요.");
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PT409", message: "r8_device_conflict" } });
    expect(await registerPush(endpoint, p256dh, auth)).toBe("다른 사업자 계정에서 이 기기를 먼저 해제해 주세요.");
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "other" } });
    expect(await registerPush(endpoint, p256dh, auth)).toBe(requestError);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("removeCurrentPush / removePushDevice", () => {
  it("현재 기기는 endpoint로, 목록의 기기는 ID로 해제한다", async () => {
    expect(await removeCurrentPush(endpoint)).toBeNull();
    expect(mocks.rpc).toHaveBeenCalledWith("r8_remove", { p_shop: ids.shop, p_id: null, p_endpoint: endpoint });
    expect(await removePushDevice(null, form({ id: ids.booking }))).toBeNull();
    expect(mocks.rpc).toHaveBeenLastCalledWith("r8_remove", { p_shop: ids.shop, p_id: ids.booking, p_endpoint: null });
  });

  it("잘못된 endpoint나 ID는 DB 접근 없이 거절한다", async () => {
    expect(await removeCurrentPush("https://evil.example/x")).toBe(requestError);
    expect(await removePushDevice(null, form({ id: "x" }))).toBe(requestError);
    expect(await removePushDevice(null, form({}))).toBe(requestError);
    expect(mocks.requireShop).not.toHaveBeenCalled();
  });

  it("DB 오류이면 오류 문구를 반환한다", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await removeCurrentPush(endpoint)).toBe(requestError);
    expect(await removePushDevice(null, form({ id: ids.booking }))).toBe(requestError);
  });
});
