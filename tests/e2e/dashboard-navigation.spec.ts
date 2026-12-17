import { expect, test } from "./support/fixtures";
import { expectNoHorizontalOverflow } from "./support/ui";

test("E2E-33 · 사업자 메뉴의 화면 전환과 키보드 접근", async ({ open, tenantA }) => {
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
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("link", { name: "샵 정보" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/dashboard#shop-info$/);
  await expect(page.getByLabel("샵 이름")).toBeInViewport();
  await page.getByLabel("공개 주소").focus();
  await page.keyboard.press("Tab");
  const save = page.getByRole("button", { name: "샵 정보 저장" });
  await expect(save).toBeFocused();
  await expect(save).toHaveCSS("outline-width", "3px");
  await expect.poll(async () => {
    const box = await save.boundingBox();
    const bar = await menu.boundingBox();
    return box && bar && box.y + box.height < bar.y;
  }).toBe(true);

  await more.click();
  await dialog.getByRole("link", { name: "예약 정책" }).click();
  await expect(page).toHaveURL(/\/dashboard\/policy$/);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByLabel("입금 확인 요청 기한").focus();
  for (const label of ["취소 안내", "예약금 안내"]) {
    await page.keyboard.press("Tab");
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
});
