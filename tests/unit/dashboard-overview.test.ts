import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DepositOverview } from "../../app/dashboard/deposits/overview";
import { Today } from "../../app/dashboard/schedule/summary";
import { depositDeadlineLabel } from "../../lib/dashboard/deposits";

const day = "2026-12-17";
function context(data: unknown) {
  const rpc = vi.fn().mockResolvedValue({ data, error: data ? null : { message: "unavailable" } });
  return { shop: { id: "shop" }, supabase: { rpc } } as unknown as Parameters<typeof DepositOverview>[0];
}

describe("사업자 홈의 서울 기준 일정", () => {
  it("전날 시작한 예약은 날짜를 표시하고 여러 날 차단은 선택한 날의 구간만 보여 준다", async () => {
    const booking = {
      id: "booking", status: "confirmed", customer_name: "예약자", service_name: "시술",
      starts_at: "2026-12-16T14:45:00Z", occupied_until: "2026-12-16T15:30:00Z",
    };
    const block = { id: "block", starts_at: "2026-12-17T11:00:00Z", ends_at: "2026-12-19T00:00:00Z", reason: "휴무" };
    const schedule = { bookings: [booking], blocks: [block], summary: { confirmed: 1 } };
    const html = renderToStaticMarkup(await Today({ ...context(schedule), day }));
    expect(html).toContain("<em>1건</em>");
    expect(html).toMatch(/<small[^>]*>12월 16일/);
    expect(html).toContain("23:45");
    expect(html).toContain("20:00");
    expect(html).toContain("24:00까지");
    const middle = renderToStaticMarkup(await Today({
      ...context({ bookings: [], blocks: [block], summary: {} }), day: "2026-12-18",
    }));
    expect(middle).toContain("<em>0건</em>");
    expect(middle).toContain("00:00");
    expect(middle).toContain("24:00까지");
  });

  it("조회 한도 뒤의 예약까지 집계하고 취소·만료는 예약 수에서 뺀다", async () => {
    const schedule = {
      bookings: Array.from({ length: 501 }, () => ({ status: "cancelled" })), blocks: [],
      summary: { confirmed: 1, pending_deposit: 2, completed: 3, no_show: 1, cancelled: 501, expired: 4 },
    };
    const html = renderToStaticMarkup(await Today({ ...context(schedule), day }));
    expect(html).toContain("<em>7건</em>");
    expect(html).toContain("취소·만료 505건");
    expect(html).not.toContain("예약이 없어요");
    expect(html).toContain("예약 상태");
  });
});

describe("사업자 홈의 입금 확인", () => {
  it("조회 실패를 0건으로 읽지 않는다", async () => {
    const html = renderToStaticMarkup(await DepositOverview(context(null)));
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("0건");
  });

  it("고객 입금 알림 전체 건수와 개별 예약금을 구별하고 세 건까지만 표시한다", async () => {
    const items = [1, 2, 3, 4].map((id) => ({
      id, starts_at: `2026-12-17T0${id}:00:00Z`, deposit_krw: id * 5000, customer_name: `손님${id}`,
    }));
    const html = renderToStaticMarkup(await DepositOverview(context({ counts: { reported: 4, waiting: 2 }, items })));
    expect(html).toContain("<em>4건</em>");
    expect(html).toContain('aria-label="확인할 입금 모두 보기" href="/dashboard/deposits?tab=reported"');
    const rows = html.match(/<li>.*?<\/li>/g) ?? [];
    expect(rows).toHaveLength(3);
    for (const [index, amount] of ["5,000원", "10,000원", "15,000원"].entries()) {
      expect(rows[index]).toContain(`손님${index + 1}`);
      expect(rows[index]).toContain(`>${amount}</strong>`);
    }
    expect(html).not.toContain("손님4");
    expect(html).not.toContain("입금 알림 대기</dt>");
  });
});

describe("관리 상세의 예약금 기한", () => {
  it("입금 알림 대기 중인 유효 예약에만 행동 기한을 표시한다", () => {
    expect(depositDeadlineLabel({ status: "pending_deposit", deposit_status: "awaiting_transfer" })).toBe("예약금 입금 및 알림 기한");
  });

  it.each([
    ["pending_deposit", "reported"], ["confirmed", "verified"],
    ["cancelled", "awaiting_transfer"], ["expired", "awaiting_transfer"],
  ] as const)("%s · %s이면 기존 기록으로 구분한다", (status, deposit_status) => {
    expect(depositDeadlineLabel({ status, deposit_status })).toBe("예약금 입금 및 알림 기한 (기록)");
  });
});
