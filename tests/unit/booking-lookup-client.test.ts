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
it("NEW-P2-01 발급 응답의 현재 서버 시각은 헤더로 받고 영수증 본문에는 넣지 않는다", async () => {
  storage();
  vi.stubGlobal("navigator", {});
  const receipt = {
    status: "accepted",
    flow: "00000000-0000-4000-8000-000000000001",
    generation: 1,
    expiresAt: "2026-12-21T03:03:00.000Z",
    resendAt: "2026-12-21T03:01:00.000Z",
    message: "안내",
  };
  // A replay of a code issued at 03:00:00, answered at 03:01:05.
  const post = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(receipt), {
        status: 202,
        headers: { "Content-Type": "application/json", "X-Lookup-Server-Time": "2026-12-21T03:01:05.000Z" },
      }),
  );
  vi.stubGlobal("fetch", post);
  const c = lookupClient("shop", () => {});
  try {
    const times: (string | null)[] = [];
    const result = await c.request(
      { name: "시험", phone: "01000000000" },
      { flow: receipt.flow, generation: 1, requestKey: "key" },
      (at) => times.push(at),
    );
    expect(result).toEqual(receipt);
    expect(times).toEqual(["2026-12-21T03:01:05.000Z"]);
    expect(post).toHaveBeenCalledTimes(1);
    expect(String(post.mock.calls[0]?.[0])).toBe("/api/booking-lookup/request");
  } finally {
    c.dispose();
  }
});
