import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./support/fixtures";
import { bookingById, bookingsOf, eventTypes, slotsOf } from "./support/tenant";
import {
  bookAsCustomer, bookingOf, expectNoHorizontalOverflow, fakeCustomer, fillCustomer, openBooking, pickSlot, slotRun, submitButton,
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

test("E2E-13 · 모바일 화면의 예약 → 입금 알리기 → 샵 입금 확인 (MOB-01)", async ({ open, tenantA }) => {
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
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).tap();

  // 예약금이 있는 예약은 대기 상태이며 입금 안내가 한 화면 폭 안에 보인다.
  await expect(page).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
  await expect(page.getByRole("heading", { level: 1, name: "예약금을 입금해 주세요" })).toBeVisible();
  await expect(page.getByText("E2E은행 000-000-000000")).toBeVisible();
  await expectMobileLayout(page);
  const confirmationUrl = page.url();
  const booking = await bookingOf(tenantA, customer.name);
  expect(booking).toMatchObject({ status: "pending_deposit", deposit_status: "awaiting_transfer" });

  const report = page.getByRole("button", { name: "입금 알리기" });
  await expectTappable(report);
  await report.tap();
  await expect(page.getByRole("heading", { level: 1, name: "샵에서 입금 확인 중" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "샵에서 입금 확인 중" })).toBeVisible();
  await expectMobileLayout(page);
  expect(await bookingById(booking.id)).toMatchObject({ status: "pending_deposit", deposit_status: "reported" });

  // 샵에서도 모바일로 같은 예약을 찾아 입금을 확인한다.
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
  await expect(owner.getByText("입금 확인 완료", { exact: true })).toBeVisible();
});

test("E2E-18 WEB-07 · 입금 알림 후 취소 응답 유실과 링크 재확인", async ({ open, tenantA }) => {
  const customer = fakeCustomer();
  const page = await open();
  await openBooking(page, tenantA);
  await pickSlot(page, { service: tenantA.paid, day: tenantA.claimDay(), time: "14:00" });
  await fillCustomer(page, customer);
  await submitButton(page, tenantA.paid).tap();
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).tap();
  await page.getByRole("button", { name: "입금 알리기" }).tap();
  await expect(page.getByRole("heading", { level: 1, name: "샵에서 입금 확인 중" })).toBeVisible();
  const booking = await bookingOf(tenantA, customer.name);
  const start = page.getByRole("button", { name: "예약 취소하기" });
  await expectTappable(start);
  await start.tap();
  await expect(page.getByText(/환불 여부와 금액은 샵에서 확인해 별도로 처리해요/)).toBeVisible();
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

test("E2E-24 · 모바일 예약금 상세에서 예약 시 정한 예약금·실제 입금액·초과 입금액·환불 차감 후 금액 구분 (PAY-09~11)", async ({ open, tenantA }) => {
  const page = await open();
  const { customer } = await bookAsCustomer(page, tenantA, { service: tenantA.paid, day: tenantA.claimDay(), time: "11:00" });
  const booking = await bookingOf(tenantA, customer.name);
  const owner = await open(tenantA.cookies);
  const detailPath = `/dashboard/deposits/${booking.id}`;
  await owner.goto(detailPath);
  await expectMobileLayout(owner);

  const detailValue = (label: string) => owner.locator("dl > div")
    .filter({ has: owner.getByText(label, { exact: true }) }).locator("dd");
  const operation = async (label: string) => {
    const summary = owner.locator("summary").and(owner.getByText(label, { exact: true }));
    await summary.tap();
    return owner.locator("details").filter({ has: summary });
  };
  const save = async (form: Locator, name: string) => {
    await form.getByRole("checkbox").check();
    await expectMobileLayout(owner);
    const button = form.getByRole("button", { name });
    await expectTappable(button);
    await button.tap();
  };

  const confirm = await operation("입금 확인");
  await confirm.getByLabel("실제 입금액 (원)").fill("6000");
  await confirm.getByLabel("처리 사유").fill("먼저 확인한 입금액");
  await save(confirm, "입금 확인 저장");
  await expect(detailValue("기록된 입금액")).toHaveText("6,000원 · 차이 기록");
  await expect(detailValue("예약 시 정한 예약금")).toHaveText("5,000원");
  await expect(detailValue("초과 입금액")).toHaveText("1,000원");
  await expectMobileLayout(owner);

  await page.getByRole("button", { name: "예약 취소하기", exact: true }).click();
  await page.getByRole("button", { name: "취소 확정", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "예약 취소" })).toBeVisible();
  await owner.goto(detailPath);

  const receipt = await operation("종료된 예약의 입금 기록");
  await receipt.getByLabel("실제 입금액 (원)").fill("6500");
  await receipt.getByLabel("처리 사유").fill("은행 내역 다시 확인");
  await save(receipt, "종료된 예약의 입금 기록 저장");
  await expect(detailValue("초과 입금액")).toHaveText("1,500원");
  await expect(detailValue("예약 시 정한 예약금")).toHaveText("5,000원");

  const refund = await operation("환불 기록");
  await refund.getByLabel("실제 환불 금액 (원)").fill("1500");
  await refund.getByLabel("처리 사유").fill("과입금 차액 환불 완료");
  await save(refund, "환불 기록 저장");

  await expect(detailValue("추가 확인")).toHaveText("처리 기록됨");
  await expect(detailValue("예약 시 정한 예약금")).toHaveText("5,000원");
  await expect(owner.getByText("받을 예약금", { exact: true })).toHaveCount(0);
  await expect(detailValue("확인된 입금액")).toHaveText("6,500원");
  await expect(detailValue("초과 입금액")).toHaveText("1,500원");
  await expect(detailValue("환불액을 뺀 입금액")).toHaveText("5,000원");
  await expectMobileLayout(owner);
  expect(await bookingById(booking.id)).toMatchObject({ status: "cancelled", deposit_status: "verified", money_followup_status: "resolved_recorded" });
  expect(await slotsOf(booking.id)).toEqual([]);
});

test("E2E-31 · 모바일 예약 화면의 계좌 변경 재동의 안내와 체크박스 (WEB-06)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const customer = fakeCustomer();
  const page = await open();
  await openBooking(page, tenantA);
  await pickSlot(page, { service: tenantA.paid, day, time: "10:00" });
  await fillCustomer(page, customer);
  const consent = page.getByRole("checkbox", { name: /예약 조건을 확인했으며/ });
  await consent.check();

  const owner = await open(tenantA.cookies);
  await owner.goto("/dashboard/policy");
  const holder = owner.getByLabel("예금주", { exact: true });
  const priorHolder = await holder.inputValue();
  const save = owner.getByRole("button", { name: "예약 정책 저장" });
  await holder.fill("E2E 모바일 예금주");
  await save.click();
  await expect(owner.getByText("저장했어요.")).toBeVisible();

  try {
    const submit = submitButton(page, tenantA.paid);
    await submit.tap();
    await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).tap();
    const alert = page.getByRole("alert").filter({ hasText: "시술 또는 예약 조건이 변경됐어요." });
    await expect(alert).toBeVisible();
    await expect(alert).toBeInViewport({ ratio: 1 });
    const [alertBox, barBox] = [await alert.boundingBox(), await submit.boundingBox()];
    expect(alertBox && barBox && alertBox.y + alertBox.height <= barBox.y, "오류 안내가 제출 버튼보다 위에 표시됨").toBe(true);
    const notice = page.getByRole("status").filter({ hasText: "예약금 입금 계좌가 바뀌었어요." });
    await notice.scrollIntoViewIfNeeded();
    await expect(notice).toBeInViewport({ ratio: 1 });
    await expect(consent).not.toBeChecked();
    await expectMobileLayout(page);
    await expect(page.getByLabel("이름", { exact: true })).toHaveValue(customer.name);
    await expectTappable(consent);
    await consent.tap();
    await expect(consent).toBeChecked();
    expect((await bookingsOf(tenantA.shopId)).filter((row) => row.customer_name === customer.name)).toHaveLength(0);
  } finally {
    await owner.goto("/dashboard/policy");
    await holder.fill(priorHolder);
    await save.click();
    await expect(owner.getByText("저장했어요.")).toBeVisible();
  }
});

test("E2E-32 · 모바일 수동 예약의 시술별 금액과 등록 예정 상태 (WEB-S7)", async ({ open, tenantA }) => {
  const owner = await open(tenantA.cookies);
  await owner.goto("/dashboard/schedule/new");
  await expectMobileLayout(owner);
  const service = owner.getByRole("combobox", { name: "시술", exact: true });
  const summary = owner.getByRole("status");
  for (const [name, total, deposit, status] of [
    [tenantA.paid.name, "30,000원", "5,000원", "입금 알림 대기"],
    [tenantA.free.name, "30,000원", "0원", "확정"],
  ] as const) {
    await service.selectOption({ label: name });
    await expect(summary.getByText(status, { exact: true })).toBeVisible();
    await expect(summary.getByText(total, { exact: true })).toBeVisible();
    await expect(summary.getByText(deposit, { exact: true })).toBeVisible();
    await expect(summary).toBeInViewport();
    await expectMobileLayout(owner);
  }
});
