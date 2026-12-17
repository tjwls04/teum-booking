import { randomBytes, randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { admin, createTenant, runId, seedBooking, seoulDay } from "./support/tenant";
import { bookAsCustomer, bookingOf, expectNoHorizontalOverflow } from "./support/ui";

const widths = [320, 360, 412, 768, 1024, 1440] as const;

/** 눈에 보이는 링크·버튼·입력이 터치하기에 충분한 크기(44px)인지 본다. 체크박스·라디오는 감싼 라벨 기준이다. */
async function tinyTargets(page: Page) {
  return page.evaluate(() => {
    const visible = (element: Element) => element.getClientRects().length > 0;
    return [...document.querySelectorAll("main a, main button, main input, main select, main textarea, main summary")]
      .filter(visible)
      .flatMap((element) => {
        const box = (element.matches("[type=checkbox],[type=radio]") ? element.closest("label") ?? element : element).getBoundingClientRect();
        return box.width < 43.99 || box.height < 43.99
          ? [`${element.tagName.toLowerCase()} ${Math.round(box.width)}x${Math.round(box.height)} ${(element.textContent ?? "").trim().slice(0, 16)}`]
          : [];
      });
  });
}

test("E2E-34 · 사업자 홈은 오늘 일정과 입금 확인 대기를 실제 데이터로 먼저 보여 준다 (S7-6)", async ({ open }) => {
  const tenant = await createTenant(`n${randomBytes(3).toString("hex")}`);
  const tomorrow = seoulDay(1);
  const later = seoulDay(2);
  const manual = `홈일정${randomBytes(2).toString("hex")}`;
  const bookingId = await seedBooking(tenant, { service: tenant.free, day: tomorrow, time: "11:00", name: manual });

  const customerPage = await open();
  const { customer } = await bookAsCustomer(customerPage, tenant, { service: tenant.paid, day: later, time: "10:00" });
  await customerPage.getByRole("button", { name: "이체 사실 알리기" }).click();
  await expect(customerPage.getByRole("heading", { level: 1, name: "사업자 입금 확인 대기" })).toBeVisible();

  const page = await open(tenant.cookies);
  await page.goto("/dashboard");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveCount(1);
  await expect(title).toHaveAccessibleName(/사업자 홈.*월 .*일.*일정/);
  await expect(page.locator("#shop-info").getByRole("heading", { level: 2, name: "샵 정보" })).toBeVisible();
  await expect(page.getByRole("region", { name: "예약 받을 준비" })).toHaveCount(0);
  const agenda = page.getByRole("region", { name: /오늘의 예약/ });
  await expect(agenda.getByRole("heading")).toHaveText("오늘의 예약0건");
  await expect(agenda.getByText("오늘 예약이 없어요.")).toBeVisible();

  // 입금 확인 대기: 실제 이체 신고 건수·고객·금액이 보이고 입금 확인 화면으로 바로 이동한다.
  const deposits = page.getByRole("region", { name: /입금 확인 대기/ });
  await expect(deposits.getByRole("heading")).toHaveText("입금 확인 대기1건");
  const request = deposits.getByRole("link", { name: new RegExp(customer.name) });
  await expect(request.getByText("5,000원", { exact: true })).toBeVisible();
  const reported = await bookingOf(tenant, customer.name);
  await expect(request).toHaveAttribute("href", `/dashboard/deposits/${reported.id}`);
  await expect(deposits.getByText("이체 신고 건은 은행 입금 내역을 확인해 주세요.")).toBeVisible();
  await expect(page.getByRole("link", { name: "예약금 관리 열기" })).toHaveAttribute("href", "/dashboard/deposits?tab=reported");
  await expect(page.getByRole("link", { name: /이체 신고.*1건/ })).toBeVisible();

  // 주간 막대로 날짜를 옮기면 그 날의 실제 예약이 같은 자리에 보이고, 항목은 상세로 이어진다.
  const strip = page.getByRole("navigation", { name: "주간 날짜 선택" });
  await expect(strip.locator("a[aria-current=date]")).toContainText("오늘");
  const otherDay = strip.locator("a:not([aria-current])").first();
  const href = await otherDay.getAttribute("href");
  await otherDay.click();
  await expect(strip.locator("a[aria-current=date]")).toHaveAttribute("href", String(href));
  await page.goto(`/dashboard?date=${tomorrow}`);
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(`${Number(tomorrow.slice(5, 7))}월 ${Number(tomorrow.slice(8))}일`) })).toBeVisible();
  const day = page.getByRole("region", { name: /예약 일정/ });
  await expect(day.getByRole("heading")).toHaveText("예약 일정1건");
  const row = day.getByRole("link", { name: new RegExp(manual) });
  await expect(row).toContainText("11:00");
  await expect(row).toContainText(tenant.free.name);
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/schedule/${bookingId}$`));
  await expect(page.getByRole("heading", { level: 1, name: "예약 상세" })).toBeVisible();

  // 올바르지 않은 날짜 값은 오류 대신 오늘 화면으로 돌아온다.
  await page.goto("/dashboard?date=2026-13-45");
  await expect(page.getByRole("region", { name: /오늘의 예약/ })).toBeVisible();

  // 어느 폭에서도 가로로 넘치지 않고, 오늘 일정과 입금 확인 대기가 첫 화면 안에 들어온다.
  await page.goto("/dashboard");
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 700 ? 800 : 900 });
    await expectNoHorizontalOverflow(page);
    expect(await tinyTargets(page), `${width}px 작은 터치 대상`).toEqual([]);
    await expect(page.getByRole("region", { name: /오늘의 예약/ })).toBeInViewport();
    if (width <= 780) {
      await expect(deposits).toBeInViewport();
      const panel = await deposits.boundingBox();
      const schedule = await agenda.boundingBox();
      expect(panel && schedule && panel.y + panel.height <= schedule.y).toBe(true);
    }
  }
});

test("E2E-35 · 첫 샵 등록부터 예약 링크 확인까지 단계 안내가 실제 설정 상태를 따른다 (S7-6)", async ({ open }) => {
  const tag = randomBytes(3).toString("hex");
  const email = `e2e-${runId}-first-${tag}@example.test`;
  const password = `E2e-${randomBytes(10).toString("hex")}`;
  const slug = `e2e-${runId}-first-${tag}`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(created.error.message);

  const page = await open();
  await page.goto("/auth/login");
  await page.getByLabel("사업자 이메일").fill(email);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // 샵이 없으면 이후 순서를 미리 알려 준다. 일정·입금 영역처럼 데이터가 없는 화면은 보이지 않는다.
  await expect(page.getByRole("heading", { level: 1, name: "샵 등록" })).toBeVisible();
  await expect(page.getByRole("list", { name: "샵 등록 이후 순서" }).getByRole("listitem")).toHaveText(["1샵 등록", "2영업시간 설정", "3시술 등록·공개", "4예약 링크 확인"]);
  await expect(page.getByRole("region", { name: /오늘의 예약/ })).toHaveCount(0);

  // 잘못된 주소는 오류를 알리고 입력한 값을 남긴다.
  await page.getByLabel("샵 이름").fill(`E2E 첫 샵 ${tag}`);
  // 최소 길이를 통과한 뒤 서버의 주소 검증에서 실패해야 한다.
  await page.getByLabel("공개 주소").fill("A_B");
  await page.getByRole("button", { name: "샵 등록하기" }).click();
  await expect(page.locator("#shop-info").getByRole("alert")).toHaveText("샵 이름과 공개 주소를 확인해 주세요.");
  await expect(page.getByLabel("공개 주소")).toHaveValue("A_B");
  await expect(page.getByLabel("샵 이름")).toHaveValue(`E2E 첫 샵 ${tag}`);
  await page.getByLabel("공개 주소").fill(slug);
  await page.getByRole("button", { name: "샵 등록하기" }).click();

  // 1단계 직후: 저장 알림과 다음 할 일(영업시간)이 위에 보인다.
  await expect(page.getByRole("heading", { level: 1, name: /사업자 홈/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "샵 정보" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "저장했어요." })).toBeVisible();
  const guide = page.getByRole("region", { name: "예약 받을 준비" });
  await expect(guide).toContainText("1/3단계 완료");
  await expect(guide.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "영업시간 설정" }) })).toHaveAttribute("aria-current", "step");
  await expect(guide.getByRole("link", { name: "영업시간 설정하기" })).toHaveAttribute("href", "/dashboard/hours");
  // 설정이 끝나기 전에는 예약 링크를 복사 대상으로 내놓지 않는다.
  await expect(page.getByRole("button", { name: "예약 링크 복사" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "오늘의 예약" })).toBeVisible();

  // 영업시간 화면은 남은 단계를 알려 주고, 저장하면 안내가 다음 단계로 넘어간다.
  await guide.getByRole("link", { name: "영업시간 설정하기" }).click();
  await expect(page).toHaveURL(/\/dashboard\/hours$/);
  await expect(page.getByText("예약 받을 준비 1/3단계")).toBeVisible();
  await page.getByRole("button", { name: "영업시간 추가" }).first().click();
  await page.getByRole("button", { name: "영업시간 저장" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();
  await page.goto("/dashboard");
  await expect(guide).toContainText("2/3단계 완료");
  await expect(guide.getByRole("link", { name: "시술 등록하기" })).toHaveAttribute("href", "/dashboard/services/new");

  // 비공개로만 등록하면 완료로 세지 않고 공개를 안내한다.
  await guide.getByRole("link", { name: "시술 등록하기" }).click();
  await page.getByLabel("시술 이름").fill("첫 시술");
  await page.getByLabel("가격 (원)").fill("30000");
  await page.getByRole("button", { name: "시술 저장" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();
  await page.goto("/dashboard");
  await expect(guide).toContainText("2/3단계 완료");
  await expect(guide.getByText("등록한 시술이 모두 비공개예요.")).toBeVisible();
  await expect(guide.getByRole("link", { name: "시술 공개하기" })).toHaveAttribute("href", "/dashboard/services");

  // 공개하면 3단계가 끝나고, 고객에게 보낼 전체 주소와 복사 버튼이 나온다.
  await page.goto("/dashboard/services");
  await page.getByRole("link", { name: /첫 시술/ }).click();
  await page.getByLabel("공개 상태").selectOption("public");
  await page.getByRole("button", { name: "시술 저장" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();
  await page.goto("/dashboard");
  await expect(guide).toContainText("3/3단계 완료");
  const origin = new URL(page.url()).origin;
  await expect(guide.getByText(`${origin}/book/${slug}`)).toBeVisible();
  await expect(guide.getByRole("link", { name: "고객 예약 화면 열기" })).toHaveAttribute("href", `/book/${slug}`);
  await expect(page.getByRole("link", { name: "공개 예약 링크 열기" })).toHaveAttribute("href", `/book/${slug}`);

  // 실제 기기 클립보드를 건드리지 않고 전달값과 권한 거부 시 수동 복사 안내까지 검증한다.
  await page.evaluate(() => {
    let copied = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => { copied = text; },
        readText: async () => copied,
      },
    });
  });
  const copy = guide.getByRole("button", { name: "예약 링크 복사" });
  await copy.click();
  await expect(guide.getByRole("status")).toHaveText("복사했어요.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/book/${slug}`);
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new DOMException("denied", "NotAllowedError"); };
  });
  await copy.click();
  await expect(guide.getByRole("status")).toHaveText("복사하지 못했어요. 주소를 직접 선택해 복사해 주세요.");
  await expect(guide.getByText(`${origin}/book/${slug}`)).toBeVisible();

  // 안내에 나온 링크가 실제로 고객 예약 화면을 연다.
  await guide.getByRole("link", { name: "고객 예약 화면 열기" }).click();
  await expect(page).toHaveURL(new RegExp(`/book/${slug}$`));
  const service = page.getByRole("region", { name: "시술 선택" }).getByRole("button");
  await expect(service).toHaveCount(1);
  await expect(service).toHaveAccessibleName("첫 시술 시술 30분 · 준비 0분 30,000원");
  await expect(service).toHaveAttribute("aria-pressed", "true");

  // 좁은 화면에서도 단계 안내가 넘치지 않는다.
  await page.goto("/dashboard");
  for (const width of [320, 360, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoHorizontalOverflow(page);
    expect(await tinyTargets(page), `${width}px 작은 터치 대상`).toEqual([]);
  }
});

test("E2E-36 · 시간 차단은 실패해도 입력을 남기고, 저장하면 일정에서 해제할 수 있다 (S7-6)", async ({ open, tenantA }) => {
  const day = tenantA.claimDay();
  const name = `차단확인${randomBytes(2).toString("hex")}`;
  await seedBooking(tenantA, { service: tenantA.free, day, time: "11:00", name });
  const page = await open(tenantA.cookies);

  await page.goto(`/dashboard/schedule/block?date=${day}`);
  await expect(page.getByRole("link", { name: /돌아가기|예약 관리/ }).first()).toBeVisible();
  const reason = `정기 점검 ${randomUUID().slice(0, 4)}`;
  await page.getByLabel("시작 (서울 시간)").fill(`${day}T10:30`);
  await page.getByLabel("종료 (서울 시간)").fill(`${day}T11:30`);
  await page.getByLabel("차단 사유").fill(reason);
  await page.getByRole("button", { name: "시간 차단 저장" }).click();
  // 예약과 겹치면 서버가 거절하고, 사유와 시간은 그대로 남아 다시 고칠 수 있다.
  await expect(page.getByRole("alert").filter({ hasText: "이미 점유된 시간" })).toBeVisible();
  await expect(page.getByLabel("차단 사유")).toHaveValue(reason);
  await expect(page.getByLabel("시작 (서울 시간)")).toHaveValue(`${day}T10:30`);
  await expect(page.getByLabel("종료 (서울 시간)")).toHaveValue(`${day}T11:30`);

  await page.getByLabel("시작 (서울 시간)").fill(`${day}T14:00`);
  await page.getByLabel("종료 (서울 시간)").fill(`${day}T15:00`);
  await page.getByRole("button", { name: "시간 차단 저장" }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/schedule\\?date=${day}`));
  await expect(page.getByText("저장했어요.")).toBeVisible();

  // 일정 목록에서 예약과 차단이 시간순으로 한 화면에 보이고, 예약은 상세로 이어진다.
  const block = page.getByRole("listitem").filter({ hasText: `시간 차단 · ${reason}` });
  await expect(block).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toContainText("11:00");
  await block.getByRole("button", { name: "차단 해제" }).click();
  await expect(page.getByText(`시간 차단 · ${reason}`)).toHaveCount(0);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
});

test("E2E-37 · 사업자 설정 화면은 모든 폭에서 넘치지 않고 키보드 초점이 보인다 (S7-6)", async ({ open, tenantA }) => {
  const page = await open(tenantA.cookies);
  const screens = [
    "/dashboard/schedule", "/dashboard/schedule?view=week", "/dashboard/schedule?view=month", "/dashboard/schedule/new",
    "/dashboard/schedule/block", "/dashboard/deposits", "/dashboard/notifications", "/dashboard/services",
    `/dashboard/services/${tenantA.paid.id}`, "/dashboard/hours", "/dashboard/policy",
  ];
  for (const screen of screens) {
    await page.goto(screen);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 700 ? 800 : 900 });
      await expectNoHorizontalOverflow(page);
      expect(await tinyTargets(page), `${screen} ${width}px 작은 터치 대상`).toEqual([]);
    }
  }

  // 사이드바를 쓰는 화면에서도 일부만 보이는 안내 입력창까지 온전히 드러나야 한다.
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/dashboard/policy");
  await page.getByLabel("입금 확인 요청 기한").focus();
  for (const label of ["취소 안내", "예약금 안내"]) {
    await page.keyboard.press("Tab");
    const field = page.getByLabel(label, { exact: true });
    await expect(field).toBeFocused();
    await expect(field).toBeInViewport({ ratio: 1, timeout: 2000 });
  }

  // 입력 칸에서 Tab으로 이동하면 3px 초점 윤곽이 보이고 저장 버튼에 닿는다.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/dashboard/policy");
  await page.getByLabel("입금 확인 요청 기한").focus();
  await expect(page.getByLabel("입금 확인 요청 기한")).toHaveCSS("outline-width", "3px");
  const save = page.getByRole("button", { name: "예약 정책 저장" });
  await page.getByLabel("예금주").focus();
  await page.keyboard.press("Tab");
  await expect(save).toBeFocused();
  await expect(save).toHaveCSS("outline-width", "3px");
});
