import { expect, test } from "./support/fixtures";
import { createTenant } from "./support/tenant";
import { expectNoHorizontalOverflow } from "./support/ui";

test("E2E-33 · 사업자 메뉴의 화면 전환과 키보드 접근", async ({ open, tenantA, browserName }) => {
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  const page = await open(tenantA.cookies);
  await page.goto("/dashboard/schedule/new");
  const menu = page.getByRole("navigation", { name: "사업자 메뉴" });
  const more = menu.getByRole("button", { name: "더보기" });
  const dialog = page.getByRole("dialog", { name: "더보기" });

  await page.setViewportSize({ width: 991, height: 640 });
  await expect(menu.getByRole("link", { name: "예약 관리" })).toHaveAttribute("aria-current", "page");
  await expect(menu.getByRole("link", { name: "예약 정책" })).toBeVisible();
  await expect(more).toBeHidden();

  await page.setViewportSize({ width: 320, height: 640 });
  await expectNoHorizontalOverflow(page);
  await expect(menu.getByRole("link")).toHaveCount(4);
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "닫기" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "로그아웃" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press(tab);
  await expect(dialog.getByRole("link", { name: "샵 정보" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/dashboard\/shop$/);
  await expect(page.getByRole("heading", { level: 1, name: "샵 정보" })).toBeInViewport();
  await expect(page.getByLabel("샵 이름")).toBeInViewport();
  await page.getByLabel("예약 링크 주소").focus();
  await page.keyboard.press(tab);
  const save = page.getByRole("button", { name: "샵 정보 저장" });
  await expect(save).toBeFocused();
  await expect(save).toHaveCSS("outline-width", "3px");
  await expect.poll(async () => {
    const box = await save.boundingBox();
    const bar = await menu.boundingBox();
    return box && bar && box.y + box.height < bar.y;
  }).toBe(true);

  const shopName = page.getByLabel("샵 이름");
  await shopName.fill(`${tenantA.shopName} 수정`);
  await save.click();
  await expect(page).toHaveURL(/\/dashboard\/shop\?saved=1$/);
  await expect(page.getByRole("status").filter({ hasText: "저장했어요." })).toBeVisible();
  await expect(shopName).toHaveValue(`${tenantA.shopName} 수정`);

  // iOS와 같이 레이아웃은 유지하고 보이는 높이만 키보드로 줄어드는 상황을 모사한다.
  const address = page.getByLabel("예약 링크 주소");
  await address.focus();
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("VisualViewport가 필요해요.");
    Object.defineProperty(viewport, "height", { configurable: true, value: 300 });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect(menu).toBeHidden();
  await expect(address).toBeFocused();
  await expect.poll(async () => (await address.boundingBox())?.y ?? 640).toBeLessThan(300 - 52);
  await address.blur();
  await expect(menu).toBeVisible();
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    if (viewport) Reflect.deleteProperty(viewport, "height");
  });

  await more.click();
  await dialog.getByRole("link", { name: "예약 정책" }).click();
  await expect(page).toHaveURL(/\/dashboard\/policy$/);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByLabel("예약금 입금 및 알림 기한").focus();
  for (const label of ["취소 안내", "예약금 안내"]) {
    await page.keyboard.press(tab);
    const field = page.getByLabel(label, { exact: true });
    await expect(field).toBeFocused();
    const box = await field.boundingBox();
    const bar = await menu.boundingBox();
    expect(box && bar && box.y + box.height < bar.y).toBe(true);
  }

  await more.click();
  await dialog.getByRole("link", { name: "영업시간" }).click();
  await expect(page).toHaveURL(/\/dashboard\/hours$/);
  await expect(dialog).toBeHidden();
  await more.click();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(dialog).toBeHidden();
  await expect(menu.getByRole("link", { name: "영업시간" })).toHaveAttribute("aria-current", "page");

  // 데스크톱에서 설정을 바꿨을 때 현재 메뉴가 홈으로 바뀌지 않는다.
  await menu.getByRole("link", { name: "샵 정보" }).click();
  await expect(menu.getByRole("link", { name: "샵 정보" })).toHaveAttribute("aria-current", "page");
  await expect(menu.getByRole("link", { name: "홈" })).not.toHaveAttribute("aria-current", "page");

  const guest = await open();
  await guest.goto("/dashboard/shop");
  await expect(guest).toHaveURL(/\/auth\/login/);
});

test("E2E-44 · 샵 저장 성공 뒤 연속 실패해도 입력과 마지막 저장값을 구별한다", async ({ open, tenantB }, { workerIndex }) => {
  const shop = await createTenant(`edit-${workerIndex}`);
  const page = await open(shop.cookies);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/dashboard/shop");
  const name = page.getByLabel("샵 이름");
  const address = page.getByLabel("예약 링크 주소");
  const save = page.getByRole("button", { name: "샵 정보 저장" });
  const success = page.getByRole("status").filter({ hasText: "저장했어요." });
  const error = page.getByRole("main").getByRole("alert");
  const link = page.getByRole("link", { name: "예약 링크 열기" });
  const saved = `${shop.slug}-new`;
  await name.fill("저장된 샵");
  await address.fill(saved);
  await save.click();
  await expect(success).toBeVisible();
  await expect(link).toHaveAttribute("href", `/book/${saved}`);

  for (const [slug, reason] of [[tenantB.slug, "이미 사용 중인"], ["bad--slug", "주소를 확인"]]) {
    await name.fill("수정 중인 샵");
    await address.fill(slug);
    await save.click();
    await expect(error).toContainText(reason);
    await expect(success).toHaveCount(0);
    await expect(name).toHaveValue("수정 중인 샵");
    await expect(address).toHaveValue(slug);
    await expect(page.getByText(`마지막 저장 정보 · 저장된 샵 · ${saved}`)).toBeVisible();
    await expect(link).toHaveAttribute("href", `/book/${saved}`);
    await expectNoHorizontalOverflow(page);
  }

  await page.reload();
  await expect(name).toHaveValue("저장된 샵");
  await expect(address).toHaveValue(saved);
  await expect(success).toHaveCount(0);
  await address.fill(tenantB.slug);
  await save.click();
  await expect(error).toContainText("이미 사용 중인");
  await address.fill(`${saved}-ok`);
  await save.click();
  await expect(success).toBeVisible();
  await expect(error).toHaveCount(0);
  await expect(link).toHaveAttribute("href", `/book/${saved}-ok`);
  // 브라우저 필수 입력 검사에서 막히면 서버 제출 이벤트가 발생하지 않는다.
  await name.clear();
  await save.click();
  await expect(name).toBeFocused();
  await expect(success).toHaveCount(0);
  await expect(link).toHaveAttribute("href", `/book/${saved}-ok`);
});

test("E2E-45 · 확대만 하면 메뉴가 남고 키보드를 닫으면 입력 초점을 유지한 채 복귀한다", async ({ open, tenantA }) => {
  const page = await open(tenantA.cookies);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/shop");
  const menu = page.getByRole("navigation", { name: "사업자 메뉴" });
  const field = page.getByLabel("예약 링크 주소");
  await field.focus();
  for (const scale of [1.2, 2]) {
    for (const keyboard of [0, 380, 0]) {
      await page.evaluate(async ({ scale, keyboard }) => {
        const viewport = window.visualViewport;
        if (!viewport) throw new Error("VisualViewport가 필요해요.");
        Object.defineProperties(viewport, {
          scale: { configurable: true, value: scale },
          height: { configurable: true, value: (document.documentElement.clientHeight - keyboard) / scale },
        });
        viewport.dispatchEvent(new Event("resize"));
        await new Promise(requestAnimationFrame);
      }, { scale, keyboard });
      await expect(field).toBeFocused();
      if (keyboard) {
        await expect(menu).toBeHidden();
        await expect.poll(() => field.evaluate((input) => input.getBoundingClientRect().bottom))
          .toBeLessThanOrEqual((844 - keyboard) / scale);
      } else {
        await expect(menu).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--keyboard-space"))).toBe("");
      }
    }
  }
});

test("E2E-50 · 다른 탭에서 변경된 샵의 이전 이름과 링크를 최신 정보로 보여 주지 않는다", async ({ open }, { workerIndex }) => {
  const shop = await createTenant(`tabs-${workerIndex}`);
  const edit = await open(shop.cookies);
  const first = await edit.context().newPage();
  await Promise.all([first.goto("/dashboard/shop"), edit.goto("/dashboard/shop")]);
  const name = edit.getByLabel("샵 이름");
  const slug = edit.getByLabel("예약 링크 주소");
  const link = edit.getByRole("link", { name: "예약 링크 열기" });
  const copy = edit.getByRole("button", { name: "예약 링크 복사" });
  await expect(link).toHaveAttribute("href", `/book/${shop.slug}`);
  await expect(copy).toBeVisible();
  await name.fill("내가 작성한 이름");
  await slug.fill(`${shop.slug}-draft`);
  await first.getByLabel("샵 이름").fill("먼저 저장한 이름");
  await first.getByLabel("예약 링크 주소").fill(`${shop.slug}-first`);
  await first.getByRole("button", { name: "샵 정보 저장" }).click();
  await expect(first.getByText("저장했어요.")).toBeVisible();
  await edit.getByRole("button", { name: "샵 정보 저장" }).click();
  const alert = edit.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("다른 화면에서");
  await expect(edit.getByRole("button", { name: "샵 정보 저장" })).toBeDisabled();
  await expect(edit.getByText(/마지막 저장 정보/)).toHaveCount(0);
  await expect(alert).toContainText("새로고침");
  await expect(edit.getByText(shop.shopName, { exact: true })).toBeHidden();
  await expect(link).toBeHidden();
  await expect(copy).toBeHidden();
  await expect(edit.locator("code")).toBeHidden();
  await expect(name).toHaveValue("내가 작성한 이름");
  await expect(slug).toHaveValue(`${shop.slug}-draft`);
  await edit.reload();
  await expect(name).toHaveValue("먼저 저장한 이름");
  await expect(slug).toHaveValue(`${shop.slug}-first`);
  await expect(link).toHaveAttribute("href", `/book/${shop.slug}-first`);
  await expect(copy).toBeVisible();
});

test("E2E-51 · 저장 재시도 중 이전 오류를 숨기고 같은 실패도 알림 한 건으로 다시 표시한다", async ({ open, tenantA }) => {
  const page = await open(tenantA.cookies);
  await page.goto("/dashboard/shop");
  const save = page.getByRole("button", { name: "샵 정보 저장" });
  const form = page.locator("form").filter({ has: page.getByLabel("예약 링크 주소") });
  const alert = form.getByRole("alert");
  await page.getByLabel("예약 링크 주소").fill("bad--slug");
  await save.click();
  await expect(alert).toContainText("주소를 확인");
  const held = Promise.withResolvers<void>();
  await page.route("**/dashboard/shop", async (route) => {
    if (route.request().method() === "POST") await held.promise;
    await route.continue();
  });
  await save.click();
  await expect(form).toHaveAttribute("aria-busy", "true");
  await expect(form.getByRole("button")).toBeDisabled();
  await expect(alert).toHaveCount(0);
  held.resolve();
  await expect(form).toHaveAttribute("aria-busy", "false");
  await expect(save).toBeEnabled();
  await expect(alert).toHaveCount(1);
  await expect(alert).toContainText("주소를 확인");
});
