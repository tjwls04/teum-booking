import { randomUUID } from "node:crypto";
import { expect, test } from "./support/fixtures";
import { bookingById, bookingsOf, createTenant, eventTypes, seedBooking, slotsOf } from "./support/tenant";
import {
  bookAsCustomer, bookingOf, expectNoHorizontalOverflow, fakeCustomer, fillCustomer, openBooking, pickSlot, slotRun, submitButton,
} from "./support/ui";

for (const [field, value, recover] of [
  ["은행", "E2E 새 은행"],
  ["계좌번호", "000-000-999999"],
  ["예금주", "E2E 새 예금주"],
  ["계좌번호", "000-000-999999", true],
] as const) {
  test(`E2E-28 · ${field} 변경 시 예약금 시술에 재동의${recover ? " (응답 실패·새로고침)" : ""} (WEB-06)`, async ({ open, tenantA }) => {
    const day = tenantA.claimDay();
    const customer = fakeCustomer();
    const page = await open();
    const catalogResponses: string[] = [];
    const createStatuses: number[] = [];
    page.on("response", async (response) => {
      if (response.url().endsWith("/api/booking/catalog")) catalogResponses.push(await response.text());
      if (response.url().endsWith("/api/booking/create")) createStatuses.push(response.status());
    });
    await openBooking(page, tenantA);
    await pickSlot(page, { service: tenantA.paid, day, time: "10:00" });
    await fillCustomer(page, customer);
    if (recover) {
      await page.route("**/api/booking/create", (route) => route.abort("failed"), { times: 1 });
      await submitButton(page, tenantA.paid).click();
      await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
      await expect(page.getByRole("alert").filter({ hasText: "예약이 됐는지 아직 확인하지 못했어요." })).toBeVisible();
      await page.reload();
    }

    const owner = await open(tenantA.cookies);
    await owner.goto("/dashboard/policy");
    const input = owner.getByLabel(field, { exact: true });
    await expect(input).not.toHaveValue("");
    const priorValue = await input.inputValue();
    const save = owner.getByRole("button", { name: "예약 정책 저장" });
    await input.fill(value);
    await save.click();
    await expect(owner.getByText("저장했어요.")).toBeVisible();

    try {
      if (recover) await page.getByRole("button", { name: "예약 신청 다시 확인" }).click();
      else { await submitButton(page, tenantA.paid).click(); await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click(); }
      await expect(page.getByRole("alert").filter({ hasText: "시술 또는 예약 조건이 변경됐어요." })).toBeVisible();
      const consent = page.getByRole("checkbox", { name: /예약 조건을 확인했으며/ });
      await expect(consent).not.toBeChecked();
      await expect(page.getByRole("status").filter({ hasText: "예약금 입금 계좌가 바뀌었어요." })).toContainText("다시 동의");
      await expect(page.getByLabel("이름", { exact: true })).toHaveValue(customer.name);
      await expect(page.getByLabel("휴대전화 번호", { exact: true })).toHaveValue(customer.phone);
      await expect.poll(() => catalogResponses.length).toBeGreaterThanOrEqual(2);
      for (const raw of [...catalogResponses, await page.content()]) {
        for (const accountValue of ["E2E은행", "000-000-000000", "E2E 예금주", value]) expect(raw.includes(accountValue)).toBe(false);
      }
      await pickSlot(page, { service: tenantA.paid, day, time: "11:00" });
      await submitButton(page, tenantA.paid).click();
      expect(await consent.evaluate((box: HTMLInputElement) => box.validity.valueMissing)).toBe(true);
      expect(createStatuses).toEqual([409]);
      expect((await bookingsOf(tenantA.shopId)).filter((row) => row.customer_name === customer.name)).toHaveLength(0);

      await consent.check();
      await submitButton(page, tenantA.paid).click();
      await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
      await expect(page.getByRole("heading", { name: "예약금을 입금해 주세요", level: 1 })).toBeVisible();
      await expect(page.getByText(value, { exact: false })).toBeVisible();
      const booking = await bookingOf(tenantA, customer.name);
      expect(await slotsOf(booking.id)).toEqual(slotRun(day, "11:00", 3));
      expect(await eventTypes(booking.id)).toEqual(["created"]);
    } finally {
      await owner.goto("/dashboard/policy");
      await input.fill(priorValue);
      await save.click();
      await expect(owner.getByText("저장했어요.")).toBeVisible();
    }
  });
}

test("E2E-29 · 샵 홈에서 확인할 입금 목록 열기", async ({ open }, { workerIndex }) => {
  const tenantA = await createTenant(`reported-owner-${workerIndex}`);
  const tenantB = await createTenant(`reported-outsider-${workerIndex}`);
  const day = tenantA.claimDay();
  const waiting = fakeCustomer();
  await seedBooking(tenantA, { service: tenantA.paid, day, time: "11:00", name: waiting.name });
  const page = await open();
  const { customer } = await bookAsCustomer(page, tenantA, { service: tenantA.paid, day, time: "10:00" });
  await page.getByRole("button", { name: "입금 알리기" }).click();
  await expect(page.getByRole("heading", { name: "샵에서 입금 확인 중" })).toBeVisible();

  const outsider = await open(tenantB.cookies);
  await outsider.goto("/dashboard/deposits?tab=reported");
  await expect(outsider.getByText("해당하는 예약이 없어요.")).toBeVisible();
  await expect(outsider.getByRole("link", { name: new RegExp(customer.name) })).toHaveCount(0);
  const guest = await open();
  await guest.goto("/dashboard/deposits?tab=reported");
  await expect(guest).toHaveURL(/\/auth\/login/);

  const owner = await open(tenantA.cookies);
  await owner.goto("/dashboard");
  const reported = owner.getByRole("link", { name: "확인할 입금 모두 보기" });
  await expect(reported).toBeVisible();
  await reported.focus();
  await reported.press("Enter");
  await expect(owner).toHaveURL(/\/dashboard\/deposits\?tab=reported$/);
  await expect(owner.getByRole("link", { name: "확인할 입금 1", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(owner.getByRole("link", { name: new RegExp(customer.name) })).toBeVisible();
  await expect(owner.getByRole("link", { name: new RegExp(waiting.name) })).toHaveCount(0);
  await owner.getByRole("link", { name: "입금 알림 대기 1", exact: true }).click();
  await expect(owner.getByRole("link", { name: new RegExp(waiting.name) })).toBeVisible();
});

for (const [width, height] of [[320, 640], [360, 800], [412, 915], [1440, 900]]) {
  test(`E2E-30 · ${width}px 수동 예약의 시술별 금액과 등록 예정 상태`, async ({ open, tenantA }) => {
    const longName = `상담과 사후 관리까지 포함된 긴 이름의 예약금 시술 ${width}`;
    const { error } = await tenantA.client.rpc("r5_create_service", {
      p_shop_id: tenantA.shopId, p_request_id: randomUUID(), p_name: longName, p_description: "",
      p_duration: 30, p_buffer: 15, p_price: 1200000, p_deposit: 850000, p_state: "private",
    });
    expect(error).toBeNull();
    const owner = await open(tenantA.cookies);
    await owner.setViewportSize({ width, height });
    await owner.goto("/dashboard/schedule/new");
    const service = owner.getByRole("combobox", { name: "시술", exact: true });
    const summary = owner.getByRole("status");

    for (const [name, total, deposit, status] of [
      [longName, "1,200,000원", "850,000원", "입금 알림 대기"],
      [tenantA.free.name, "30,000원", "0원", "확정"],
    ] as const) {
      await service.selectOption({ label: name });
      await expect(summary.getByText("총액", { exact: true })).toBeVisible();
      await expect(summary.getByText("예약금", { exact: true })).toBeVisible();
      await expect(summary.getByText("등록 예정 상태", { exact: true })).toBeVisible();
      for (const value of [total, deposit, status]) {
        const amount = summary.getByText(value, { exact: true });
        await expect(amount).toBeVisible();
        const withinViewport = await amount.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const rects = [...range.getClientRects()];
          const bounds = element.getBoundingClientRect();
          return rects.length > 0 && rects.every(({ left, right }) => left >= bounds.left && right <= bounds.right && right <= window.innerWidth);
        });
        expect(withinViewport).toBe(true);
      }
      await expectNoHorizontalOverflow(owner);
    }
  });
}

test("E2E-52 · 취소 후 뒤늦은 입금 알림과 샵의 입금 확인을 구분한다", async ({ open, tenantA }) => {
  const customer = await open();
  const day = tenantA.claimDay();
  const { customer: input } = await bookAsCustomer(customer, tenantA, {
    service: tenantA.paid, day, time: "11:00",
  });
  const booking = await bookingOf(tenantA, input.name);
  await customer.getByRole("button", { name: "예약 취소하기" }).click();
  await customer.getByRole("button", { name: "취소 확정" }).click();
  await expect(customer.getByRole("heading", { level: 1, name: "예약 취소" })).toBeVisible();
  expect(await slotsOf(booking.id)).toEqual([]);

  const replacement = await seedBooking(tenantA, { service: tenantA.free, day, time: "11:00", name: "교체 예약" });
  const before = await bookingById(replacement);
  expect(before).toMatchObject({ status: "confirmed", deposit_status: "not_required", money_followup_status: "none" });
  const slots = slotRun(day, "11:00", 3);
  expect(await slotsOf(replacement)).toEqual(slots);

  await customer.getByRole("button", { name: "이미 입금한 내역 알리기" }).click();
  await expect(customer.getByText("예약은 종료됐어요. 입금 내역은 샵에 문의해 주세요.")).toBeVisible();
  await expect(customer.getByRole("button", { name: "이미 입금한 내역 알리기" })).toHaveCount(0);
  const owner = await open(tenantA.cookies);
  await owner.goto(`/dashboard/deposits/${booking.id}`);
  await expect(owner.getByRole("definition").filter({ hasText: "예약 종료 후 고객 입금 알림" })).toBeVisible();
  await expect(owner.getByText("확인된 입금액")).toHaveCount(0);
  await expect(owner.getByText("입금 알림 대기")).toHaveCount(0);
  expect(await bookingById(booking.id)).toMatchObject({
    status: "cancelled", deposit_status: "awaiting_transfer", money_followup_status: "review_needed",
  });
  expect(await bookingById(replacement)).toEqual(before);
  expect(await slotsOf(replacement)).toEqual(slots);
  expect(await eventTypes(booking.id)).toContain("deposit_reported_late");
  expect(await slotsOf(booking.id)).toEqual([]);
});
