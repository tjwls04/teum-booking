import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { appLinkFromMail, deleteMailTo, waitForMail } from "./support/mail";
import { admin, runId } from "./support/tenant";

const alertWith = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });

test("E2E-14 · 사업자 가입·메일 인증·첫 샵 등록 (AUTH-01·AUTH-03 일부)", async ({ open }) => {
  const tag = randomBytes(3).toString("hex");
  const email = `e2e-${runId}-signup-${tag}@example.test`;
  const password = `E2e-${randomBytes(10).toString("hex")}`;
  const slug = `e2e-${runId}-signup-${tag}`;
  const page = await open();

  try {
    // 가입하면 로컬 메일함으로 인증 메일이 온다. 인증 전에는 로그인할 수 없다.
    await page.goto("/auth/signup");
    await page.getByLabel("사업자 이메일").fill(email);
    await page.getByLabel("비밀번호", { exact: true }).fill(password);
    await page.getByLabel("비밀번호 확인").fill(password);
    await page.getByRole("button", { name: "가입하기" }).click();
    await expect(page.getByRole("status").filter({ hasText: "확인 메일이 도착합니다" })).toBeVisible();

    await page.goto("/auth/login");
    await page.getByLabel("사업자 이메일").fill(email);
    await page.getByLabel("비밀번호").fill(password);
    await page.getByRole("button", { name: "로그인" }).click();
    await expect(alertWith(page, "이메일 인증을 완료한 뒤 로그인해 주세요.")).toBeVisible();
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/auth\/login$/);

    // 메일 링크를 여는 것만으로는 인증되지 않고, 확인 화면에서 명시적으로 제출해야 한다.
    const link = appLinkFromMail((await waitForMail(email)).HTML);
    await page.goto(link);
    await expect(page).toHaveURL(/\/auth\/confirm$/);
    expect(page.url()).not.toContain("token_hash");
    const before = await admin.auth.admin.listUsers({ perPage: 200 });
    expect(before.data.users.find((user) => user.email === email)?.email_confirmed_at).toBeFalsy();
    await page.getByRole("button", { name: "이메일 인증 완료하기" }).click();
    await expect(page).toHaveURL(/\/auth\/login\?notice=confirmed$/);
    await expect(page.getByText("이메일 인증을 완료했어요.")).toBeVisible();
    expect((await page.context().cookies()).filter((cookie) => cookie.name.startsWith("sb-"))).toHaveLength(0);
    const after = await admin.auth.admin.listUsers({ perPage: 200 });
    expect(after.data.users.find((user) => user.email === email)?.email_confirmed_at).toBeTruthy();

    // 같은 링크는 다시 쓸 수 없다.
    await page.goto(link);
    await page.waitForURL(/\/auth\/(confirm|link-invalid)$/);
    if (page.url().endsWith("/auth/confirm")) await page.getByRole("button", { name: "이메일 인증 완료하기" }).click();
    await expect(page).toHaveURL(/\/auth\/link-invalid$/);

    // 인증 뒤 로그인하면 샵이 없는 대시보드에서 첫 샵을 등록한다.
    await page.goto("/auth/login");
    await page.getByLabel("사업자 이메일").fill(email);
    await page.getByLabel("비밀번호").fill(password);
    await page.getByRole("button", { name: "로그인" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/dashboard/shop");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1, name: "샵 등록" })).toBeVisible();
    await page.getByLabel("샵 이름").fill(`E2E 가입 샵 ${tag}`);
    await page.getByLabel("예약 링크 주소").fill(slug);
    await page.getByRole("button", { name: "샵 등록하기" }).click();
    await expect(page.getByRole("status").filter({ hasText: "저장했어요." })).toBeVisible();
    await page.getByRole("link", { name: "샵 정보" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "샵 정보" })).toBeVisible();
    await expect(page.getByLabel("예약 링크 주소")).toHaveValue(slug);
    await expect(page.getByRole("link", { name: "예약 링크 열기" })).toHaveAttribute("href", `/book/${slug}`);
  } finally {
    await deleteMailTo(email);
  }
});
