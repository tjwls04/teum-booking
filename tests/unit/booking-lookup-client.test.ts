import { afterEach, expect, it, vi } from "vitest";
import { lookupClient } from "../../lib/booking-lookup/client";

afterEach(() => vi.unstubAllGlobals());
function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}
it("R-03 잠금 미지원 시 쿠키 변경을 요청하지 않는다", async () => {
  storage();
  vi.stubGlobal("navigator", {});
  const post = vi.fn();
  vi.stubGlobal("fetch", post);
  const c = lookupClient("shop", () => {});
  try {
    expect(await c.prepare()).toEqual({ status: "unsupported" });
    expect(
      (await c.verify({ name: "시험", phone: "01000000000" }, { flow: "test", generation: 1 }, "123456"))
        .status,
    ).toBe("unsupported");
    expect(post).not.toHaveBeenCalled();
  } finally {
    c.dispose();
  }
});
it("FIND-66 중단된 준비 요청은 잠금을 해제하고 종료 대상이 없으면 쿠키를 건드리지 않는다", async () => {
  storage();
  let held = false;
  const request = vi.fn(async (_name: string, work: () => Promise<unknown>) => {
    held = true;
    try {
      return await work();
    } finally {
      held = false;
    }
  });
  vi.stubGlobal("navigator", { locks: { request } });
  const post = vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError"));
  vi.stubGlobal("fetch", post);
  const c = lookupClient("shop", () => {});
  try {
    expect(await c.prepare()).toEqual({ status: "unavailable" });
    expect(held).toBe(false);
    expect(await c.logout()).toEqual({ status: "unconfirmed" });
    expect(post).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    c.dispose();
  }
});
