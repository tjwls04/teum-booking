import { expect, type Page, test } from "@playwright/test";
import type { Catalog } from "../../lib/booking/types";

// 화면 전환과 응답 순서를 재현한다. 예약·점유·권한은 기존 실제 DB 테스트에서 별도로 검증한다.
const catalog: Catalog = {
  name: "화면 테스트", today: "2026-12-29", lastDay: "2027-01-06",
  policyRevision: 1, cancellationPolicy: "", depositPolicy: "테스트용 이체 안내",
  depositAccountRevision: "first", reportMinutes: 60, cancellationMinutes: 60,
  services: [{ id: "test", name: "테스트 시술", description: "", price: 30000, deposit: 5000, duration: 30, buffer: 15, revision: 1 }],
};
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openForm(page: Page) {
  await page.route("**/api/booking/catalog", (route) => route.fulfill({ json: catalog }));
  await page.route("**/api/booking/slots", (route) => {
    const { day } = route.request().postDataJSON();
    return route.fulfill({ json: day === "2027-01-01" ? [] : ["11:45", "12:00"].map((time) => `${day}T${time}:00+09:00`) });
  });
  await page.goto("/book/ui-test");
  await expect(button(page, "11:45")).toBeVisible();
}

test("E2E-38 · 고객 예약 · 연말 날짜 범위와 오전·오후, 단계 이동과 입력 유지", async ({ page }) => {
  await openForm(page);
  const next = button(page, "예약자 정보 입력");
  await expect(next).toBeDisabled();
  await expect(button(page, "이전 7일")).toBeDisabled();
  const closed = page.getByRole("button", { name: /2027년 1월 1일.*예약 불가/ });
  await closed.click();
  // 휴무와 만석을 구분할 수 없으므로 "마감"으로 단정하지 않는다.
  await expect(page.locator("button[data-date]").filter({ hasText: "마감" })).toHaveCount(0);
  await expect(page.getByText("이 날짜에 예약 가능한 시간이 없어요.")).toBeVisible();
  await button(page, "다음 7일").click();
  await expect(button(page, "다음 7일")).toBeDisabled();
  await expect(page.locator("button[data-date]")).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "오전" }).locator("..")).toHaveText("오전11:45");
  await expect(page.getByRole("heading", { name: "오후" }).locator("..")).toHaveText("오후12:00");
  await button(page, "12:00").click();
  await next.click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page.locator('[aria-current="step"]')).toContainText("예약 확인");
  const summary = page.getByRole("region", { name: "예약 내용" });
  await expect(summary).toContainText("1월 5일");
  await expect(page.getByText("예약을 신청하면 입금 계좌를 안내해 드려요.")).toBeVisible();
  await expect(page.getByText("예약 신청 후 60분 이내에 예약금을 입금하고 ‘입금 알리기’를 눌러 주세요. 예약 시작 시간이 더 빠르면 시작 전에 두 가지를 모두 마쳐 주세요.")).toBeVisible();
  await expect(page.getByText("샵에서 입금을 확인하면 예약이 확정돼요.")).toBeVisible();
  await expect(summary).toContainText("12:00");
  await expect(summary.locator("dt").allTextContents()).resolves.toEqual(["총 시술 금액", "입금할 예약금"]);
  await expect(summary.locator("dd").allTextContents()).resolves.toEqual(["30,000원", "5,000원"]);
  await expect(page.getByText(/이체 후 잔액|현장 결제액|사업자/)).toHaveCount(0);
  await page.getByLabel("이름", { exact: true }).fill("시험");
  await page.getByLabel("휴대전화 번호", { exact: true }).fill("010-0000-0000");
  await page.getByRole("checkbox").check();
  await button(page, "시술·일정 변경").click();
  await expect(button(page, "12:00")).toHaveAttribute("aria-pressed", "true");
  await button(page, "이전 7일").click();
  await expect(next).toBeDisabled();
  await button(page, "11:45").click();
  await next.click();
  await expect(page.getByLabel("이름", { exact: true })).toHaveValue("시험");
  await expect(page.getByLabel("휴대전화 번호", { exact: true })).toHaveValue("010-0000-0000");
  await expect(page.getByRole("checkbox")).toBeChecked();
});

test("E2E-39 · 모바일 고객 예약 · 하단 요약과 오류, 응답 유실·재동의 복구", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await openForm(page);
  const requests: { body: string | null; authorization: string }[] = [];
  await page.route("**/api/booking/create", async (route) => {
    const req = route.request();
    requests.push({ body: req.postData(), authorization: req.headers().authorization });
    if (requests.length === 1) return route.abort();
    return route.fulfill({ status: 409, json: { code: "r5_revision", message: "예약 조건이 변경됐어요." } });
  });
  await button(page, "12:00").click();
  const next = button(page, "예약자 정보 입력");
  await expect(next).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("complementary", { name: "예약 내용" }).getByText(/12:00/)).toBeInViewport({ ratio: 1 });
  await next.click();
  const phone = page.getByLabel("휴대전화 번호", { exact: true });
  const submit = button(page, "예약 신청하기");
  await expect(submit).not.toBeInViewport();
  const alert = page.getByRole("main").getByRole("alert");
  await page.getByLabel("이름", { exact: true }).fill("시험");
  await phone.fill("12345");
  await page.getByRole("checkbox").check();
  await submit.click();
  await expect(phone).toBeFocused();
  await expect(phone).toHaveAttribute("aria-invalid", "true");
  await expect(phone).toHaveAccessibleDescription(/10~11자리/);
  await expect(alert).toBeInViewport({ ratio: 1 });
  expect(requests).toHaveLength(0);
  await phone.fill("010-0000-0000");
  await expect(alert).toHaveCount(0);
  await submit.click();
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(alert).toContainText("예약이 됐는지 아직 확인하지 못했어요.");
  await page.reload();
  await page.route("**/api/booking/catalog", (route) => route.fulfill({ json: { ...catalog, depositAccountRevision: "changed" } }));
  await button(page, "예약 신청 다시 확인").click();
  await expect(alert).toContainText("예약 조건이 변경됐어요.");
  await expect(alert).toBeInViewport({ ratio: 1 });
  await expect(submit).toBeDisabled();
  await expect(page.getByRole("status").filter({ hasText: "입금 계좌가 바뀌었어요" })).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
  await button(page, "11:45").click();
  await expect(phone).toHaveValue("01000000000");
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await submit.click();
  await expect(page.getByRole("checkbox")).toBeFocused();
  expect(requests).toHaveLength(2);
});

test("E2E-40 · 입금 안내는 알림 대기 중에만 표시하고 취소·만료 뒤에도 이미 입금한 내역 알리기 유지", async ({ page }) => {
  const data = {
    shopName: catalog.name, serviceName: "테스트", startsAt: "2027-01-05T12:00:00+09:00", deposit: 5000,
    price: 30000, depositPolicy: catalog.depositPolicy, phoneLast4: "0000", followup: "none",
  };
  let status = "pending_deposit";
  await page.route("**/api/booking/confirm", (route) => route.fulfill({ json: {
    ...data, status, canReport: status !== "confirmed",
    depositStatus: status === "confirmed" ? "verified" : "awaiting_transfer",
    account: status === "pending_deposit" ? { bank: "시험은행", number: "000", holder: "시험" } : null,
  } }));
  await page.goto(`/booking-confirmation#${"a".repeat(64)}`);
  await expect(page.getByText(catalog.depositPolicy)).toBeVisible();
  for (const [value, title] of [["confirmed", "예약 확정"], ["expired", "예약 만료"], ["cancelled", "예약 취소"]]) {
    status = value;
    await button(page, "예약 상태 다시 확인").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.getByText(catalog.depositPolicy)).toHaveCount(0);
    await expect(button(page, "입금 알리기")).toHaveCount(0);
    await expect(page.getByText("이미 입금하셨다면 아래 버튼을 눌러 주세요.")).toHaveCount(0);
    if (value === "expired") await expect(button(page, "이미 입금한 내역 알리기")).toBeVisible();
    await expect(page.getByText(/시험은행/)).toHaveCount(0);
  }
  await expect(button(page, "이미 입금한 내역 알리기")).toBeVisible();
});

test("E2E-41 · 시간 재조회와 충돌 · 예약 불가와 조회 오류 구분, 같은 조건의 재선택은 동의 유지", async ({ page }) => {
  await openForm(page);
  await page.route("**/api/booking/slots", (route) => route.abort(), { times: 1 });
  await page.locator('[data-date="2026-12-30"]').click();
  await expect(page.locator('[data-date="2026-12-30"]')).toContainText("오류");
  await expect(page.getByText("이 날짜에 예약 가능한 시간이 없어요.")).toHaveCount(0);
  await button(page, "예약 조건 다시 불러오기").click();
  await button(page, "12:00").click();
  await button(page, "예약자 정보 입력").click();
  await page.getByLabel("이름", { exact: true }).fill("시험");
  await page.getByLabel("휴대전화 번호", { exact: true }).fill("01000000000");
  await page.getByRole("checkbox").check();
  await page.route("**/api/booking/slots", (route) => route.fulfill({ json: ["2026-12-30T11:45:00+09:00"] }));
  await page.route("**/api/booking/create", (route) => route.fulfill({
    status: 409, json: { code: "r5_time", message: "선택한 시간은 예약할 수 없어요." },
  }));
  await button(page, "예약 신청하기").click();
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("선택한 시간");
  await expect(button(page, "예약 신청하기")).toBeDisabled();
  await expect(button(page, "11:45")).toBeVisible();
  await expect(button(page, "12:00")).toHaveCount(0);
  await button(page, "11:45").click();
  await expect(page.getByRole("checkbox")).toBeChecked();
  await expect(page.getByLabel("이름", { exact: true })).toHaveValue("시험");
  await expect(button(page, "예약 신청하기")).toBeEnabled();
});

test("E2E-42 · 고객 예약 · 표시된 일주일이 모두 예약 불가여도 다음 주 선택 가능", async ({ page }) => {
  await page.route("**/api/booking/catalog", (route) => route.fulfill({ json: catalog }));
  await page.route("**/api/booking/slots", (route) => {
    const { day } = route.request().postDataJSON();
    return route.fulfill({ json: day < "2027-01-05" ? [] : [`${day}T11:00:00+09:00`] });
  });
  await page.goto("/book/ui-test");
  const closed = page.getByText("표시된 날짜에는 예약 가능한 시간이 없어요.");
  await expect(closed).toBeVisible();
  await expect(button(page, "예약자 정보 입력")).toBeDisabled();
  await button(page, "다음 7일").click();
  await expect(closed).toHaveCount(0);
  await button(page, "11:00").click();
  await expect(button(page, "예약자 정보 입력")).toBeEnabled();
});

test("E2E-46 · 예약 확인에서 시술 시간과 시술 후 샵 준비 시간을 구분한다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const buffer of [15, 0]) {
    await page.route("**/api/booking/catalog", (route) => route.fulfill({
      json: { ...catalog, services: [{ ...catalog.services[0], duration: 60, buffer }] },
    }));
    await page.route("**/api/booking/slots", (route) => route.fulfill({ json: ["2026-12-29T12:00:00+09:00"] }));
    await page.goto("/book/ui-test");
    await expect(page.getByRole("complementary", { name: "예약 내용" }).locator(":scope > p")).toHaveCount(0);
    await button(page, "12:00").click();
    await button(page, "예약자 정보 입력").click();
    const summary = page.getByRole("region", { name: "예약 내용" });
    await expect(summary.getByText("시술 시간 60분", { exact: true })).toBeVisible();
    if (buffer) await expect(summary.getByText("시술 후 샵 준비 시간 15분")).toBeVisible();
    else await expect(summary.getByText(/준비 시간/)).toHaveCount(0);
    await expect(summary.locator(":scope > p")).toHaveCount(0);
    await expect(summary.getByText("입금할 예약금")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});

test("E2E-47 · 시간 충돌 후 조건 재조회가 연속 실패해도 키보드로 다시 시도한다", async ({ page }) => {
  await openForm(page);
  await button(page, "12:00").click();
  await button(page, "예약자 정보 입력").click();
  await page.getByLabel("이름", { exact: true }).fill("시험");
  await page.getByLabel("휴대전화 번호", { exact: true }).fill("01000000000");
  await page.getByRole("checkbox").check();
  await page.route("**/api/booking/create", (route) => route.fulfill({
    status: 409, json: { code: "r5_time", message: "선택한 시간은 예약할 수 없어요." },
  }));
  let failures = 0;
  await page.route("**/api/booking/slots", (route) => {
    if (route.request().postDataJSON().day !== catalog.today || failures >= 3) return route.fallback();
    failures++;
    return route.abort();
  });
  await button(page, "예약 신청하기").click();
  await page.getByRole("dialog").getByRole("button", { name: /^예약( 신청)?하기$/ }).click();
  await expect(page.getByText("선택한 시간은 예약할 수 없어요.")).toBeFocused();
  const retry = button(page, "예약 조건 다시 불러오기");
  await retry.focus();
  for (const count of [2, 3]) {
    await page.keyboard.press("Enter");
    await expect.poll(() => failures).toBe(count);
    await expect(retry).toBeFocused();
    await expect(retry).toBeInViewport();
    await expect(button(page, "예약 신청하기")).toBeDisabled();
  }
  await page.keyboard.press("Enter");
  await expect(button(page, "11:45")).toBeVisible();
  await expect(page.getByRole("heading", { name: "방문 시간" })).toBeFocused();
  await expect(page.getByRole("checkbox")).toBeChecked();
});

test("E2E-48 · 시간 조회가 복구돼도 샵 정보 재조회에 실패하면 키보드로 이어간다", async ({ page }) => {
  await openForm(page);
  await page.route("**/api/booking/slots", (route) => {
    if (route.request().postDataJSON().day === "2026-12-30") return route.abort();
    return route.fallback();
  });
  await page.locator('[data-date="2026-12-30"]').click();
  const retry = button(page, "예약 조건 다시 불러오기");
  await retry.focus();
  await page.route("**/api/booking/slots", (route) => route.fulfill({ json: ["2026-12-30T11:45:00+09:00"] }));
  await page.route("**/api/booking/catalog", (route) => route.abort(), { times: 1 });
  await page.keyboard.press("Enter");
  await expect(button(page, "11:45")).toBeVisible();
  await expect(button(page, "샵 정보 다시 불러오기")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button(page, "샵 정보 다시 불러오기")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "방문 시간" })).toBeFocused();
});

test("E2E-49 · 시간 재시도 실패 뒤 늦게 도착한 새 조건으로 시간이 복구되면 제목에 초점을 유지한다", async ({ page }) => {
  await openForm(page);
  const day = "2026-12-30";
  await page.route("**/api/booking/slots", (route) => {
    const request = route.request().postDataJSON();
    if (request.day !== day) return route.fallback();
    return request.policy === 2 ? route.fulfill({ json: [`${day}T13:00:00+09:00`] }) : route.abort();
  });
  const delayed = Promise.withResolvers<void>();
  await page.route("**/api/booking/catalog", async (route) => {
    await delayed.promise;
    await route.fulfill({ json: { ...catalog, policyRevision: 2 } });
  });
  await page.locator(`[data-date="${day}"]`).click();
  const retry = button(page, "예약 조건 다시 불러오기");
  await retry.focus();
  const failed = page.waitForEvent("requestfailed", (request) =>
    request.url().endsWith("/slots") && request.postDataJSON().day === day);
  await page.keyboard.press("Enter");
  await failed;
  await expect(retry).toBeFocused();
  delayed.resolve();
  await expect(button(page, "13:00")).toBeVisible();
  await expect(retry).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "방문 시간" })).toBeFocused();
});

test("E2E-53 · 예약자 정보 확인 전 생성 금지와 수정·Esc 초점 복귀",async({page})=>{
  await openForm(page);
  let attempts=0;
  await page.route("**/api/booking/create",route=>{attempts++;return route.abort();});
  await button(page,"12:00").click();
  await button(page,"예약자 정보 입력").click();
  const name=page.getByLabel("이름",{exact:true});
  await name.fill("고객");
  await page.getByLabel("휴대전화 번호",{exact:true}).fill("01000000000");
  await page.getByRole("checkbox").check();
  const open=button(page,"예약 신청하기");
  await open.press("Enter");
  const dialog=page.getByRole("dialog");
  await expect(dialog).toContainText("010-0000-0000");
  await expect(dialog).toContainText("예약 안내를 위해");
  await expect(dialog.getByRole("heading")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await button(page,"수정하기").click();
  await expect(name).toBeFocused();
  await expect(page.getByRole("checkbox")).toBeChecked();
  expect(attempts).toBe(0);
  expect(await page.evaluate(()=>sessionStorage.getItem("teum-r5-pending:ui-test"))).toBeNull();
  await open.click();
  await dialog.getByRole("button",{name:"예약 신청하기"}).evaluate((b:HTMLButtonElement)=>{b.click();b.click();});
  await expect(page.getByText(/예약이 됐는지 아직 확인/)).toBeVisible();
  expect(attempts).toBe(1);
});
