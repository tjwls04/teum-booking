import { expect, test } from "./support/fixtures";
import { runId } from "./support/tenant";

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

test("E2E-43 · 60일을 주 단위로 살펴본 뒤에도 선택일의 시간을 조회할 수 있다", async ({ open, tenantA }) => {
  const page = await open();
  const statuses: number[] = [];
  await page.setExtraHTTPHeaders({ "x-e2e-trusted-ip": `2001:db8::${runId.slice(0, 4)}:${runId.slice(4)}` });
  page.on("response", (response) => {
    if (/\/api\/booking\/(catalog|slots)$/.test(response.url())) statuses.push(response.status());
  });
  await page.goto(`/book/${tenantA.slug}`);
  const next = page.getByRole("button", { name: "다음 7일" });
  const dates = page.locator("button[data-date]");
  await expect(dates.last()).toHaveAccessibleName(/ 가능$/);
  for (let week = 1; week <= 8; week++) {
    await next.click();
    await expect(dates.first()).toHaveAttribute("aria-pressed", "true");
    await expect(dates.first()).toHaveAccessibleName(/ 가능$/);
    // 각 주를 실제로 읽는 동안 500ms 뒤 시작하는 보조 조회도 실행한다.
    await page.waitForTimeout(1200);
  }
  await expect(next).toBeDisabled();
  await expect(dates).toHaveCount(4);
  await dates.last().click();
  await expect(dates.last()).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "11:00", exact: true })).toBeVisible();
  expect(statuses.filter((status) => status === 429)).toHaveLength(0);
  expect(statuses.length).toBeLessThan(45);
  console.log("E2E-43 조회 응답 수", statuses.length);
});


test("E2E-54 · 운영 기본값에서 찾기 URL과 샵·고객 안내 차단", async ({open,tenantA})=>{
  const customer=await open();
  await customer.goto(`/book/${tenantA.slug}`);
  await expect(customer.getByRole("heading",{name:tenantA.shopName})).toBeVisible();
  await expect(customer.getByRole("link",{name:/내 예약 찾기/})).toHaveCount(0);
  expect((await customer.goto(`/book/${tenantA.slug}/find`))?.status()).toBe(404);
  const owner=await open(tenantA.cookies);
  await owner.goto("/dashboard/shop");
  await expect(owner.getByRole("heading",{name:"샵 정보",exact:true})).toBeVisible();
  await expect(owner.getByRole("button",{name:"예약 확인 안내 복사"})).toHaveCount(0);
});
