import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./support/fixtures";
import { bookingById, eventTypes, slotsOf } from "./support/tenant";
import {
  bookingOf, expectNoHorizontalOverflow, fakeCustomer, fillCustomer, openBooking, pickSlot, slotRun, submitButton,
} from "./support/ui";

/** 버튼이 화면 안에 있고 다른 요소에 가려지지 않아 손가락으로 누를 수 있는지 확인한다. */
async function expectTappable(button: Locator) {
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeInViewport({ ratio: 1 });
  const covered = await button.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return !(top === element || element.contains(top));
  });
  expect(covered, "버튼이 다른 요소에 가려짐").toBe(false);
}

async function expectMobileLayout(page: Page) {
  expect(await page.evaluate(() => window.innerWidth)).toBeLessThanOrEqual(480);
  await expectNoHorizontalOverflow(page);
}

test("E2E-13 · 모바일 화면의 예약 → 이체 신고 → 사업자 승인 (MOB-01)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const customer = fakeCustomer();
  const page = await open();

  await openBooking(page, tenantA);
  await expectMobileLayout(page);
  await pickSlot(page, { service: tenantA.paid, day, time: "16:00" });
  await fillCustomer(page, customer);
  await expectMobileLayout(page);
  const submit = submitButton(page, tenantA.paid);
  await expectTappable(submit);
  await submit.tap();

  // 예약금이 있는 예약은 대기 상태이며 입금 안내가 한 화면 폭 안에 보인다.
  await expect(page).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
  await expect(page.getByRole("heading", { level: 1, name: "예약금 입금 대기" })).toBeVisible();
  await expect(page.getByText("E2E은행 000-000-000000")).toBeVisible();
  await expectMobileLayout(page);
  const confirmationUrl = page.url();
  const booking = await bookingOf(tenantA, customer.name);
  expect(booking).toMatchObject({ status: "pending_deposit", deposit_status: "awaiting_transfer" });

  const report = page.getByRole("button", { name: "이체 사실 알리기" });
  await expectTappable(report);
  await report.tap();
  await expect(page.getByRole("heading", { level: 1, name: "사업자 입금 확인 대기" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "사업자 입금 확인 대기" })).toBeVisible();
  await expectMobileLayout(page);
  expect(await bookingById(booking.id)).toMatchObject({ status: "pending_deposit", deposit_status: "reported" });

  // 사업자도 모바일에서 같은 예약을 찾아 승인한다.
  const owner = await open(tenantA.cookies);
  await owner.goto("/dashboard/deposits?tab=reported");
  await expectMobileLayout(owner);
  await owner.getByRole("link", { name: new RegExp(customer.name) }).tap();
  await expect(owner).toHaveURL(new RegExp(`/dashboard/deposits/${booking.id}$`));
  await expectMobileLayout(owner);
  const approve = owner.locator("details").filter({ has: owner.locator("summary", { hasText: "입금 확인" }) });
  await approve.locator("summary").tap();
  await approve.getByRole("checkbox", { name: /은행 입금 내역을 직접 확인했습니다/ }).check();
  await expectMobileLayout(owner);
  const save = approve.getByRole("button", { name: "입금 확인 저장" });
  await expectTappable(save);
  await save.tap();
  await expect(owner.getByText("저장했어요.")).toBeVisible();

  // 양쪽 화면이 같은 확정 상태로 일치하고 새로고침 뒤에도 유지된다.
  expect(await bookingById(booking.id)).toMatchObject({ status: "confirmed", deposit_status: "verified" });
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "16:00", 3));
  expect(await eventTypes(booking.id)).toEqual(expect.arrayContaining(["created", "deposit_reported", "deposit_verified"]));
  expect(page.url()).toBe(confirmationUrl);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "예약 확정" })).toBeVisible();
  await expectMobileLayout(page);
  await owner.reload();
  await expect(owner.getByText("확인됨")).toBeVisible();
});

test("E2E-18 WEB-07 · 입금 신고 후 취소 응답 유실과 링크 재확인", async ({ open, tenantA }) => {
  const customer = fakeCustomer();
  const page = await open();
  await openBooking(page, tenantA);
  await pickSlot(page, { service: tenantA.paid, day: tenantA.claimDay(), time: "14:00" });
  await fillCustomer(page, customer);
  await submitButton(page, tenantA.paid).tap();
  await page.getByRole("button", { name: "이체 사실 알리기" }).tap();
  await expect(page.getByRole("heading", { level: 1, name: "사업자 입금 확인 대기" })).toBeVisible();
  const booking = await bookingOf(tenantA, customer.name);
  const start = page.getByRole("button", { name: "예약 취소하기" });
  await expectTappable(start);
  await start.tap();
  await expect(page.getByText(/예약금은 자동 환불되지 않아요/)).toBeVisible();
  const submit = page.getByRole("button", { name: "취소 확정" });
  await expectMobileLayout(page);
  await expect(page.getByRole("button", { name: "예약 유지" })).toBeFocused();
  await expectTappable(submit);
  await page.route("**/api/booking/cancel", async (route) => {
    await route.fetch();
    await route.abort("failed");
  });
  await submit.tap();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("취소 결과를 확인하지 못했어요.");
  await expect(start).toHaveCount(0);
  await page.getByRole("button", { name: "예약 상태 다시 확인" }).tap();
  await expect(page.getByRole("heading", { level: 1, name: "예약 취소" })).toBeVisible();
  await expect(start).toHaveCount(0);
  await expectMobileLayout(page);
  expect(await bookingById(booking.id)).toMatchObject({
    status: "cancelled", deposit_status: "reported", money_followup_status: "review_needed",
  });
  expect(await slotsOf(booking.id)).toEqual([]);
  expect(await eventTypes(booking.id)).toEqual(["created", "deposit_reported", "cancelled"]);
});
