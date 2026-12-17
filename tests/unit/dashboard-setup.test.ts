import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { readSetupState, type SetupState, setupProgress } from "../../lib/dashboard/setup";

const empty: SetupState = { hours: false, services: 0, publicServices: 0, bookings: null };

// 첫 샵 등록 뒤 안내: 실제 설정 상태에서만 다음 단계를 계산한다.
describe("setupProgress", () => {
  it("샵만 등록한 상태에서는 영업시간이 다음 단계이고 안내를 보여 준다", () => {
    expect(setupProgress(empty)).toMatchObject({ completed: 1, next: "hours", ready: false, visible: true });
  });

  it("시술부터 공개해도 영업시간을 설정할 때까지 링크 확인으로 넘어가지 않는다", () => {
    expect(setupProgress({ ...empty, services: 1, publicServices: 1 }))
      .toMatchObject({ completed: 2, next: "hours", ready: false, visible: true });
  });

  it("영업시간만 있으면 시술이 다음 단계다", () => {
    expect(setupProgress({ ...empty, hours: true })).toMatchObject({ completed: 2, next: "services", ready: false });
  });

  it("시술이 있어도 모두 비공개면 완료로 세지 않는다", () => {
    const progress = setupProgress({ hours: true, services: 2, publicServices: 0, bookings: null });
    expect(progress.done.services).toBe(false);
    expect(progress.next).toBe("services");
  });

  it("영업시간과 공개 시술이 모두 있으면 예약 링크 확인이 다음이다", () => {
    expect(setupProgress({ hours: true, services: 1, publicServices: 1, bookings: 0 }))
      .toMatchObject({ completed: 3, next: "link", ready: true, visible: true });
  });

  it("설정을 마치고 예약이 하나라도 생기면 안내를 숨긴다", () => {
    expect(setupProgress({ hours: true, services: 1, publicServices: 1, bookings: 1 }).visible).toBe(false);
  });

  it("예약 수를 읽지 못했으면(null) 설정을 마친 샵에는 안내를 보이지 않는다", () => {
    expect(setupProgress({ hours: true, services: 1, publicServices: 1, bookings: null }).visible).toBe(false);
  });
});

it("비공개 시술 200개 뒤에 공개·활성 시술 하나가 있어도 고객이 선택할 수 있다", async () => {
  const client = createClient("https://test.invalid", "test", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const { pathname, searchParams } = new URL(String(input));
        if (searchParams.get("shop_id") !== "eq.shop") return new Response(null, { status: 403 });
        const count = (n: number) => new Response(null, { headers: { "Content-Range": `*/${n}` } });
        if (pathname.endsWith("/shop_weekly_periods") && searchParams.get("period_kind") === "eq.opening") return count(1);
        if (pathname.endsWith("/bookings")) return count(0);
        if (pathname.endsWith("/services")) {
          if (searchParams.get("is_public") === "eq.true" && searchParams.get("is_active") === "eq.true") return count(1);
          return new Response(JSON.stringify(Array(200).fill({ is_public: false, is_active: true })), {
            headers: { "Content-Range": "0-199/201" },
          });
        }
        return new Response(null, { status: 400 });
      },
    },
  });
  const state = await readSetupState(client, "shop");
  expect(state).toEqual({ hours: true, services: 201, publicServices: 1, bookings: 0 });
});
