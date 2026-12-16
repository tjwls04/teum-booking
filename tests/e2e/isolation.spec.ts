import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { anon, bookingById, eventTypes, seedBooking, slotsOf } from "./support/tenant";

async function snapshot(id: string) {
  const { status, deposit_status, revision, starts_at } = await bookingById(id);
  return { status, deposit_status, revision, starts_at, events: await eventTypes(id), slots: await slotsOf(id) };
}

/** 이미 열린 상세 화면의 숨은 입력(샵·예약 ID)을 다른 사업자의 값으로 바꿔 제출한다. */
async function forge(scope: ReturnType<Page["locator"]>, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    await scope.locator(`input[name="${name}"]`).evaluate((input: HTMLInputElement, next) => { input.value = next; }, value);
  }
}

test("E2E-03 · 사업자 간 데이터 격리 (ACL-03·ACL-01 일부)", async ({ open, tenantA, tenantB }) => {
  const day = tenantA.claimDay();
  const aName = `E2E A고객 ${randomUUID().slice(0, 6)}`;
  const bName = `E2E B고객 ${randomUUID().slice(0, 6)}`;
  const bDepositName = `E2E B예약금 ${randomUUID().slice(0, 6)}`;
  const aBooking = await seedBooking(tenantA, { service: tenantA.free, day, time: "10:00", name: aName });
  const aPaid = await seedBooking(tenantA, { service: tenantA.paid, day, time: "14:00", name: `E2E A예약금 ${randomUUID().slice(0, 6)}` });
  const bBooking = await seedBooking(tenantB, { service: tenantB.free, day, time: "10:00", name: bName, phone: "01011112222" });
  const bPaid = await seedBooking(tenantB, { service: tenantB.paid, day, time: "14:00", name: bDepositName, phone: "01033334444" });
  const before = { b: await snapshot(bBooking), bPaid: await snapshot(bPaid), a: await snapshot(aBooking) };
  expect(before.bPaid).toMatchObject({ status: "pending_deposit", deposit_status: "awaiting_transfer" });

  const ownerA = await open(tenantA.cookies);
  const ownerB = await open(tenantB.cookies);

  // 같은 날짜의 일정 목록에는 본인 고객만 보인다.
  await ownerA.goto(`/dashboard/schedule?date=${day}`);
  await expect(ownerA.getByRole("link", { name: new RegExp(aName) })).toBeVisible();
  await expect(ownerA.getByText(bName)).toHaveCount(0);
  await expect(ownerA.getByText(bDepositName)).toHaveCount(0);
  await expect(ownerA.getByText(tenantB.shopName)).toHaveCount(0);
  await ownerA.goto("/dashboard/deposits?tab=waiting");
  await expect(ownerA.getByText(bDepositName)).toHaveCount(0);

  // 다른 사업자의 예약 ID를 주소에 직접 넣으면 404이고, 고객 정보가 응답에 없다. A/B를 교대해 확인한다.
  const probes: [Page, string, string, string, string][] = [
    [ownerA, `/dashboard/schedule/${bBooking}`, bName, "01011112222", tenantB.shopName],
    [ownerA, `/dashboard/deposits/${bPaid}`, bDepositName, "01033334444", tenantB.shopName],
    [ownerB, `/dashboard/schedule/${aBooking}`, aName, "01000000000", tenantA.shopName],
    [ownerB, `/dashboard/deposits/${aPaid}`, "E2E A예약금", "01000000000", tenantA.shopName],
  ];
  for (const [page, path, ...secrets] of probes) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    const html = await page.content();
    for (const secret of secrets) expect(html, `${path}에 ${secret} 노출`).not.toContain(secret);
  }

  // 본인 예약 취소 양식의 숨은 값을 B의 값으로 바꿔 보내도 거절되고 B의 데이터는 그대로다.
  await ownerA.goto(`/dashboard/schedule/${aBooking}`);
  const cancel = ownerA.locator("details").filter({ has: ownerA.locator("summary", { hasText: "예약 취소" }) });
  await cancel.locator("summary").click();
  await cancel.getByLabel("취소 사유").fill("E2E 위조 시도");
  for (const values of [
    { shop: tenantB.shopId, booking: bBooking },
    { shop: tenantA.shopId, booking: bBooking },
    { shop: tenantB.shopId, booking: aBooking },
  ]) {
    await forge(cancel, values);
    await cancel.getByRole("button", { name: "예약 취소", exact: true }).click();
    await expect(cancel.getByRole("alert").filter({ hasText: "권한이 없어요" })).toBeVisible();
    await expect(ownerA.getByText("저장했어요.")).toHaveCount(0);
    expect(await snapshot(bBooking)).toEqual(before.b);
    expect(await snapshot(aBooking)).toEqual(before.a);
  }

  // 예약금 확인 양식도 마찬가지다.
  await ownerA.goto(`/dashboard/deposits/${aPaid}`);
  const approve = ownerA.locator("details").filter({ has: ownerA.locator("summary", { hasText: "입금 확인" }) });
  await approve.locator("summary").click();
  await approve.getByRole("checkbox", { name: /직접 확인했습니다/ }).check();
  for (const values of [{ shop: tenantB.shopId, booking: bPaid }, { shop: tenantA.shopId, booking: bPaid }]) {
    await forge(approve, values);
    await approve.getByRole("button", { name: "입금 확인 저장" }).click();
    await expect(approve.getByRole("alert")).toBeVisible();
    await expect(ownerA.getByText("저장했어요.")).toHaveCount(0);
    expect(await snapshot(bPaid)).toEqual(before.bPaid);
  }

  // API 계층에서도 A의 권한으로는 B의 행을 읽거나 바꿀 수 없다. 로그인하지 않은 방문자도 마찬가지다.
  for (const table of ["bookings", "services", "occupied_slots", "blocks", "shop_weekly_periods", "shop_bank_accounts"]) {
    const read = await tenantA.client.from(table).select("shop_id").eq("shop_id", tenantB.shopId);
    expect(read.error, `${table} A→B 읽기 오류`).toBeNull();
    expect(read.data, `${table} A→B 읽기`).toEqual([]);
  }
  const shops = await tenantA.client.from("shops").select("id");
  expect(shops.data).toEqual([{ id: tenantA.shopId }]);
  for (const table of ["shops", "bookings", "services", "occupied_slots"]) {
    const read = await anon.from(table).select("shop_id");
    expect(read.data ?? [], `${table} 익명 읽기`).toEqual([]);
  }
  const detail = await tenantA.client.rpc("r6_detail", { p_shop: tenantB.shopId, p_booking: bBooking });
  expect(detail.error).not.toBeNull();
  expect(detail.data).toBeNull();
  const change = await tenantA.client.rpc("r6_change", {
    p_shop: tenantB.shopId, p_booking: bBooking, p_revision: before.b.revision, p_operation: "cancel",
    p_start: null, p_reason: "E2E 위조", p_key: randomUUID(),
  });
  expect(change.error).not.toBeNull();
  expect(await snapshot(bBooking)).toEqual(before.b);
  expect(await snapshot(bPaid)).toEqual(before.bPaid);
});
