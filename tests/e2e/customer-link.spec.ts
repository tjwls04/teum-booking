import { expect, test } from "./support/fixtures";

test("E2E-04 · 고객 공개 예약 링크 접근 (SEC-01 일부)", async ({ open, tenantA, tenantB }) => {
  const page = await open();
  const response = await page.goto(`/book/${tenantA.slug}`);
  expect(response?.status()).toBe(200);

  // 로그인 없이 열리고 이 샵의 이름과 공개 시술만 보인다.
  await expect(page).toHaveURL(new RegExp(`/book/${tenantA.slug}$`));
  await expect(page.getByRole("heading", { level: 1, name: tenantA.shopName })).toBeVisible();
  const options = page.getByRole("region", { name: "시술 선택" }).getByRole("button");
  await expect(options).toHaveCount(2);
  await expect(options.locator("span")).toHaveText([
    `${tenantA.free.name}시술 30분 · 준비 15분`,
    `${tenantA.paid.name}시술 30분 · 준비 15분`,
  ]);
  await expect(options.locator("b")).toHaveText(["30,000원", "30,000원"]);
  await expect(page.getByText(tenantA.hidden.name)).toHaveCount(0);
  await expect(page.getByText(tenantB.shopName)).toHaveCount(0);
  await expect(page.getByText(tenantB.free.name)).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  expect(await page.evaluate(() => document.cookie)).not.toMatch(/sb-/);

  // 존재하지 않는 샵은 안내와 재시도를 보여주고, 형식이 잘못된 주소는 404다.
  await page.goto("/book/e2e-no-such-shop");
  await expect(page.getByRole("alert").filter({ hasText: "예약 정보를 찾을 수 없어요." })).toBeVisible();
  await expect(page.getByRole("button", { name: "샵 정보 다시 불러오기" })).toBeVisible();
  const invalid = await page.goto("/book/Invalid_Slug");
  expect(invalid?.status()).toBe(404);
});
