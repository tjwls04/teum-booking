import type { Page, Request, Response } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { seedBooking } from "./support/tenant";
import { bookAsCustomer, bookingOf, fakeCustomer } from "./support/ui";

const dataPath = "/dashboard/schedule/data";
const isRefresh = (item: Request | Response) => new URL(item.url()).pathname === dataPath;

async function openSchedule(page: Page, url: string) {
  await page.clock.install();
  const first = page.waitForResponse(isRefresh);
  await page.goto(url);
  const response = await first;
  expect(response.status()).toBe(200);
  await response.finished();
}

async function showTab(page: Page, hidden: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

test("E2E-19 · 열린 주간 일정에 생성·이동·취소 반영 (NET-03)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const owner = await open(tenantA.cookies);
  const url = `/dashboard/schedule?date=${day}&view=week&status=confirmed`;
  await openSchedule(owner, url);
  const dateInput = owner.getByLabel("기준 날짜");
  const statusInput = owner.getByLabel("예약 상태");
  const cancelled = owner.locator("dt").filter({ hasText: /^취소$/ }).locator("..").locator("dd");
  const previousCancelledCount = Number(await cancelled.textContent());
  const draftDay = tenantA.claimDay();
  await expect(dateInput).toHaveValue(day);
  await expect(statusInput).toHaveValue("confirmed");
  await dateInput.fill(draftDay);
  await statusInput.selectOption("pending_deposit");

  const customerPage = await open();
  const { customer } = await bookAsCustomer(customerPage, tenantA, { service: tenantA.free, day, time: "10:00" });
  const row = owner.getByRole("listitem").filter({ hasText: customer.name });
  await owner.clock.fastForward(30_000);
  await expect(row).toContainText("10:00");

  const booking = await bookingOf(tenantA, customer.name);
  const editor = await open(tenantA.cookies);
  await editor.goto(`/dashboard/schedule/${booking.id}`);
  const move = editor.locator("details").filter({ has: editor.locator("summary", { hasText: "시간 변경" }) });
  await move.locator("summary").click();
  await move.getByLabel("새 시작 (서울 시간)").fill(`${day}T14:00`);
  await move.getByRole("button", { name: "시간 변경", exact: true }).click();
  await expect(editor.getByText("저장했어요.")).toBeVisible();
  await owner.clock.fastForward(30_000);
  await expect(row).toContainText("2:00");

  await customerPage.getByRole("button", { name: "예약 취소하기", exact: true }).click();
  await customerPage.getByRole("button", { name: "취소 확정", exact: true }).click();
  await expect(customerPage.getByRole("heading", { level: 1, name: "예약 취소" })).toBeVisible();
  await owner.clock.fastForward(30_000);
  await expect(row).toHaveCount(0);
  await expect(cancelled).toHaveText(String(previousCancelledCount + 1));
  await expect(owner).toHaveURL(url);
  await expect(owner.getByRole("link", { name: "주간", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(dateInput).toHaveValue(draftDay);
  await expect(statusInput).toHaveValue("pending_deposit");
});

test("E2E-20 · 갱신 오류·재시도·탭 복귀와 입력값 유지 (NET-03)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const owner = await open(tenantA.cookies);
  const url = `/dashboard/schedule?date=${day}`;
  await openSchedule(owner, url);
  await expect(owner.getByText("일정이 없어요.")).toBeVisible();

  const draftDay = tenantA.claimDay();
  const dateInput = owner.getByLabel("기준 날짜");
  await dateInput.fill(draftDay);
  await owner.route(`**${dataPath}?*`, (route) => route.abort("internetdisconnected"));
  await owner.clock.fastForward(30_000);
  const error = owner.getByRole("alert").filter({ hasText: "일정을 갱신하지 못했어요." });
  await expect(error).toBeVisible();
  await expect(dateInput).toHaveValue(draftDay);

  const first = fakeCustomer().name;
  await seedBooking(tenantA, { service: tenantA.free, day, time: "10:00", name: first });
  await owner.unroute(`**${dataPath}?*`);
  await owner.getByRole("button", { name: "다시 시도" }).click();
  await expect(owner.getByRole("link", { name: new RegExp(first) })).toBeVisible();
  await expect(error).toHaveCount(0);
  await expect(dateInput).toHaveValue(draftDay);

  let refreshes = 0;
  owner.on("request", (request) => { if (isRefresh(request)) refreshes += 1; });
  await showTab(owner, true);
  await owner.clock.fastForward(90_000);
  expect(refreshes).toBe(0);
  const second = fakeCustomer().name;
  await seedBooking(tenantA, { service: tenantA.free, day, time: "14:00", name: second });
  await showTab(owner, false);
  await expect(owner.getByRole("link", { name: new RegExp(second) })).toBeVisible();
  await expect(dateInput).toHaveValue(draftDay);

  await owner.getByRole("link", { name: "수동 예약 등록" }).click();
  const nameInput = owner.getByLabel("고객 이름");
  await nameInput.fill("작성 중인 예약");
  const before = refreshes;
  const third = fakeCustomer().name;
  await seedBooking(tenantA, { service: tenantA.free, day, time: "15:00", name: third });
  await owner.clock.fastForward(60_000);
  expect(refreshes).toBe(before);
  await expect(nameInput).toHaveValue("작성 중인 예약");
  await owner.goBack();
  await expect(owner.getByRole("link", { name: new RegExp(third) })).toBeVisible();
});

test("E2E-21 · 갱신 경로의 샵 격리와 로그아웃 후 중단 (NET-03·ACL-03)", async ({ open, tenantA, tenantB }) => {
  const day = tenantA.claimDay();
  const aName = fakeCustomer().name;
  const bName = fakeCustomer().name;
  await seedBooking(tenantA, { service: tenantA.free, day, time: "10:00", name: aName });
  await seedBooking(tenantB, { service: tenantB.free, day, time: "10:00", name: bName });
  const ownerA = await open(tenantA.cookies);
  const ownerB = await open(tenantB.cookies);
  const guest = await open();
  const getData = (page: Page, shop: string) => page.request.get(`${dataPath}?date=${day}&view=day&shop=${shop}`);
  for (const [owner, ownShop, otherShop, ownName, otherName] of [
    [ownerA, tenantA.shopId, tenantB.shopId, aName, bName],
    [ownerB, tenantB.shopId, tenantA.shopId, bName, aName],
  ] as const) {
    const own = await getData(owner, ownShop);
    expect(own.status()).toBe(200);
    expect(own.headers()["cache-control"]).toBe("private, no-store");
    const text = await own.text();
    expect(text.includes(ownName) && !text.includes(otherName)).toBe(true);
    const other = await getData(owner, otherShop);
    expect(other.status()).toBe(403);
    expect(await other.text()).toBe("");
  }
  const noSession = await getData(guest, tenantA.shopId);
  expect(noSession.status()).toBe(401);
  expect(await noSession.text()).toBe("");

  await openSchedule(ownerA, `/dashboard/schedule?date=${day}`);
  const ownerARow = ownerA.getByRole("link", { name: new RegExp(aName) });
  await expect(ownerARow).toBeVisible();
  await ownerA.context().clearCookies();
  await ownerA.clock.fastForward(30_000);
  await expect(ownerA.getByRole("alert").filter({ hasText: "다시 로그인해 주세요." })).toBeVisible();
  await expect(ownerARow).toHaveCount(0);

  await openSchedule(ownerB, `/dashboard/schedule?date=${day}`);
  await ownerB.getByRole("button", { name: "로그아웃" }).click();
  await expect(ownerB).toHaveURL(/\/auth\/login\?notice=signed-out$/);
  const checked: Request[] = [];
  for (const owner of [ownerA, ownerB]) {
    owner.on("request", (request) => { if (isRefresh(request)) checked.push(request); });
    await owner.clock.fastForward(90_000);
    await owner.evaluate(() => window.dispatchEvent(new Event("focus")));
  }
  expect(checked).toHaveLength(0);
});
