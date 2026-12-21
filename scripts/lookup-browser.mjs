import { readFileSync } from "node:fs";
import ts from "typescript";
import { chromium, webkit } from "@playwright/test";

// Serve only the real browser transport to an isolated test document.
const source = ts.transpileModule(
  readFileSync(new URL("../lib/booking-lookup/client.ts", import.meta.url), "utf8"),
  {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  },
).outputText;
export async function sessions({ origin, access, customer, reset, check, sent, query }) {
  for (const engine of [chromium, webkit]) {
    await reset();
    const browser = await engine.launch();
    try {
      const ctx = await browser.newContext({
        ignoreHTTPSErrors: true,
        extraHTTPHeaders: { "x-test-access": access, "x-fixture-address": "127.0.0.9" },
      });
      await ctx.route(`${origin}/transport`, (r) =>
        r.fulfill({ contentType: "text/html", body: "<!doctype html><title>transport</title>" }),
      );
      const init = async (p, slug = customer.slug) => {
        await p.goto(`${origin}/transport`);
        await p.addScriptTag({ content: `var exports={};${source}` });
        await p.evaluate((s) => {
          window.hiddenCount = 0;
          window.c = window.exports.lookupClient(s, () => window.hiddenCount++);
        }, slug);
      };
      const a = await ctx.newPage(),
        b = await ctx.newPage();
      await init(a);
      await init(b, "find-2");
      const call = (p, method, ...args) => p.evaluate(([m, x]) => window.c[m](...x), [method, args]);
      await a.evaluate(() => {
        const raw = window.fetch;
        window.fetch = async (...args) => {
          if (String(args[0]).endsWith("/prepare"))
            await new Promise((r) => {
              window.ready = r;
            });
          const response = await raw(...args);
          if (String(args[0]).endsWith("/verify")) throw Error("lost body");
          return response;
        };
      });
      const first = call(a, "prepare");
      await a.waitForFunction(() => !!window.ready);
      let finished = false;
      const other = call(b, "prepare").then((x) => {
        finished = true;
        return x;
      });
      await b.waitForFunction(async () => (await navigator.locks.query()).pending.length > 0);
      check(!finished);
      await a.evaluate(() => window.ready());
      const pre = await first;
      check(!!(await other).flow && !!pre.flow);
      const contact = { name: customer.name, phone: customer.phone };
      const receipt = await call(a, "request", contact, pre);
      check(receipt.status === "accepted");
      const result = await call(a, "verify", contact, receipt, await sent());
      check(result.status === "authenticated" && result.upcoming.length === 2);
      await init(a);
      check((await call(a, "list")).expiresAt === result.expiresAt);
      check((await call(b, "logout")).status === "unconfirmed");
      check((await call(a, "list")).status === "authenticated");
      await a.evaluate(() => {
        const raw = window.fetch;
        window.fetch = async (...args) => {
          const r = await raw(...args);
          if (String(args[0]).endsWith("/list"))
            await new Promise((resolve) => {
              window.release = resolve;
            });
          return r;
        };
      });
      const late = call(a, "list");
      await a.waitForFunction(() => !!window.release);
      await init(b);
      const second = { ...contact, name: "Other" };
      const receipt2 = await call(b, "request", second, await call(b, "prepare"));
      const newList = await call(b, "verify", second, receipt2, await sent(2));
      check(newList.status === "authenticated" && newList.upcoming.length === 1);
      await a.waitForFunction(() => window.hiddenCount > 0);
      await a.evaluate(() => window.release());
      check((await late).status === "stale");
      check((await call(a, "logout")).status === "unconfirmed");
      check((await call(b, "list")).status === "authenticated");
      await b.evaluate(() => sessionStorage.clear());
      check((await call(b, "logout")).status === "closed");
      check(query("select count(*) from session_bookings") === "0");
      check(!(await ctx.cookies()).some((x) => x.name === "__Host-teum-lookup"));
      await init(b);
      const held = b
        .evaluate(() =>
          navigator.locks.request(
            "teum-lookup",
            () =>
              new Promise(() => {
                window.held = true;
              }),
          ),
        )
        .catch(() => {});
      await b.waitForFunction(() => window.held);
      const waiting = call(a, "prepare");
      await b.close();
      await held;
      check(!!(await waiting).flow);
      await a.evaluate(() => Object.defineProperty(navigator, "locks", { value: undefined }));
      check((await call(a, "prepare")).status === "unsupported");
      console.log(engine.name(), "FIND-13/17/19/66 R-03 N-1 교차 샵 잠금·응답 유실·교체·종료·미지원 통과");
    } finally {
      await browser.close();
    }
  }
  await reset();
}
