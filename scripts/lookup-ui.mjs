import { chromium, webkit } from "@playwright/test";

export async function lookupUI({ origin, access, customer, reset, check, sent, query }) {
  for (const engine of [chromium, webkit]) {
    await reset();
    const browser = await engine.launch();
    try {
      const context = await browser.newContext({
        ignoreHTTPSErrors: true,
        locale: "ko-KR",
        timezoneId: "Asia/Seoul",
        extraHTTPHeaders: { "x-test-access": access, "x-fixture-address": "127.0.0.59" },
      });
      const p = await context.newPage();
      p.setDefaultTimeout(8000);
      await p.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
      const by = (name) => p.getByRole("button", { name, exact: true });
      const field = (label) => p.getByLabel(label, { exact: true });
      const enter = () => p.getByRole("link", { name: /내 예약 찾기/ }).click();
      const item = p.getByRole("button", { name: /상세 보기/ });
      const url = `${origin}/book/${customer.slug}`;
      const layout = async () => {
        for (const width of [320, 360, 390, 412, 768, 1024, 1440, 844, 390]) {
          await p.setViewportSize({ width, height: width === 844 ? 390 : 844 });
          const ok = await p.evaluate(() => {
            const doc = document.documentElement;
            doc.style.fontSize = window.innerWidth === 360 ? "200%" : "";
            const root = document.querySelector("dialog[open]") || document.querySelector("main");
            const buttons = [...root.querySelectorAll("a,button")]
              .map((b) => b.getBoundingClientRect())
              .filter((b) => b.width);
            return (
              doc.scrollWidth <= innerWidth &&
              root.scrollWidth <= root.clientWidth + 1 &&
              buttons.every(
                (b, i) =>
                  b.height >= 43.9 &&
                  b.width >= 43.9 &&
                  buttons
                    .slice(0, i)
                    .every(
                      (a) =>
                        a.bottom <= b.top + 1 ||
                        a.top >= b.bottom - 1 ||
                        a.right <= b.left + 1 ||
                        a.left >= b.right - 1,
                    ),
              )
            );
          });
          if (!ok)
            console.log(
              "배치 검사 실패",
              width,
              await p.evaluate(() => {
                const root = document.querySelector("dialog[open]") || document.querySelector("main");
                return [
                  document.documentElement.scrollWidth,
                  root.scrollWidth,
                  root.clientWidth,
                  ...[...root.querySelectorAll("button,a")].map((x) => [x.offsetWidth, x.offsetHeight]),
                ];
              }),
            );
          check(ok);
        }
      };
      const fill = async () => {
        await field("이름").fill(customer.name.trim());
        await field("휴대전화 번호").fill(customer.phone);
      };
      console.log(engine.name(), "찾기 진입·복귀");
      await p.goto(url);
      const day = query("select (now() at time zone 'Asia/Seoul')::date+2");
      await p.locator(`button[data-date="${day}"]`).click();
      await by("14:00").click();
      await enter();
      await p.getByRole("link", { name: /예약 페이지로 돌아가기/ }).click();
      const restored = p.locator('button[aria-pressed="true"]').filter({ hasText: "14:00" });
      await restored.waitFor();
      // FIND-51: a time taken while away is released with guidance; a failed recheck blocks the next step until
      // retried. Only the browser's view of the slot response changes here; nothing is written to the DB.
      const next = by("예약자 정보 입력");
      const target = Date.parse(`${day}T14:00:00+09:00`);
      const onceForDay = (handle) => {
        let used = false;
        return (route) => {
          if (used || route.request().postDataJSON()?.day !== day) return route.continue();
          used = true;
          return handle(route);
        };
      };
      await enter();
      await p.route(
        "**/api/booking/slots",
        onceForDay(async (route) => {
          const response = await route.fetch();
          const times = await response.json();
          check(Array.isArray(times) && times.some((t) => Date.parse(t) === target));
          await route.fulfill({ response, json: times.filter((t) => Date.parse(t) !== target) });
        }),
      );
      await p.getByRole("link", { name: /예약 페이지로 돌아가기/ }).click();
      await p.getByText("선택한 시간에 예약할 수 없어요. 다른 시간을 선택해 주세요.").waitFor();
      check(!(await restored.count()) && (await next.isDisabled()));
      await p.unroute("**/api/booking/slots");
      await p.reload();
      await p.locator(`button[data-date="${day}"]`).click();
      await by("14:00").click();
      await enter();
      await p.route(
        "**/api/booking/slots",
        onceForDay((route) => route.abort()),
      );
      await p.getByRole("link", { name: /예약 페이지로 돌아가기/ }).click();
      await by("예약 조건 다시 불러오기").waitFor();
      check((await next.isDisabled()) && !(await restored.count()));
      await p.unroute("**/api/booking/slots");
      await by("예약 조건 다시 불러오기").click();
      await by("14:00").click();
      await restored.waitFor();
      check(!(await next.isDisabled()));
      await by("예약자 정보 입력").click();
      await fill();
      await p.getByRole("checkbox").check();
      await by("예약하기").click();
      await p
        .getByRole("dialog")
        .getByText(/나중에 예약을 찾을/)
        .waitFor();
      await layout();
      await by("닫기").click();
      await p.getByRole("dialog").waitFor({ state: "hidden" });
      check(await by("예약하기").evaluate((b) => b === document.activeElement));
      await by("시술·일정 변경").click();
      await enter();
      await by("인증번호 받기").waitFor();
      await layout();
      await fill();
      await by("인증번호 받기").click();
      await field("인증번호").waitFor();
      const otp = await sent();
      await field("인증번호").fill("012345");
      check((await field("인증번호").inputValue()) === "012345");
      await layout();
      await field("인증번호").fill(otp);
      await by("내 예약 확인하기").click();
      await item.first().waitFor();
      check((await item.count()) === 2);
      check(
        await p.evaluate(
          ({ phone, name, otp }) =>
            [sessionStorage, localStorage].every((s) =>
              [phone, name, otp].every((v) => !JSON.stringify(s).includes(v)),
            ),
          { ...customer, name: customer.name.trim(), otp },
        ),
      );
      await p.reload();
      await item.first().waitFor();
      await p
        .locator("main p")
        .first()
        .evaluate((el) => {
          el.textContent = "길게 쓰는 샵 이름".repeat(6);
        });
      await item
        .first()
        .locator("span")
        .first()
        .evaluate((el) => {
          el.textContent = "시그니처네일".repeat(10);
        });
      await layout();
      await item.first().click();
      await p.locator('h1[data-state="confirmed"]').waitFor();
      await layout();
      check(p.url() === `${url}/find` && !(await by("예약 확인 링크 복사").count()));
      await by("예약 확인 안내 복사").click();
      const copy = await field("예약 확인 안내 전문").inputValue();
      check(
        copy ===
          `[Fixture 예약 확인 안내]\n\n아래 주소를 열고 예약할 때 남긴 이름과 휴대전화 번호를 입력해 주세요.\n문자로 받은 인증번호를 확인하면 예약을 다시 볼 수 있어요.\n\n${url}/find`,
      );
      await by("← 예약 목록").click();
      await item.first().waitFor();
      await p.goto(url);
      await p.goBack();
      await item.first().waitFor();
      await p.route("**/api/booking-lookup/list", (route) => route.abort(), { times: 1 });
      await p.reload();
      await by("예약 목록 다시 확인").waitFor();
      check(!(await item.count()) && !(await p.getByText(/일치하는 예약이 없어요/).count()));
      await by("예약 목록 다시 확인").click();
      await item.first().waitFor();
      query("delete from session_bookings");
      await p.reload();
      await p.getByText(/일치하는 예약이 없어요/).waitFor();
      await by("조회 종료").click();
      await p.getByText("예약 조회를 종료했어요.").waitFor();
      await p.reload();
      await by("인증번호 받기").waitFor();
      check(!(await item.count()));
      console.log(engine.name(), "화면·인증·복원·상세·복사·종료 통과");
    } finally {
      await browser.close();
    }
  }
  await reset();
}
