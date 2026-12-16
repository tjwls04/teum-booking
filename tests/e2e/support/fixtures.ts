import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { type Cookie, createTenant, type Tenant } from "./tenant";

type Open = (cookies?: Cookie[]) => Promise<Page>;

/**
 * 워커마다 사업자 A·B(각자의 샵·시술)를 한 번 만든다. 테스트는 claimDay()로 서로 다른 날짜를 써서
 * 같은 워커의 다른 테스트와 시간이 겹치지 않는다. 데이터 정리는 npm run test:e2e가 실행 접두사로 한다.
 */
export const test = base.extend<{ open: Open }, { tenantA: Tenant; tenantB: Tenant }>({
  tenantA: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright은 첫 인자의 구조 분해로 필요한 fixture를 판단한다.
    async ({}, use, workerInfo) => {
      await use(await createTenant(`w${workerInfo.workerIndex}a`));
    },
    { scope: "worker" },
  ],
  tenantB: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright은 첫 인자의 구조 분해로 필요한 fixture를 판단한다.
    async ({}, use, workerInfo) => {
      await use(await createTenant(`w${workerInfo.workerIndex}b`));
    },
    { scope: "worker" },
  ],
  // 새 브라우저 컨텍스트(쿠키·저장소 분리). 프로젝트의 기기 에뮬레이션을 그대로 적용한다.
  open: async ({ browser }, use, testInfo) => {
    const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, timezoneId, baseURL } = testInfo.project.use;
    const contexts: BrowserContext[] = [];
    await use(async (cookies) => {
      const context = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, timezoneId, baseURL });
      contexts.push(context);
      if (cookies) await context.addCookies(cookies);
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

export { expect };
