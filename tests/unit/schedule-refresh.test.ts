import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { watchSchedule } from "../../lib/dashboard/schedule-refresh";

const url = "/dashboard/schedule/data?date=2026-12-17";
const emptySchedule = { bookings: [], blocks: [], summary: {} };
let page: EventTarget & { hidden: boolean };
let browser: EventTarget;

beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { hidden: false });
  browser = new EventTarget();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", browser);
});

afterEach(() => vi.useRealTimers());

test("보이는 일정은 처음과 30초 뒤 조회하고 숨은 동안 중단했다가 즉시 재개한다", async () => {
  const fetchSchedule = vi.fn(() => Promise.resolve(Response.json(emptySchedule)));
  vi.stubGlobal("fetch", fetchSchedule);
  const update = vi.fn();
  const watcher = watchSchedule(url, update);

  await vi.advanceTimersByTimeAsync(0);
  expect(update).toHaveBeenLastCalledWith({ kind: "ready", schedule: emptySchedule });
  await vi.advanceTimersByTimeAsync(29_999);
  expect(fetchSchedule).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fetchSchedule).toHaveBeenCalledTimes(2);

  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  browser.dispatchEvent(new Event("focus"));
  await vi.advanceTimersByTimeAsync(90_000);
  expect(fetchSchedule).toHaveBeenCalledTimes(2);

  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  browser.dispatchEvent(new Event("focus"));
  await vi.advanceTimersByTimeAsync(0);
  expect(fetchSchedule).toHaveBeenCalledTimes(3);

  watcher.stop();
  browser.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetchSchedule).toHaveBeenCalledTimes(3);
});

test("조회 오류나 빈 성공 본문을 알리고 연결 복구와 재시도를 받는다", async () => {
  const fetchSchedule = vi.fn()
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json(emptySchedule));
  vi.stubGlobal("fetch", fetchSchedule);
  const update = vi.fn();
  const watcher = watchSchedule(url, update);

  await vi.advanceTimersByTimeAsync(0);
  expect(update).toHaveBeenLastCalledWith({ kind: "unavailable" });
  browser.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(0);
  expect(update).toHaveBeenLastCalledWith({ kind: "unavailable" });
  await watcher.refresh();
  expect(update).toHaveBeenLastCalledWith({ kind: "ready", schedule: emptySchedule });
  watcher.stop();
});

test("중단한 응답은 버리고 한 번에 하나의 갱신만 시작한다", async () => {
  const oldResponse = Promise.withResolvers<Response>();
  const fetchSchedule = vi.fn<typeof fetch>()
    .mockReturnValueOnce(oldResponse.promise)
    .mockResolvedValueOnce(Response.json(emptySchedule));
  vi.stubGlobal("fetch", fetchSchedule);
  const update = vi.fn();
  const watcher = watchSchedule(url, update);
  await watcher.refresh();
  expect(fetchSchedule).toHaveBeenCalledTimes(1);

  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  expect(fetchSchedule.mock.calls[0][1]?.signal?.aborted).toBe(true);
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  oldResponse.resolve(new Response(null, { status: 401 }));
  await vi.advanceTimersByTimeAsync(0);
  expect(update).toHaveBeenCalledExactlyOnceWith({ kind: "ready", schedule: emptySchedule });
  watcher.stop();
});

test("응답이 멈추면 읽기를 끝내고 다음 주기에 다시 조회한다", async () => {
  const fetchSchedule = vi.fn<typeof fetch>()
    .mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
    }))
    .mockResolvedValueOnce(Response.json(emptySchedule));
  vi.stubGlobal("fetch", fetchSchedule);
  const update = vi.fn();
  const watcher = watchSchedule(url, update);

  await vi.advanceTimersByTimeAsync(10_000);
  expect(update).toHaveBeenLastCalledWith({ kind: "unavailable" });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(update).toHaveBeenLastCalledWith({ kind: "ready", schedule: emptySchedule });
  watcher.stop();
});

test.each([401, 403])("권한을 잃으면 새로 표시하거나 재시도해도 갱신하지 않는다 (%i)", async (status) => {
  const fetchSchedule = vi.fn(() => Promise.resolve(new Response(null, { status })));
  vi.stubGlobal("fetch", fetchSchedule);
  const update = vi.fn();
  const watcher = watchSchedule(url, update);
  await vi.advanceTimersByTimeAsync(0);
  expect(update).toHaveBeenCalledExactlyOnceWith({ kind: "unauthorized" });
  browser.dispatchEvent(new Event("focus"));
  await watcher.refresh();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetchSchedule).toHaveBeenCalledTimes(1);
});
