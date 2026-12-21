import { randomBytes } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { type BookingRow, bookingsOf, type Service, type Tenant } from "./tenant";

/** 가짜 고객. 이름은 테스트마다 달라 예약을 이름으로 찾을 수 있다. */
export function fakeCustomer() {
  const tag = randomBytes(3).toString("hex");
  const digits = String(randomBytes(4).readUInt32BE() % 100_000_000).padStart(8, "0");
  return { name: `E2E 고객 ${tag}`, phone: `010${digits}` };
}

export async function openBooking(page: Page, tenant: Tenant) {
  await page.goto(`/book/${tenant.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: tenant.shopName })).toBeVisible();
}

export async function pickDay(page: Page, day: string) {
  const first = await page.locator("[data-date]").first().getAttribute("data-date");
  if (!first) throw new Error("방문 날짜를 찾을 수 없어요.");
  const weeks = Math.floor((Date.parse(day) - Date.parse(first)) / (7 * 86400000));
  for (let i = 0; i < Math.abs(weeks); i++) {
    await page.getByRole("button", { name: weeks > 0 ? "다음 7일" : "이전 7일" }).click();
  }
  const date = page.locator(`button[data-date="${day}"]`);
  await date.click();
  await expect(date).toHaveAttribute("aria-pressed", "true");
}

export async function pickSlot(page: Page, options: { service: Service; day: string; time: string }) {
  const edit = page.getByRole("button", { name: "시술·일정 변경" });
  if (await edit.isVisible()) await edit.click();
  const item = page.locator(`button[value="${options.service.id}"]`);
  await item.click();
  await expect(item).toHaveAttribute("aria-pressed", "true");
  await pickDay(page, options.day);
  await page.getByRole("button", { name: options.time, exact: true }).click();
  await expect(page.getByRole("button", { name: options.time, exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "예약자 정보 입력" }).click();
  await expect(page.getByLabel("이름", { exact: true })).toBeVisible();
}

export async function fillCustomer(page: Page, customer: { name: string; phone: string }) {
  await page.getByLabel("이름", { exact: true }).fill(customer.name);
  await page.getByLabel("휴대전화 번호", { exact: true }).fill(customer.phone);
  await page.getByRole("checkbox", { name: /예약 조건을 확인했으며/ }).check();
}

export function submitButton(page: Page, service: Service) {
  return page.getByRole("button", { name: service.deposit > 0 ? "예약 신청하기" : "예약하기", exact: true });
}

export function confirmationToken(page: Page) {
  const token = new URL(page.url()).hash.slice(1);
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  return token;
}

/** 고객이 링크로 들어와 예약을 끝까지 진행한다. 예약 확인 화면에서 끝난다. */
export async function bookAsCustomer(
  page: Page,
  tenant: Tenant,
  options: { service: Service; day: string; time: string; customer?: { name: string; phone: string } },
) {
  const customer = options.customer ?? fakeCustomer();
  await openBooking(page, tenant);
  await pickSlot(page, options);
  await fillCustomer(page, customer);
  await submitButton(page, options.service).click();
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(page).toHaveURL(/\/booking-confirmation#[0-9a-f]{64}$/);
  return { customer, confirmationUrl: page.url(), token: confirmationToken(page) };
}

export async function bookingOf(tenant: Tenant, customerName: string): Promise<BookingRow> {
  const rows = (await bookingsOf(tenant.shopId)).filter((row) => row.customer_name === customerName);
  expect(rows, "고객 이름으로 찾은 예약").toHaveLength(1);
  return rows[0];
}

/** 서울 시각 "YYYY-MM-DD", "HH:MM"의 ms 값 */
export function seoulMs(day: string, time: string) {
  return Date.parse(`${day}T${time}:00+09:00`);
}

/** 15분 간격 슬롯 개수만큼의 시작 시각(ms) */
export function slotRun(day: string, time: string, count: number) {
  const start = seoulMs(day, time);
  return Array.from({ length: count }, (_, index) => start + index * 15 * 60_000);
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "가로 넘침(px)").toBeLessThanOrEqual(0);
}
