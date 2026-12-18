import { randomUUID } from "node:crypto";
import { expect, test } from "./support/fixtures";

const alertWith = (page: import("@playwright/test").Page, text: string) => page.getByRole("alert").filter({ hasText: text });

test("E2E-01 · 사업자 로그인·로그아웃 (AUTH-01·AUTH-05 일부)", async ({ open, tenantA, tenantB }) => {
  const page = await open();
  await page.goto("/auth/login");
  await page.getByLabel("사업자 이메일").fill(tenantA.email);

  // 잘못된 비밀번호는 거절하고 로그인 화면에 머문다.
  await page.getByLabel("비밀번호").fill("wrong-password-1");
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(alertWith(page, "이메일 또는 비밀번호를 확인해 주세요.")).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/login$/);
  expect((await page.context().cookies()).filter((cookie) => cookie.name.startsWith("sb-"))).toHaveLength(0);

  // 올바른 비밀번호는 본인 샵 대시보드로 이동한다. 다른 사업자의 정보는 보이지 않는다.
  await page.getByLabel("비밀번호").fill(tenantA.password);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText(tenantA.shopName, { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "샵 정보" }).click();
  await expect(page).toHaveURL(/\/dashboard\/shop$/);
  await expect(page.getByText(tenantA.email)).toBeVisible();
  await expect(page.getByLabel("샵 이름")).toHaveValue(tenantA.shopName);
  await expect(page.getByText(tenantB.shopName)).toHaveCount(0);

  const session = (await page.context().cookies()).filter((cookie) => cookie.name.startsWith("sb-"));
  expect(session.length).toBeGreaterThan(0);
  for (const cookie of session) expect(cookie.httpOnly, `${cookie.name} HttpOnly`).toBe(true);

  // 새로고침해도 로그인이 유지된다.
  await page.reload();
  await expect(page.getByLabel("샵 이름")).toHaveValue(tenantA.shopName);

  // 로그아웃하면 세션 쿠키가 지워지고 대시보드 접근이 막힌다.
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page).toHaveURL(/\/auth\/login\?notice=signed-out$/);
  await expect(page.getByText("로그아웃했어요.")).toBeVisible();
  expect((await page.context().cookies()).filter((cookie) => cookie.name.startsWith("sb-"))).toHaveLength(0);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page.getByText(tenantA.shopName)).toHaveCount(0);

  // 로그아웃 전에 복사해 둔 세션 쿠키도 서버에서 폐기돼 다시 쓸 수 없다.
  const replay = await open(session.map(({ name, value, domain, path, expires, httpOnly, secure }) => ({
    name, value, domain, path, expires, httpOnly, secure, sameSite: "Lax" as const,
  })));
  await replay.goto("/dashboard");
  await expect(replay).toHaveURL(/\/auth\/login$/);
  await expect(replay.getByText(tenantA.email)).toHaveCount(0);
});

test("E2E-02 · 인증되지 않은 사업자의 대시보드 접근 차단 (AUTH-05 일부)", async ({ open, tenantA }) => {
  const anonymous = await open();
  const paths = [
    "/dashboard",
    "/dashboard/schedule",
    "/dashboard/schedule/new",
    "/dashboard/deposits",
    "/dashboard/services",
    "/dashboard/hours",
    "/dashboard/policy",
    "/dashboard/notifications",
    `/dashboard/schedule/${randomUUID()}`,
    `/dashboard/deposits/${randomUUID()}`,
  ];
  for (const path of paths) {
    await anonymous.goto(path);
    await expect(anonymous, path).toHaveURL(/\/auth\/login$/);
    await expect(anonymous.getByRole("heading", { level: 1, name: "사업자 로그인" })).toBeVisible();
    await expect(anonymous.getByText(tenantA.shopName)).toHaveCount(0);
  }

  // 위조한 세션 쿠키도 로그인 화면으로 돌려보낸다.
  const [real] = tenantA.cookies;
  const forged = await open([{ ...real, value: "base64-forged-session" }]);
  await forged.goto("/dashboard/schedule");
  await expect(forged).toHaveURL(/\/auth\/login$/);
  await expect(forged.getByText(tenantA.email)).toHaveCount(0);
});
