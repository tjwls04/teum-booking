import { chromium, webkit } from "@playwright/test";

// P2-01: the code countdown and the resend wait follow the server, not the device clock. Only the page's Date is
// shifted (kept in sessionStorage so it survives a reload); performance.now() and the server stay real.
async function otpTimer({ browser, origin, access, customer, check, sent }) {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    extraHTTPHeaders: { "x-test-access": access, "x-fixture-address": "127.0.0.60" },
  });
  try {
    await context.addInitScript(() => {
      const Real = Date;
      const skew = () => {
        try {
          return Number(sessionStorage.getItem("test-device-skew")) || 0;
        } catch {
          return 0;
        }
      };
      function deviceDate(...args) {
        if (!new.target) return Real();
        return args.length ? new Real(...args) : new Real(Real.now() + skew());
      }
      Object.setPrototypeOf(deviceDate, Real);
      deviceDate.prototype = Real.prototype;
      deviceDate.now = () => Real.now() + skew();
      globalThis.Date = deviceDate;
    });
    const p = await context.newPage();
    p.setDefaultTimeout(8000);
    const skew = (ms) => p.evaluate((ms) => sessionStorage.setItem("test-device-skew", String(ms)), ms);
    const field = (label) => p.getByLabel(label, { exact: true });
    const resend = p.getByRole("button", { name: /^인증번호 재전송/ });
    const seconds = (text) => {
      const m = text?.match(/(\d+):(\d{2})/);
      return m ? Number(m[1]) * 60 + Number(m[2]) : Number.NaN;
    };
    const read = async () => ({
      expiry: seconds(await p.locator("form small").textContent()),
      resend: seconds(await resend.textContent()),
      enabled: await resend.isEnabled(),
    });
    const within = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
    const fill = async () => {
      await field("이름").fill(customer.name.trim());
      await field("휴대전화 번호").fill(customer.phone);
    };
    await p.goto(`${origin}/book/${customer.slug}/find`);
    await skew(4 * 60_000);
    await p.reload();
    check((await p.evaluate(() => Date.now() - performance.timeOrigin - performance.now())) > 230_000);
    await fill();
    await p.getByRole("button", { name: "인증번호 받기", exact: true }).click();
    await field("인증번호").waitFor();
    const issued = Date.now();
    await sent(1);
    let t = await read();
    console.log("타이머 · 단말 +4분", t.expiry, t.resend, t.enabled);
    check(within(t.expiry, 170, 180) && within(t.resend, 50, 60) && !t.enabled);
    // The clock is set back 8 minutes while the code screen is open.
    await skew(-4 * 60_000);
    await p.waitForTimeout(1500);
    const before = t;
    t = await read();
    console.log("타이머 · 사용 중 -4분 변경", t.expiry, t.resend, t.enabled);
    check(within(t.expiry, before.expiry - 3, before.expiry) && within(t.resend, before.resend - 3, before.resend));
    check(!t.enabled);
    // A reload keeps the flow and re-anchors on the server time of the page, still with the device 4 minutes behind.
    const reloaded = Date.now();
    await p.reload();
    await p.getByText("같은 이름과 휴대전화 번호를 다시 입력해 주세요.").waitFor();
    t = await read();
    const gone = Math.ceil((Date.now() - issued) / 1000);
    console.log("타이머 · 새로고침 복구", t.expiry, t.resend, t.enabled, gone);
    check(within(t.expiry, 180 - gone - 2, 180 - gone + 1) && within(t.resend, 60 - gone - 1, 60 - gone + 3));
    check(!t.enabled && Date.now() - reloaded < 8000);
    // Background: the page is reported hidden, the device clock jumps 10 minutes ahead, then the page returns.
    await p.evaluate(() => {
      for (const [k, v] of [["hidden", true], ["visibilityState", "hidden"]])
        Object.defineProperty(document, k, { configurable: true, get: () => v });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await skew(10 * 60_000);
    await p.waitForTimeout(3000);
    await p.evaluate(() => {
      for (const [k, v] of [["hidden", false], ["visibilityState", "visible"]])
        Object.defineProperty(document, k, { configurable: true, get: () => v });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    t = await read();
    const away = Math.ceil((Date.now() - issued) / 1000);
    console.log("타이머 · 백그라운드 복귀", t.expiry, t.resend, t.enabled, away);
    check(within(t.expiry, 180 - away - 2, 180 - away + 1) && !t.enabled);
    // The resend becomes available only once the server allows it, and the server accepts it.
    await fill();
    await p.waitForFunction(
      () => !document.querySelector("form button[value='resend']")?.disabled,
      undefined,
      { timeout: 70_000, polling: 200 },
    );
    const waited = (Date.now() - issued) / 1000;
    console.log("타이머 · 재전송 가능", waited.toFixed(1));
    check(waited >= 59 && waited <= 63);
    await resend.click();
    const code = await sent(2);
    await p.waitForFunction(() => /\((0:5\d|1:00)\)/.test(document.querySelector("form button[value='resend']")?.textContent ?? ""));
    t = await read();
    console.log("타이머 · 재전송 후", t.expiry, t.resend, t.enabled);
    check(within(t.expiry, 170, 180) && within(t.resend, 50, 60) && !t.enabled);
    check(!(await p.locator("#lookup-message.auth-error").count()));
    await field("인증번호").fill(code);
    await p.getByRole("button", { name: "내 예약 확인하기", exact: true }).click();
    await p.getByRole("button", { name: /상세 보기/ }).first().waitFor();
    await p.getByRole("button", { name: "조회 종료", exact: true }).click();
    await p.getByText("예약 조회를 종료했어요.").waitFor();
  } finally {
    await context.close();
  }
}

// NEW-P2-01: a request or resend whose response is lost is recovered with the same request key. The server
// replays the original result, so the screen must keep that generation's own deadlines instead of restarting
// them. Elapsed time is simulated by moving the stored issue time back (the replay returns it), the device
// clock is shifted as in otpTimer, and every recovery must leave the SMS count and the budget unchanged.
async function otpRecovery({ browser, origin, access, customer, reset, check, sent, query, address }) {
  await reset();
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    extraHTTPHeaders: { "x-test-access": access, "x-fixture-address": address },
  });
  try {
    await context.addInitScript(() => {
      const Real = Date;
      const skew = () => {
        try {
          return Number(sessionStorage.getItem("test-device-skew")) || 0;
        } catch {
          return 0;
        }
      };
      function deviceDate(...args) {
        if (!new.target) return Real();
        return args.length ? new Real(...args) : new Real(Real.now() + skew());
      }
      Object.setPrototypeOf(deviceDate, Real);
      deviceDate.prototype = Real.prototype;
      deviceDate.now = () => Real.now() + skew();
      globalThis.Date = deviceDate;
      const send = window.fetch;
      window.fetch = async (input, init) => {
        const op = window.__testLose;
        if (op && String(input).endsWith(`/api/booking-lookup/${op}`)) {
          window.__testLose = null;
          await (await send(input, init)).text();
          window.__testLost = (window.__testLost || 0) + 1;
          throw new TypeError("Failed to fetch");
        }
        return send(input, init);
      };
    });
    const p = await context.newPage();
    p.setDefaultTimeout(8000);
    const skew = (ms) => p.evaluate((ms) => sessionStorage.setItem("test-device-skew", String(ms)), ms);
    const field = (label) => p.getByLabel(label, { exact: true });
    const resend = p.getByRole("button", { name: /^인증번호 재전송/ });
    const retry = p.getByRole("button", { name: "다시 시도하기", exact: true });
    const seconds = (text) => {
      const m = text?.match(/(\d+):(\d{2})/);
      return m ? Number(m[1]) * 60 + Number(m[2]) : Number.NaN;
    };
    const read = async () => {
      const small = await p.locator("form small").textContent();
      return {
        expiry: seconds(small),
        expired: small?.includes("인증번호가 만료됐어요.") ?? false,
        resend: seconds(await resend.textContent()),
        enabled: await resend.isEnabled(),
      };
    };
    const within = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
    const budget = () => Number(query("select coalesce(sum(used),0) from send_budgets"));
    const fill = async () => {
      await field("이름").fill(customer.name.trim());
      await field("휴대전화 번호").fill(customer.phone);
    };
    // The server handles the request; the browser only sees the connection drop.
    // The browser sends the real request and the server answers; the page then discards the answer as a dropped
    // connection would (wrapped fetch, see the init script). Resolves once the failure message is shown.
    const lose = async (op) => {
      const before = await p.evaluate((op) => {
        window.__testLose = op;
        return window.__testLost || 0;
      }, op);
      return async () => {
        await p.waitForFunction((n) => (window.__testLost || 0) > n, before);
        await p.getByText("인증번호 요청 결과를 확인하지 못했어요.", { exact: false }).waitFor();
      };
    };
    const recovered = () => p.getByRole("button", { name: "내 예약 확인하기", exact: true }).waitFor();
    // Move the latest issue back: both the stored replay result and the flow that verify and resend check.
    const age = (s) =>
      query(
        `begin;update requests set issued_at=issued_at-interval '${s} seconds' where issued_at=(select max(issued_at) from requests);update flows set issued_at=issued_at-interval '${s} seconds';commit;`,
      );
    const start = async () => {
      await p.goto(`${origin}/book/${customer.slug}/find`);
      await fill();
    };
    const ask = () => p.getByRole("button", { name: "인증번호 받기", exact: true }).click();

    // 1·4·5·6: lost twice, recovered after 65 s, device clock +4 min then changed to -4 min, then a reload.
    await p.goto(`${origin}/book/${customer.slug}/find`);
    await skew(4 * 60_000);
    await start();
    let lost = await lose("request");
    await ask();
    await lost();
    const issued = Date.now();
    await sent(1);
    check(budget() === 2);
    await skew(-4 * 60_000);
    lost = await lose("request");
    await retry.click();
    await lost();
    age(65);
    await retry.click();
    await recovered();
    let t = await read();
    let gone = (Date.now() - issued) / 1000 + 65;
    console.log("복구 · 발급 응답 유실 후 65초", t.expiry, t.resend, t.enabled, gone.toFixed(1));
    check(within(t.expiry, 180 - gone - 2, 180 - gone + 1) && t.enabled && !t.expired);
    check(Number(query("select count(*) from requests")) === 1 && budget() === 2);
    await p.reload();
    await p.getByText("같은 이름과 휴대전화 번호를 다시 입력해 주세요.").waitFor();
    t = await read();
    gone = (Date.now() - issued) / 1000 + 65;
    console.log("복구 · 직후 새로고침", t.expiry, t.enabled, gone.toFixed(1));
    check(within(t.expiry, 180 - gone - 2, 180 - gone + 1) && t.enabled);
    await new Promise((r) => setTimeout(r, 1500));
    await p.reload();
    await p.getByText("같은 이름과 휴대전화 번호를 다시 입력해 주세요.").waitFor();
    check(Number(query("select count(*) from requests")) === 1 && budget() === 2);
    await sent(1);

    // 2: lost, recovered after 190 s: expired, and the resend the screen offers is accepted.
    await reset();
    await p.evaluate(() => sessionStorage.clear());
    await start();
    lost = await lose("request");
    await ask();
    await lost();
    await sent(1);
    age(190);
    await retry.click();
    await recovered();
    t = await read();
    console.log("복구 · 발급 응답 유실 후 190초", t.expiry, t.expired, t.enabled);
    check(t.expired && t.enabled && budget() === 2);
    await resend.click();
    await sent(2);
    await p.waitForFunction(() => /\((0:5\d|1:00)\)/.test(document.querySelector("form button[value='resend']")?.textContent ?? ""));
    t = await read();
    check(within(t.expiry, 170, 180) && !t.enabled && budget() === 4);

    // 3·7: recovered 57 s after issue, the resend opens at the server's 60 s and is accepted; that resend is
    // then lost and recovered 177 s after its own issue: its deadline, not a new one, ends about 3 s later.
    await reset();
    await p.evaluate(() => sessionStorage.clear());
    await start();
    lost = await lose("request");
    await ask();
    await lost();
    await sent(1);
    age(57);
    const back = Date.now();
    await retry.click();
    await recovered();
    t = await read();
    console.log("복구 · 재전송 경계 직전", t.expiry, t.resend, t.enabled);
    check(!t.enabled && within(t.resend, 1, 3));
    await p.waitForFunction(() => !document.querySelector("form button[value='resend']")?.disabled, undefined, {
      timeout: 6000,
      polling: 100,
    });
    const opened = (Date.now() - back) / 1000;
    console.log("복구 · 재전송 가능까지", opened.toFixed(1));
    check(opened >= 1 && opened <= 4.5);
    lost = await lose("resend");
    await resend.click();
    await lost();
    await sent(2);
    check(budget() === 4);
    age(177);
    const late = Date.now();
    await retry.click();
    await recovered();
    t = await read();
    console.log("복구 · 재전송 응답 유실 후 177초", t.expiry, t.expired, t.enabled);
    check(within(t.expiry, 1, 3) && t.enabled && budget() === 4);
    await p.getByText("인증번호가 만료됐어요. 다시 받아 주세요.").waitFor({ timeout: 6000 });
    const ended = (Date.now() - late) / 1000;
    console.log("복구 · 만료 표시까지", ended.toFixed(1));
    check(ended >= 1 && ended <= 4.5);
    check(Number(query("select count(*) from requests")) === 2 && budget() === 4);
    await sent(2);
  } finally {
    await context.close();
  }
}

export async function lookupUI({ origin, access, customer, reset, check, sent, query }) {
  for (const engine of [chromium, webkit]) {
    await reset();
    const browser = await engine.launch();
    try {
      console.log(engine.name(), "인증번호 타이머");
      await otpTimer({ browser, origin, access, customer, check, sent });
      console.log(engine.name(), "인증번호 타이머 통과");
      console.log(engine.name(), "응답 유실 복구 타이머");
      await otpRecovery({ browser, origin, access, customer, reset, check, sent, query, address: "127.0.0.61" });
      console.log(engine.name(), "응답 유실 복구 타이머 통과");
      await reset();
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
