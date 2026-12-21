import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { isUuid } from "../../lib/dashboard/settings";
import { workerTestDb } from "../../scripts/local-test-db.mjs";
import { expect, test } from "./support/fixtures";
import { bookingById, bookingsOf, createTenant, eventTypes, runId, seedBooking, setCancellationPolicy, slotsOf } from "./support/tenant";
import {
  bookAsCustomer, bookingOf, confirmationToken, fakeCustomer, fillCustomer, openBooking, pickDay, pickSlot,
  seoulMs, slotRun, submitButton,
} from "./support/ui";

// 이 파일의 재전송·충돌만으로도 샵당 분당 생성 30회에 근접한다.
// 다른 파일과 실행 순서에 따라 한도를 공유하지 않도록 전용 샵을 쓴다.
test.use({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright은 첫 인자의 구조 분해로 필요한 fixture를 판단한다.
  tenantA: async ({}, use, workerInfo) => {
    await use(await createTenant(`booking${workerInfo.workerIndex}`));
  },
});

const alertWith = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });
const pendingKey = (slug: string) => `teum-r5-pending:${slug}`;

test("E2E-05 · 고객 예약과 예약 완료 확인 (WEB-01·SEC-02 일부)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const customer = fakeCustomer();
  const page = await open();
  const created: string[] = [];
  const confirmRequests: { url: string; authorization: string | undefined }[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/booking/create")) created.push(request.url());
    if (request.url().endsWith("/api/booking/confirm")) {
      confirmRequests.push({ url: request.url(), authorization: request.headers().authorization });
    }
  });

  await openBooking(page, tenantA);
  await pickSlot(page, { service: tenantA.free, day, time: "10:00" });

  // 잘못된 전화번호와 동의 누락은 요청을 보내지 않고 예약도 만들지 않는다.
  await page.getByLabel("이름", { exact: true }).fill(customer.name);
  await page.getByLabel("휴대전화 번호", { exact: true }).fill("12345");
  await page.getByRole("checkbox", { name: /예약 조건을 확인했으며/ }).check();
  await submitButton(page, tenantA.free).click();
  await expect(alertWith(page, "휴대전화 번호를 확인해 주세요.")).toBeVisible();
  await expect(page.getByLabel("휴대전화 번호", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(alertWith(page, "10~11자리")).toBeVisible();
  await expect(page.getByLabel("휴대전화 번호", { exact: true })).toBeFocused();
  await page.getByLabel("휴대전화 번호", { exact: true }).fill(customer.phone);
  await page.getByRole("checkbox", { name: /예약 조건을 확인했으며/ }).uncheck();
  await submitButton(page, tenantA.free).click();
  expect(await page.locator("form").evaluate((form: HTMLFormElement) => form.checkValidity())).toBe(false);
  expect(created).toHaveLength(0);
  expect((await bookingsOf(tenantA.shopId)).filter((row) => row.customer_name === customer.name)).toHaveLength(0);

  // 올바른 입력은 예약 확인 화면으로 이동한다.
  await page.getByRole("checkbox", { name: /예약 조건을 확인했으며/ }).check();
  await submitButton(page, tenantA.free).click();
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(page).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
  const token = confirmationToken(page);
  await expect(page.getByRole("heading", { level: 1, name: "예약 확정" })).toBeVisible();

  const [, month, date] = day.split("-").map(Number);
  const details = page.getByRole("definition");
  await expect(details.filter({ hasText: tenantA.shopName })).toHaveCount(1);
  await expect(details.filter({ hasText: tenantA.free.name })).toHaveCount(1);
  await expect(page.getByText(`${month}월 ${date}일`)).toBeVisible();
  await expect(page.getByText("10:00", { exact: false })).toBeVisible();
  await expect(page.getByText("30,000원")).toBeVisible();
  await expect(page.getByText(`끝 ${customer.phone.slice(-4)}자리`)).toBeVisible();
  // 전체 전화번호와 계좌·입금 안내는 예약금 없는 확인 화면에 나오지 않는다.
  await expect(page.getByText(customer.phone)).toHaveCount(0);
  await expect(page.getByText("입금 안내")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "예약 확인 링크 복사" })).toBeVisible();

  // 토큰은 주소 fragment에만 있고 조회 요청은 Authorization 헤더로 보낸다. 완료된 진행 기록은 지운다.
  expect(page.url().split("#")[0]).not.toContain(token);
  expect(confirmRequests.length).toBeGreaterThan(0);
  for (const request of confirmRequests) {
    expect(request.url).not.toContain(token);
    expect(request.authorization).toBe(`Bearer ${token}`);
  }
  expect(await page.evaluate((key) => sessionStorage.getItem(key), pendingKey(tenantA.slug))).toBeNull();

  // 새로고침해도 서버 상태로 같은 결과를 확인한다.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "예약 확정" })).toBeVisible();
  expect(created).toHaveLength(1);
});

test("E2E-06 · 예약금 없는 예약의 자동 확정 (WEB-04 일부)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const page = await open();
  const { customer, confirmationUrl } = await bookAsCustomer(page, tenantA, { service: tenantA.free, day, time: "10:00" });

  // 사업자 승인 없이 서버가 확정하고, 15분 슬롯 3개(30분+준비 15분)를 점유한다.
  const booking = await bookingOf(tenantA, customer.name);
  expect(booking).toMatchObject({ status: "confirmed", deposit_status: "not_required", money_followup_status: "none", source: "online" });
  expect(booking.deposit_due_at).toBeNull();
  expect(Date.parse(booking.starts_at)).toBe(seoulMs(day, "10:00"));
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "10:00", 3));
  expect(await eventTypes(booking.id)).toContain("created");

  // 사업자 일정과 상세에도 확정으로 보인다.
  const owner = await open(tenantA.cookies);
  await owner.goto(`/dashboard/schedule?date=${day}`);
  const row = owner.getByRole("listitem").filter({ hasText: customer.name });
  await expect(row).toContainText(tenantA.free.name);
  await expect(row).toContainText("확정");
  await owner.getByRole("link", { name: new RegExp(customer.name) }).click();
  await expect(owner).toHaveURL(new RegExp(`/dashboard/schedule/${booking.id}$`));
  await expect(owner.getByRole("heading", { level: 1, name: "예약 상세" })).toBeVisible();
  await expect(owner.getByText("0원 · 없음")).toBeVisible();
  await expect(owner.getByText("예약금 입금 및 알림 기한")).toHaveCount(0);

  // 고객 확인 링크는 계속 확정을 보여준다.
  await page.goto(confirmationUrl);
  await expect(page.getByRole("heading", { level: 1, name: "예약 확정" })).toBeVisible();
});

// P2-02: 예약금 상세의 booking.deposit_krw는 모든 상태에서 예약 당시 금액으로 표시한다.
async function expectAgreedDeposit(owner: Page, amount = "5,000원") {
  const row = owner.locator("dl > div").filter({ has: owner.getByText("예약 시 정한 예약금", { exact: true }) });
  await expect(row.locator("dd")).toHaveText(amount);
  await expect(owner.getByText("받을 예약금", { exact: true })).toHaveCount(0);
}

test("E2E-07 · 고객 입금 알림과 샵의 입금 확인 (PAY-02·PAY-03 일부)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const page = await open();
  const { customer, confirmationUrl } = await bookAsCustomer(page, tenantA, { service: tenantA.paid, day, time: "15:00" });

  // 예약금이 있으면 확정하지 않고 입금 안내와 함께 시간을 확보한다.
  await expect(page.getByRole("heading", { level: 1, name: "예약금을 입금해 주세요" })).toBeVisible();
  await expect(page.getByText("이미 입금하셨다면 아래 버튼을 눌러 주세요.")).toBeVisible();
  await expect(page.getByText("예약금 입금 및 알림 기한", { exact: true })).toBeVisible();
  await expect(page.getByText("E2E은행 000-000-000000")).toBeVisible();
  await expect(page.getByText("E2E 예금주")).toBeVisible();
  await expect(page.getByText("5,000원")).toBeVisible();
  const booking = await bookingOf(tenantA, customer.name);
  expect(booking).toMatchObject({ status: "pending_deposit", deposit_status: "awaiting_transfer" });
  expect(booking.deposit_due_at).not.toBeNull();
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "15:00", 3));

  // 고객 입금 알림은 입금 확인이 아니다. 확정되지 않고 시간은 유지된다.
  await page.getByRole("button", { name: "입금 알리기" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "샵에서 입금 확인 중" })).toBeVisible();
  await expect(page.getByText("샵에 입금을 알렸어요.")).toBeVisible();
  await expect(page.getByRole("button", { name: "입금 알리기" })).toHaveCount(0);
  await expect(page.getByText("이미 입금하셨다면 아래 버튼을 눌러 주세요.")).toHaveCount(0);
  await expect(page.getByText("예약금 입금 및 알림 기한")).toHaveCount(0);
  expect(await bookingById(booking.id)).toMatchObject({ status: "pending_deposit", deposit_status: "reported", deposit_due_at: booking.deposit_due_at });
  expect(await eventTypes(booking.id)).toContain("deposit_reported");
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "15:00", 3));
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "샵에서 입금 확인 중" })).toBeVisible();

  // 샵은 고객 입금 알림을 찾아 은행 내역을 확인한 뒤 저장한다.
  const owner = await open(tenantA.cookies);
  await owner.goto(`/dashboard/schedule/${booking.id}`);
  await expect(owner.getByText("예약금 입금 및 알림 기한 (기록)", { exact: true })).toBeVisible();
  await owner.goto("/dashboard/deposits?tab=reported");
  const row = owner.getByRole("link", { name: new RegExp(customer.name) });
  await expect(row).not.toContainText("예약금 입금 및 알림 기한");
  await row.click();
  await expect(owner.getByText("예약금 입금 및 알림 기한 (기록)", { exact: true })).toBeVisible();
  await expect(owner).toHaveURL(new RegExp(`/dashboard/deposits/${booking.id}$`));
  await expect(owner.getByRole("definition").filter({ hasText: "고객 입금 알림" })).toBeVisible();
  await expectAgreedDeposit(owner);
  const approve = owner.locator("details").filter({ has: owner.locator("summary", { hasText: "입금 확인" }) });
  await approve.locator("summary").click();
  await expect(approve.getByLabel("실제 입금액 (원)")).toHaveValue("5000");
  await approve.getByRole("checkbox", { name: /은행 입금 내역을 직접 확인했습니다/ }).check();
  await approve.getByRole("button", { name: "입금 확인 저장" }).click();
  await expect(owner.getByText("저장했어요.")).toBeVisible();
  await expect(owner.getByText("입금 확인 · 예약 확정")).toBeVisible();
  await expectAgreedDeposit(owner);

  const approved = await bookingById(booking.id);
  expect(approved).toMatchObject({ status: "confirmed", deposit_status: "verified" });
  expect(await eventTypes(booking.id)).toContain("deposit_verified");
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "15:00", 3));

  // 같은 확인 링크가 확정으로 바뀐다. 같은 주소의 hash 이동은 재조회하지 않으므로 새로고침한다.
  expect(page.url()).toBe(confirmationUrl);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "예약 확정" })).toBeVisible();
  await expect(page.getByText("입금 안내")).toHaveCount(0);
});

test("E2E-08 · 사업자 예약 변경과 취소 (OWN-02·OWN-04 일부)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const page = await open();
  const { customer } = await bookAsCustomer(page, tenantA, { service: tenantA.free, day, time: "10:00" });
  const booking = await bookingOf(tenantA, customer.name);

  const owner = await open(tenantA.cookies);
  await owner.goto(`/dashboard/schedule/${booking.id}`);

  // 시간 변경: 새 시간만 점유하고 이전 시간은 풀린다. 예약은 같은 건이며 이력이 남는다.
  const move = owner.locator("details").filter({ has: owner.locator("summary", { hasText: "시간 변경" }) });
  await move.locator("summary").click();
  await move.getByLabel("새 시작 (서울 시간)").fill(`${day}T14:00`);
  await move.getByRole("button", { name: "시간 변경", exact: true }).click();
  await expect(owner.getByText("저장했어요.")).toBeVisible();

  const moved = await bookingById(booking.id);
  expect(moved.status).toBe("confirmed");
  expect(moved.revision).toBe(booking.revision + 1);
  expect(Date.parse(moved.starts_at)).toBe(seoulMs(day, "14:00"));
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "14:00", 3));
  expect(await eventTypes(booking.id)).toEqual(["created", "rescheduled"]);
  await page.reload();
  await expect(page.getByText("2:00")).toBeVisible();

  // 취소: 사유가 필요하고, 취소 뒤 점유는 0이며 고객 링크는 취소를 보여준다.
  await owner.reload();
  const cancel = owner.locator("details").filter({ has: owner.locator("summary", { hasText: "예약 취소" }) });
  await cancel.locator("summary").click();
  await cancel.getByLabel("취소 사유").fill("E2E 사업자 사정");
  await cancel.getByRole("button", { name: "예약 취소", exact: true }).click();
  await expect(owner.getByText("저장했어요.")).toBeVisible();
  await expect(owner.getByText("E2E 사업자 사정")).toBeVisible();

  const cancelled = await bookingById(booking.id);
  expect(cancelled.status).toBe("cancelled");
  expect(cancelled.revision).toBe(moved.revision + 1);
  expect(await slotsOf(booking.id)).toEqual([]);
  expect(await eventTypes(booking.id)).toEqual(["created", "rescheduled", "cancelled"]);
  // 취소된 예약에는 변경·취소 조작이 더는 나오지 않는다.
  await expect(owner.locator("summary", { hasText: "예약 취소" })).toHaveCount(0);
  await expect(owner.locator("summary", { hasText: "시간 변경" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "예약 취소" })).toBeVisible();
});

test("E2E-22 · 예약 상세에서 완료와 노쇼 정정 (OWN-08)", async ({ open, tenantA, tenantB }) => {
  const bookingId = await seedBooking(tenantA, {
    service: tenantA.free, day: tenantA.claimDay(), time: "10:00", name: "E2E 정정 고객",
  });
  const path = `/dashboard/schedule/${bookingId}`;
  const owner = await open(tenantA.cookies);
  await owner.goto(path);
  await expect(owner.locator("summary").filter({ hasText: /로 정정/ })).toHaveCount(0);

  // Move only this run's fixture into the past. The actual initial completion is recorded in the UI.
  if (!isUuid(bookingId) || !isUuid(tenantA.shopId) || !/^[a-f0-9]{8}$/.test(runId)) {
    throw new Error("정정 예약 시험 데이터의 식별자가 잘못됐어요.");
  }
  const past = workerTestDb(runId).psql(`
    begin;
    with fixture as (
      select b.id,b.shop_id,b.starts_at - timestamptz '2026-01-05 10:00+09' as shift
      from public.bookings b join public.shops s on s.id=b.shop_id
      where b.id='${bookingId}' and s.id='${tenantA.shopId}' and s.slug like 'e2e-${runId}-%'
        and b.status='confirmed' and b.deposit_status='not_required'
    ), moved as (
      update public.bookings b set starts_at=b.starts_at-f.shift,
        ends_at=b.ends_at-f.shift,occupied_until=b.occupied_until-f.shift
      from fixture f where b.shop_id=f.shop_id and b.id=f.id returning b.id
    )
    update public.occupied_slots o set slot_start=o.slot_start-f.shift
    from fixture f join moved m on m.id=f.id where o.shop_id=f.shop_id and o.booking_id=f.id;
    commit;
  `);
  expect(past.status, "현재 실행에 속한 예약을 과거 시각으로 이동").toBe(0);
  expect(past.stdout.trim().endsWith("UPDATE 3\nCOMMIT")).toBe(true);
  await owner.reload();
  await owner.locator("summary").getByText("시술 완료로 기록", { exact: true }).click();
  await owner.getByRole("button", { name: "시술 완료로 기록" }).click();
  await expect(owner.locator("dd").filter({ hasText: /^완료$/ })).toBeVisible();
  const before = await bookingById(bookingId);
  const slots = await slotsOf(bookingId);
  expect(slots).toEqual(slotRun("2026-01-05", "10:00", 3));

  const stale = await open(tenantA.cookies);
  await stale.goto(path);
  const label = "노쇼로 정정";
  for (const page of [owner, stale]) await page.locator("summary").getByText(label, { exact: true }).click();
  await owner.getByRole("button", { name: label }).click();
  await expect(owner.getByLabel("정정 사유")).toBeFocused();
  await owner.getByLabel("정정 사유").fill("   ");
  await owner.getByRole("button", { name: label }).click();
  await expect(alertWith(owner, "정정 사유를 1~200자로 입력해 주세요.")).toBeVisible();
  await owner.getByLabel("정정 사유").fill("방문 기록을 다시 확인함");
  await owner.getByRole("button", { name: label }).click();
  await expect(owner.locator("dd").filter({ hasText: /^노쇼$/ })).toBeVisible();
  await expect(owner.getByText("상태 정정 · 완료 → 노쇼", { exact: true })).toBeVisible();
  await expect(owner.getByText("방문 기록을 다시 확인함", { exact: true })).toBeVisible();

  await stale.getByLabel("정정 사유").fill("오래된 화면에서 정정");
  await stale.getByRole("button", { name: label }).click();
  await expect(alertWith(stale, "예약 또는 설정이 변경됐어요.")).toBeVisible();
  expect((await bookingById(bookingId)).revision).toBe(before.revision + 1);

  const otherOwner = await open(tenantB.cookies);
  expect((await otherOwner.goto(path))?.status()).toBe(404);
  await expect(otherOwner.getByText("방문 기록을 다시 확인함")).toHaveCount(0);

  await owner.locator("summary").getByText("완료로 정정", { exact: true }).click();
  await owner.getByLabel("정정 사유").fill("출석 기록 확인 후 복원");
  await owner.getByRole("button", { name: "완료로 정정" }).click();
  await expect(owner.locator("dd").filter({ hasText: /^완료$/ })).toBeVisible();
  await expect(owner.getByText("상태 정정 · 노쇼 → 완료", { exact: true })).toBeVisible();
  await expect(owner.getByText("상태 정정 · 완료 → 노쇼", { exact: true })).toBeVisible();
  await expect(owner.getByText("시술 완료", { exact: true })).toBeVisible();
  await expect(owner.locator("summary").filter({ hasText: /시간 변경|예약 취소/ })).toHaveCount(0);
  expect(await bookingById(bookingId)).toEqual({ ...before, revision: before.revision + 2 });
  expect(await slotsOf(bookingId)).toEqual(slots);
  expect(await eventTypes(bookingId)).toEqual(["created", "completed", "corrected_to_no_show", "corrected_to_completed"]);
});

test("E2E-09 · 취소 후 해당 시간 재예약 (DATA-03 일부)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const otherDay = tenantA.claimDay();
  const first = await open();
  const { customer, confirmationUrl } = await bookAsCustomer(first, tenantA, { service: tenantA.free, day, time: "11:00" });
  const original = await bookingOf(tenantA, customer.name);

  // 점유 중에는 다른 고객에게 그 시간이 보이지 않는다.
  const second = await open();
  await openBooking(second, tenantA);
  await pickDay(second, day);
  await expect(second.getByRole("button", { name: "09:00", exact: true })).toBeVisible();
  await expect(second.getByRole("button", { name: "11:00", exact: true })).toHaveCount(0);

  // 사업자가 취소하면 같은 시간이 다시 열린다.
  const cancel = await tenantA.client.rpc("r6_change", {
    p_shop: tenantA.shopId, p_booking: original.id, p_revision: original.revision, p_operation: "cancel",
    p_start: null, p_reason: "E2E 재예약 준비", p_key: randomUUID(),
  });
  expect(cancel.error).toBeNull();
  await pickDay(second, otherDay);
  await pickDay(second, day);
  const slot = second.getByRole("button", { name: "11:00", exact: true });
  await expect(slot).toBeVisible();

  // 새 고객이 같은 시간에 예약하면 새 예약이 점유하고 옛 예약은 취소로 남는다.
  const replacement = fakeCustomer();
  await slot.click();
  await second.getByRole("button", { name: "예약자 정보 입력" }).click();
  await fillCustomer(second, replacement);
  await submitButton(second, tenantA.free).click();
  await second.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(second).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
  await expect(second.getByRole("heading", { level: 1, name: "예약 확정" })).toBeVisible();

  const renewed = await bookingOf(tenantA, replacement.name);
  expect(renewed.id).not.toBe(original.id);
  expect(renewed.status).toBe("confirmed");
  expect(await slotsOf(renewed.id)).toEqual(slotRun(day, "11:00", 3));
  expect(await slotsOf(original.id)).toEqual([]);
  expect((await bookingById(original.id)).status).toBe("cancelled");
  expect(await eventTypes(original.id)).toEqual(["created", "cancelled"]);

  // 옛 확인 링크는 옛 예약의 취소만 보여주고 새 고객 정보를 드러내지 않는다.
  expect(first.url()).toBe(confirmationUrl);
  await first.reload();
  await expect(first.getByRole("heading", { level: 1, name: "예약 취소" })).toBeVisible();
  await expect(first.getByText(`끝 ${replacement.phone.slice(-4)}자리`)).toHaveCount(0);
});

test("E2E-10 · 중복 예약 거절 (WEB-06 일부)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const late = fakeCustomer();
  const winner = fakeCustomer();

  // 두 고객이 같은 시간을 고른 상태로 열어 둔다.
  const lateBrowser = await open();
  await openBooking(lateBrowser, tenantA);
  await pickSlot(lateBrowser, { service: tenantA.free, day, time: "10:00" });
  await fillCustomer(lateBrowser, late);

  const winnerBrowser = await open();
  await bookAsCustomer(winnerBrowser, tenantA, { service: tenantA.free, day, time: "10:00", customer: winner });
  const winnerBooking = await bookingOf(tenantA, winner.name);

  // 늦은 고객은 거절되고 입력은 유지되며, 새 예약은 만들어지지 않는다.
  await submitButton(lateBrowser, tenantA.free).click();
  await lateBrowser.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(alertWith(lateBrowser, "선택한 시간은 예약할 수 없어요.")).toBeVisible();
  await expect(lateBrowser).toHaveURL(new RegExp(`/book/${tenantA.slug}$`));
  await expect(lateBrowser.getByLabel("이름", { exact: true })).toHaveValue(late.name);
  await expect(lateBrowser.getByLabel("휴대전화 번호", { exact: true })).toHaveValue(late.phone);
  expect((await bookingsOf(tenantA.shopId)).filter((row) => row.customer_name === late.name)).toHaveLength(0);
  expect(await lateBrowser.evaluate((key) => sessionStorage.getItem(key), pendingKey(tenantA.slug))).toBeNull();
  await expect(lateBrowser.getByRole("button", { name: "10:00", exact: true })).toHaveCount(0);
  await expect(submitButton(lateBrowser, tenantA.free)).toBeDisabled();

  // 다른 시간을 다시 고르면 같은 입력으로 예약된다. 승자의 점유는 바뀌지 않는다.
  // 조건이 그대로이므로 고객이 직접 체크한 동의도 유지된다. 다시 체크하지 않고 제출한다.
  await lateBrowser.getByRole("button", { name: "11:00", exact: true }).click();
  await expect(lateBrowser.getByRole("checkbox", { name: /예약 조건을 확인했으며/ })).toBeChecked();
  await expect(lateBrowser.getByLabel("이름", { exact: true })).toHaveValue(late.name);
  await submitButton(lateBrowser, tenantA.free).click();
  await lateBrowser.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(lateBrowser).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
  const lateBooking = await bookingOf(tenantA, late.name);
  expect(await slotsOf(winnerBooking.id)).toEqual(slotRun(day, "10:00", 3));
  expect(await slotsOf(lateBooking.id)).toEqual(slotRun(day, "11:00", 3));
  expect(Date.parse(lateBooking.starts_at)).toBe(seoulMs(day, "11:00"));
});

const consentBox = (page: Page) => page.getByRole("checkbox", { name: /예약 조건을 확인했으며/ });

test("E2E-25 · 동의한 예약 조건이 바뀌면 입력은 유지하고 동의만 다시 받음 (WEB-06)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const customer = fakeCustomer();
  const page = await open();
  const created: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/booking/create")) created.push(request.url());
  });
  await openBooking(page, tenantA);
  await pickSlot(page, { service: tenantA.free, day, time: "10:00" });
  await fillCustomer(page, customer);
  await expect(consentBox(page)).toBeChecked();

  try {
    await setCancellationPolicy(tenantA, "E2E 변경된 취소 안내: 하루 전까지만 취소할 수 있어요.");
    await submitButton(page, tenantA.free).click();
    await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
    await expect(alertWith(page, "시술 또는 예약 조건이 변경됐어요.")).toBeVisible();
    await expect(page.getByText("E2E 변경된 취소 안내")).toBeVisible();
    await expect(page.getByText("예약 조건이 바뀌었어요.")).toBeVisible();
    await expect(page.getByLabel("이름", { exact: true })).toHaveValue(customer.name);
    await expect(page.getByLabel("휴대전화 번호", { exact: true })).toHaveValue(customer.phone);
    await expect(consentBox(page)).not.toBeChecked();
    expect((await bookingsOf(tenantA.shopId)).filter((row) => row.customer_name === customer.name)).toHaveLength(0);

    // 바뀐 조건을 확인하고 직접 다시 체크해야 제출된다. 체크 없이 시간만 다시 골라서는 요청이 가지 않는다.
    await page.getByRole("button", { name: "10:00", exact: true }).click();
    await submitButton(page, tenantA.free).click();
    expect(await page.locator("form").evaluate((form: HTMLFormElement) => form.checkValidity())).toBe(false);
    expect(created).toHaveLength(1);
    await consentBox(page).check();
    await expect(page.getByText("예약 조건이 바뀌었어요.")).toHaveCount(0);
    await submitButton(page, tenantA.free).click();
    await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
    await expect(page).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
  } finally {
    await setCancellationPolicy(tenantA);
  }
  const booking = await bookingOf(tenantA, customer.name);
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "10:00", 3));
  expect(created).toHaveLength(2);
});

for (const reload of [false, true]) {
  test(`E2E-26 · 네트워크 오류 뒤 시간 충돌에도 입력과 동의 유지${reload ? " (새로고침 포함)" : ""} (WEB-06·NET-01)`, async ({ open, tenantA }) => {
    const day = tenantA.claimDay();
    const late = fakeCustomer();
    const page = await open();
    let reachServer = false;
    await page.route("**/api/booking/create", async (route) => {
      if (reachServer) await route.continue();
      else await route.abort("failed");
    });
    await openBooking(page, tenantA);
    await pickSlot(page, { service: tenantA.paid, day, time: "10:00" });
    await fillCustomer(page, late);
    await submitButton(page, tenantA.paid).click();
    await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
    await expect(alertWith(page, "예약이 됐는지 아직 확인하지 못했어요.")).toBeVisible();

    const winnerBrowser = await open();
    await bookAsCustomer(winnerBrowser, tenantA, { service: tenantA.paid, day, time: "10:00" });
    if (reload) {
      await page.reload();
      await expect(page.getByRole("heading", { level: 2, name: "예약 신청 내역 확인" })).toBeVisible();
    }

    reachServer = true;
    await page.getByRole("button", { name: "예약 신청 다시 확인" }).click();
    await expect(alertWith(page, "선택한 시간은 예약할 수 없어요.")).toBeVisible();
    expect((await bookingsOf(tenantA.shopId)).filter((row) => row.customer_name === late.name)).toHaveLength(0);
    await expect(page.getByLabel("이름", { exact: true })).toHaveValue(late.name);
    await expect(page.getByLabel("휴대전화 번호", { exact: true })).toHaveValue(late.phone);
    await expect(page.getByRole("region", { name: "시술 선택" }).locator('button[aria-pressed="true"]')).toHaveAttribute("value", tenantA.paid.id);
    await expect(consentBox(page)).toBeChecked();

    await page.getByRole("button", { name: "11:00", exact: true }).click();
    await submitButton(page, tenantA.paid).click();
    await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
    await expect(page).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
    expect(await slotsOf((await bookingOf(tenantA, late.name)).id)).toEqual(slotRun(day, "11:00", 3));
  });
}

test("E2E-27 · 예약을 마친 뒤 새 예약과 다른 시술에는 이전 동의를 적용하지 않음 (WEB-06)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const page = await open();
  await bookAsCustomer(page, tenantA, { service: tenantA.free, day, time: "10:00" });

  await openBooking(page, tenantA);
  await pickSlot(page, { service: tenantA.free, day, time: "11:00" });
  await expect(page.getByLabel("이름", { exact: true })).toHaveValue("");
  await expect(consentBox(page)).not.toBeChecked();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), pendingKey(tenantA.slug))).toBeNull();

  // 같은 화면에서 시술을 바꾸면 다른 조건이므로 다시 동의해야 한다.
  await fillCustomer(page, fakeCustomer());
  await expect(consentBox(page)).toBeChecked();
  await pickSlot(page, { service: tenantA.paid, day, time: "11:00" });
  await expect(consentBox(page)).not.toBeChecked();
  await pickSlot(page, { service: tenantA.free, day, time: "11:00" });
  await expect(consentBox(page)).not.toBeChecked();
});

// P2-03: 응답 유실·미도달 모두 같은 제목·안내·버튼으로 기존 요청을 다시 확인한다.
async function expectRecoveryCopy(page: Page) {
  await expect(page.getByText("앞서 보낸 예약 신청을 다시 확인해요. 아직 접수되지 않았다면 같은 내용으로 예약을 진행해요. 중복으로 예약되지 않아요.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "예약 신청 다시 확인", exact: true })).toBeEnabled();
  await expect(alertWith(page, "‘예약 신청 다시 확인’을 눌러 주세요.")).toBeVisible();
}

test("E2E-11 · 응답 유실 뒤 같은 요청으로 예약 복구 (NET-01)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const customer = fakeCustomer();
  const page = await open();
  const bodies: string[] = [];
  const headers: (string | undefined)[] = [];
  const created: boolean[] = [];
  let mode: "drop" | "missing" | "pass" = "drop";
  await page.route("**/api/booking/create", async (route) => {
    const request = route.request();
    bodies.push(request.postData() ?? "");
    headers.push(request.headers().authorization);
    if (mode === "missing") {
      await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "r5_missing", message: "예약 정보를 찾을 수 없어요." }) });
      return;
    }
    const response = await route.fetch();
    created.push((await response.json()).created);
    if (mode === "drop") await route.abort("connectionreset");
    else await route.fulfill({ response });
  });

  await openBooking(page, tenantA);
  await pickSlot(page, { service: tenantA.free, day, time: "10:00" });
  await fillCustomer(page, customer);

  // 서버에는 저장됐지만 응답이 끊겼다. 성공으로 표시하지 않고 같은 요청의 재확인을 요구한다.
  await submitButton(page, tenantA.free).click();
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(alertWith(page, "예약이 됐는지 아직 확인하지 못했어요.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "예약 신청 내역 확인" })).toBeVisible();
  await expectRecoveryCopy(page);
  await expect(page).toHaveURL(new RegExp(`/book/${tenantA.slug}$`));
  const stored = await bookingOf(tenantA, customer.name);
  expect(stored.status).toBe("confirmed");

  // 새로고침해도 진행 기록이 남아 있고, 새 예약 양식이 아니라 재확인 화면으로 돌아온다.
  await page.reload();
  await expect(page.getByRole("heading", { level: 2, name: "예약 신청 내역 확인" })).toBeVisible();
  await expect(submitButton(page, tenantA.free)).toHaveCount(0);

  // 한 번의 404는 미생성의 증거가 아니다. 기록을 지우지 않고 다시 확인할 수 있다.
  mode = "missing";
  await page.getByRole("button", { name: "예약 신청 다시 확인" }).click();
  await expect(alertWith(page, "예약이 됐는지 아직 확인하지 못했어요.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "예약 신청 내역 확인" })).toBeVisible();

  // 다음 정상 응답으로 같은 예약을 복구한다. 새 예약이나 새 키는 만들지 않는다.
  mode = "pass";
  await page.getByRole("button", { name: "예약 신청 다시 확인" }).click();
  await expect(page).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
  await expect(page.getByRole("heading", { level: 1, name: "예약 확정" })).toBeVisible();

  expect(bodies).toHaveLength(3);
  expect(new Set(bodies).size, "세 번 모두 같은 요청 본문(키 포함)").toBe(1);
  expect(new Set(headers).size, "세 번 모두 같은 확인 토큰").toBe(1);
  expect(headers[0]).toBe(`Bearer ${confirmationToken(page)}`);
  expect(created, "저장 / 복구(재시도) 응답의 created").toEqual([true, false]);
  expect((await bookingsOf(tenantA.shopId)).filter((row) => row.customer_name === customer.name)).toHaveLength(1);
  expect(await slotsOf(stored.id)).toEqual(slotRun(day, "10:00", 3));
  expect(await page.evaluate((key) => sessionStorage.getItem(key), pendingKey(tenantA.slug))).toBeNull();
});

test("E2E-12 · 저장 전 단절 뒤 같은 요청으로 한 번만 예약 (NET-01)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const customer = fakeCustomer();
  const page = await open();
  const bodies: string[] = [];
  const created: boolean[] = [];
  let reachServer = false;
  await page.route("**/api/booking/create", async (route) => {
    bodies.push(route.request().postData() ?? "");
    if (!reachServer) {
      await route.abort("failed");
      return;
    }
    const response = await route.fetch();
    created.push((await response.json()).created);
    await route.fulfill({ response });
  });

  await openBooking(page, tenantA);
  await pickSlot(page, { service: tenantA.free, day, time: "10:00" });
  await fillCustomer(page, customer);
  await submitButton(page, tenantA.free).click();
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(alertWith(page, "예약이 됐는지 아직 확인하지 못했어요.")).toBeVisible();
  expect((await bookingsOf(tenantA.shopId)).filter((row) => row.customer_name === customer.name)).toHaveLength(0);
  // 요청이 서버에 닿지 않은 경우에도 같은 안내로 같은 요청을 다시 보낸다.
  await expect(page.getByRole("heading", { level: 2, name: "예약 신청 내역 확인" })).toBeVisible();
  await expectRecoveryCopy(page);

  reachServer = true;
  await page.getByRole("button", { name: "예약 신청 다시 확인" }).click();
  await expect(page).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
  await expect(page.getByRole("heading", { level: 1, name: "예약 확정" })).toBeVisible();

  expect(bodies).toHaveLength(2);
  expect(new Set(bodies).size).toBe(1);
  expect(created).toEqual([true]);
  const booking = await bookingOf(tenantA, customer.name);
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "10:00", 3));
});

test("E2E-15 · 규격 외 HTTP 200 뒤 같은 요청으로 예약 복구 (NET-01)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const customer = fakeCustomer();
  const page = await open();
  const requests: { body: string | null; authorization: string | undefined }[] = [];
  const created: boolean[] = [];
  await page.route("**/api/booking/create", async (route) => {
    const request = route.request();
    requests.push({ body: request.postData(), authorization: request.headers().authorization });
    const response = await route.fetch();
    created.push((await response.json()).created);
    // 첫 요청은 실제 DB에 저장하고 브라우저에 전달하는 성공 본문만 바꾼다.
    if (requests.length === 1) await route.fulfill({ response, json: {} });
    else await route.fulfill({ response });
  });

  await openBooking(page, tenantA);
  await pickSlot(page, { service: tenantA.free, day, time: "10:00" });
  await fillCustomer(page, customer);
  await submitButton(page, tenantA.free).click();
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(alertWith(page, "예약이 됐는지 아직 확인하지 못했어요.")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`/book/${tenantA.slug}`);
  const stored = await bookingOf(tenantA, customer.name);
  expect(stored.status).toBe("confirmed");

  const key = pendingKey(tenantA.slug);
  const pending = await page.evaluate((key) => sessionStorage.getItem(key) ?? "", key);
  expect(pending).not.toBe("");
  const { booking, token } = JSON.parse(pending);
  expect(booking.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(/^[0-9a-f]{64}$/.test(token), "저장된 확인 토큰 형식").toBe(true);
  expect(requests).toHaveLength(1);
  expect(requests[0].body === JSON.stringify(booking), "저장한 원본 예약 본문").toBe(true);
  expect(requests[0].authorization === `Bearer ${token}`, "저장한 원본 확인 토큰").toBe(true);

  await page.reload();
  await expect(page.getByRole("heading", { level: 2, name: "예약 신청 내역 확인" })).toBeVisible();
  await expect(submitButton(page, tenantA.free)).toHaveCount(0);
  const reloadedPending = await page.evaluate((key) => sessionStorage.getItem(key), key);
  expect(reloadedPending === pending, "새로고침 뒤에도 같은 진행 기록").toBe(true);
  await page.getByRole("button", { name: "예약 신청 다시 확인" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "예약 확정" })).toBeVisible();
  const confirmation = new URL(page.url());
  expect(confirmation.pathname).toBe("/booking-confirmation");
  expect(confirmation.hash === `#${token}`, "원본 확인 토큰으로 확인 링크 확보").toBe(true);
  expect(requests).toHaveLength(2);
  expect(requests[1].body === requests[0].body, "같은 본문과 멱등 키로 재시도").toBe(true);
  expect(requests[1].authorization === requests[0].authorization, "같은 확인 토큰으로 재시도").toBe(true);
  expect(created).toEqual([true, false]);
  const recovered = await bookingOf(tenantA, customer.name);
  expect(recovered.id).toBe(stored.id);
  expect(await slotsOf(recovered.id)).toEqual(slotRun(day, "10:00", 3));
  expect(await eventTypes(recovered.id)).toEqual(["created"]);
  expect(await page.evaluate((key) => sessionStorage.getItem(key) === null, key), "확인 후 진행 기록 제거").toBe(true);
});

test("E2E-16 WEB-07 · 고객 취소 확인, 같은 시간 재예약과 옛 화면 중복 취소", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const page = await open();
  const slot = { service: tenantA.free, day, time: "10:00" };
  const { customer, confirmationUrl } = await bookAsCustomer(page, tenantA, slot);
  const booking = await bookingOf(tenantA, customer.name);
  const token = confirmationToken(page);
  const stale = await open();
  await stale.goto(confirmationUrl);
  const start = (tab: Page) => tab.getByRole("button", { name: "예약 취소하기", exact: true });
  const finish = (tab: Page) => tab.getByRole("button", { name: "취소 확정", exact: true });
  await start(stale).click();
  await expect(finish(stale)).toBeVisible();
  const response = await page.request.get("/api/booking/cancel", {
    headers: { Authorization: `Bearer ${token}`, Origin: new URL(confirmationUrl).origin },
  });
  expect(response.status()).toBe(405);
  await start(page).click();
  await page.getByRole("button", { name: "예약 유지" }).click();
  await expect(finish(page)).toHaveCount(0);
  expect(await eventTypes(booking.id)).toEqual(["created"]);
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "10:00", 3));

  await start(page).click();
  const sent = page.waitForRequest("**/api/booking/cancel");
  await finish(page).click();
  const request = await sent;
  expect(request.method()).toBe("POST");
  expect(request.headers().authorization === `Bearer ${token}`).toBe(true);
  expect(request.postData()).toBe("{}");
  await expect(page.getByRole("status")).toContainText("예약을 취소했어요.");
  await expect(page.getByRole("heading", { level: 1, name: "예약 취소" })).toBeVisible();
  await expect(start(page)).toHaveCount(0);
  expect(await slotsOf(booking.id)).toEqual([]);

  const replacement = await bookAsCustomer(await open(), tenantA, slot);
  const other = await bookingOf(tenantA, replacement.customer.name);
  await finish(stale).click();
  await expect(stale.getByRole("status")).toContainText("이미 취소된 예약이에요.");
  expect(await slotsOf(other.id)).toEqual(slotRun(day, "10:00", 3));
  expect(await eventTypes(other.id)).toEqual(["created"]);
  expect(await eventTypes(booking.id)).toEqual(["created", "cancelled"]);
  const owner = await open(tenantA.cookies);
  await owner.goto("/dashboard/notifications");
  await expect(owner.locator(`a[href="/dashboard/schedule/${booking.id}"]`, { hasText: "고객 예약 취소" })).toHaveCount(1);
});

test("E2E-17 WEB-07 · 마감된 확정 예약은 문의 안내, 잘못된 링크·직접 POST는 변경 없음, 반복 요청은 그 링크만 제한", async ({ open }, testInfo) => {
  const shop = await createTenant(`closed${testInfo.workerIndex}`, 5760);
  const page = await open();
  const { customer, token } = await bookAsCustomer(page, shop, { service: shop.free, day: shop.claimDay(), time: "10:00" });
  await expect(page.getByRole("status")).toContainText("샵에 문의해 주세요.");
  await expect(page.getByRole("button", { name: "예약 취소하기" })).toHaveCount(0);
  const origin = new URL(page.url()).origin;
  const cancel = (credential: string, ip = "203.0.113.1") => page.request.post("/api/booking/cancel", {
    headers: { Authorization: `Bearer ${credential}`, Origin: origin, "X-Forwarded-For": ip, "CF-Connecting-IP": ip }, data: {},
  });
  expect((await cancel("0".repeat(64))).status()).toBe(404);
  const closed = await cancel(token);
  expect((await closed.json()).cancelResult).toBe("closed");
  const booking = await bookingOf(shop, customer.name);
  expect(booking.status).toBe("confirmed");
  expect(await slotsOf(booking.id)).toHaveLength(3);
  expect(await eventTypes(booking.id)).toEqual(["created"]);

  // No trusted IP header here. At most 6 a minute pass, so 20 cannot all pass even across a minute change.
  const other = await bookAsCustomer(await open(), shop, { service: shop.free, day: shop.claimDay(), time: "10:00" });
  const burst = await Promise.all(Array.from({ length: 20 }, (_, i) => cancel(token, `203.0.113.${i + 1}`)));
  const statuses = burst.map((response) => response.status());
  expect(statuses.filter((status) => status === 429).length, "위조한 IP로 우회되지 않음").toBeGreaterThanOrEqual(8);
  expect(statuses.every((status) => status === 200 || status === 429)).toBe(true);
  expect((await cancel(other.token)).status(), "다른 고객의 취소 요청은 허용").toBe(200);
});

test("E2E-23 · 과입금과 수동 환불을 예약금과 구분해 표시 (PAY-09~11)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const page = await open();
  const { customer } = await bookAsCustomer(page, tenantA, { service: tenantA.paid, day, time: "10:00" });
  const booking = await bookingOf(tenantA, customer.name);
  const owner = await open(tenantA.cookies);
  const detailPath = `/dashboard/deposits/${booking.id}`;
  await owner.goto(detailPath);
  await expectAgreedDeposit(owner);

  const detailValue = (label: string) => owner.locator("dl > div")
    .filter({ has: owner.getByText(label, { exact: true }) }).locator("dd");
  const history = (label: string) => owner.getByRole("listitem").filter({ has: owner.getByText(label, { exact: true }) });
  const operation = async (label: string) => {
    const summary = owner.locator("summary").and(owner.getByText(label, { exact: true }));
    await summary.click();
    return owner.locator("details").filter({ has: summary });
  };

  const confirm = await operation("입금 확인");
  await confirm.getByLabel("실제 입금액 (원)").fill("6000");
  await confirm.getByLabel("처리 사유").fill("먼저 확인한 입금액");
  await confirm.getByRole("checkbox").check();
  await confirm.getByRole("button", { name: "입금 확인 저장" }).click();
  await expectAgreedDeposit(owner);
  await expect(detailValue("기록된 입금액")).toHaveText("6,000원 · 차이 기록");
  await expect(detailValue("초과 입금액")).toHaveText("1,000원");
  expect(await bookingById(booking.id)).toMatchObject({ status: "pending_deposit", deposit_status: "awaiting_transfer" });
  expect(await slotsOf(booking.id)).toEqual(slotRun(day, "10:00", 3));

  await page.getByRole("button", { name: "예약 취소하기", exact: true }).click();
  await page.getByRole("button", { name: "취소 확정", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "예약 취소" })).toBeVisible();
  const replacement = await seedBooking(tenantA, { service: tenantA.free, day, time: "10:00", name: "대체 예약" });
  await owner.goto(detailPath);

  await expect(detailValue("입금 상태")).toHaveText("입금 미확인");
  await expectAgreedDeposit(owner);
  await expect(detailValue("환불액을 뺀 입금액")).toHaveCount(0);
  await expect(detailValue("확인된 입금액")).toHaveCount(0);
  const receipt = await operation("종료된 예약의 입금 기록");
  await receipt.getByLabel("실제 입금액 (원)").fill("6500");
  await receipt.getByLabel("처리 사유").fill("은행 내역 다시 확인");
  await receipt.getByRole("checkbox").check();
  await receipt.getByRole("button", { name: "종료된 예약의 입금 기록 저장" }).click();
  await expectAgreedDeposit(owner);
  await expect(detailValue("확인된 입금액")).toHaveText("6,500원");
  await expect(detailValue("초과 입금액")).toHaveText("1,500원");
  await expect(detailValue("추가 확인")).toHaveText("확인 필요");

  const refund = await operation("환불 기록");
  await expect(refund.getByLabel("실제 환불 금액 (원)")).toHaveAttribute("max", "6500");
  await refund.getByLabel("실제 환불 금액 (원)").fill("1500");
  await refund.getByLabel("처리 사유").fill("과입금 차액 환불 완료");
  await refund.getByRole("checkbox", { name: /직접 환불했고/ }).check();
  await refund.getByRole("button", { name: "환불 기록 저장" }).click();

  await expect(detailValue("추가 확인")).toHaveText("처리 기록됨");
  await expectAgreedDeposit(owner);
  await expect(detailValue("확인된 입금액")).toHaveText("6,500원");
  await expect(detailValue("초과 입금액")).toHaveText("1,500원");
  await expect(detailValue("환불액을 뺀 입금액")).toHaveText("5,000원");
  await expect(history("입금액 차이 기록")).toContainText("6,000원");
  await expect(history("종료된 예약의 입금 확인")).toContainText("6,500원");
  await expect(history("기록된 환불액")).toContainText("1,500원");
  expect(await bookingById(booking.id)).toMatchObject({ status: "cancelled", deposit_status: "verified", money_followup_status: "resolved_recorded" });
  expect(await slotsOf(booking.id)).toEqual([]);
  expect(await slotsOf(replacement)).toEqual(slotRun(day, "10:00", 3));
});
