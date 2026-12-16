import { describe, expect, it, vi } from "vitest";
import { resolveNotification } from "../../lib/notifications/server";
import { notificationLabels, notificationPath, notificationTarget } from "../../lib/notifications/types";

const id = "123e4567-e89b-12d3-a456-426614174000";
const booking = "223e4567-e89b-12d3-a456-426614174000";

// MSG-04, AUTH-05: 알림 링크는 본인 앱 내부 경로로만 이동한다.
describe("notificationPath", () => {
  it("UUID만 앱 내부 경로로 바꾼다", () => {
    expect(notificationPath(id)).toBe(`/dashboard/notifications/open/${id}`);
  });

  it.each(["", "abc", `${id}/../x`, `${id}?next=https://evil.example`, `//evil.example`, `${id} `, null, undefined, 1])(
    "%j는 거절한다",
    (value) => {
      expect(notificationPath(value)).toBeNull();
    },
  );

  it("36자이지만 UUID 형식이 아니면 거절한다", () => {
    expect(notificationPath("x".repeat(36))).toBeNull();
  });
});

describe("notificationTarget", () => {
  it("입금 알림은 입금 상세로 보낸다", () => {
    expect(notificationTarget({ booking_id: booking, kind: "deposit_reported" })).toBe(`/dashboard/deposits/${booking}`);
    expect(notificationTarget({ booking_id: booking, kind: "deposit_reported_late" })).toBe(`/dashboard/deposits/${booking}`);
    expect(notificationTarget({ booking_id: booking, kind: "deposit_delayed" })).toBe(`/dashboard/deposits/${booking}`);
  });

  it("그 외 알림은 일정 상세로 보낸다", () => {
    for (const kind of ["created", "expired", "today", "cancelled"] as const) {
      expect(notificationTarget({ booking_id: booking, kind })).toBe(`/dashboard/schedule/${booking}`);
    }
  });

  it("고객 직접 취소 알림을 구분한다", () => {
    expect(notificationLabels.cancelled).toBe("고객 예약 취소");
  });

  it("모든 알림 종류가 두 경로 중 하나로 매핑된다", () => {
    for (const kind of Object.keys(notificationLabels) as (keyof typeof notificationLabels)[]) {
      expect(notificationTarget({ booking_id: booking, kind })).toMatch(/^\/dashboard\/(deposits|schedule)\//);
    }
  });
});

describe("resolveNotification", () => {
  const shop = "323e4567-e89b-12d3-a456-426614174000";
  const fallback = "/dashboard/notifications";
  const clientReturning = (result: { data: unknown; error: unknown }) => {
    const rpc = vi.fn().mockResolvedValue(result);
    return { client: { rpc } as never, rpc };
  };

  it("RPC가 돌려준 예약으로 이동하고 샵과 알림 ID를 전달한다", async () => {
    const { client, rpc } = clientReturning({ data: { booking_id: booking, kind: "created" }, error: null });
    await expect(resolveNotification(client, shop, id)).resolves.toBe(`/dashboard/schedule/${booking}`);
    expect(rpc).toHaveBeenCalledWith("r8_target", { p_shop: shop, p_id: id });
  });

  it("잘못된 ID는 RPC를 호출하지 않고 목록으로 보낸다", async () => {
    const { client, rpc } = clientReturning({ data: null, error: null });
    await expect(resolveNotification(client, shop, "../etc")).resolves.toBe(fallback);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["RPC 오류", { data: { booking_id: booking, kind: "created" }, error: { message: "x" } }],
    ["결과 없음(타 샵 알림 등)", { data: null, error: null }],
    ["예약 ID가 UUID가 아님", { data: { booking_id: "../admin", kind: "created" }, error: null }],
    ["알 수 없는 종류", { data: { booking_id: booking, kind: "unknown" }, error: null }],
    ["prototype 키 종류", { data: { booking_id: booking, kind: "toString" }, error: null }],
  ])("%s이면 목록으로 보낸다", async (_name, result) => {
    const { client } = clientReturning(result);
    await expect(resolveNotification(client, shop, id)).resolves.toBe(fallback);
  });
});
