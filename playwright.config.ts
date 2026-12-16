import { defineConfig, devices } from "@playwright/test";

// `npm run test:e2e`가 로컬 Supabase 확인, Next.js 빌드·시작, 환경 변수 주입을 맡는다.
// 이 값이 없으면 서버나 DB 대상을 알 수 없으므로 직접 실행을 거부한다.
const baseURL = process.env.E2E_BASE_URL;
if (!baseURL || !process.env.E2E_RUN_ID) {
  throw new Error("E2E는 npm run test:e2e로 실행하세요. 로컬 Supabase와 서버 설정이 필요합니다.");
}

export default defineConfig({
  testDir: "./tests/e2e",
  // 실패 시 trace·스크린샷은 로컬 test-results에만 남긴다. 저장소와 CI 아티팩트에는 올리지 않는다.
  outputDir: "./test-results/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // 한 파일의 테스트는 순서대로, 파일끼리만 병렬 실행한다. 워커마다 독립 사업자·샵을 만든다.
  fullyParallel: false,
  workers: 2,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["github"]] : [["list"]],
  use: {
    baseURL,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec\.ts/ },
  ],
});
