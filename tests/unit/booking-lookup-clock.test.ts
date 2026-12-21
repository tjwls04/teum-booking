import { afterEach, describe, expect, it, vi } from "vitest";
import { leftAtEarliest, leftAtLatest, serverClock } from "../../lib/booking-lookup/clock";

// P2-01: a code issued at serverNow expires 3 minutes later and may be resent after 60 seconds. The browser sent
// the request at performance.now() 1000 and received the answer at 1400.
const serverNow = "2026-12-21T03:00:00.000Z";
const expiresAt = "2026-12-21T03:03:00.000Z";
const resendAt = "2026-12-21T03:01:00.000Z";
const clock = serverClock(serverNow, 1000, 1400);

afterEach(() => vi.useRealTimers());

describe("서버 시각과 단조 시계로 인증번호 시간 계산", () => {
  it("만료는 늦게 잡은 서버 시각, 재전송은 이르게 잡은 서버 시각으로 센다", () => {
    expect(clock).toEqual({ server: Date.parse(serverNow), from: 1000, to: 1400 });
    if (!clock) throw Error();
    expect(leftAtLatest(expiresAt, clock, 1400)).toBe(180_000 - 400);
    expect(leftAtEarliest(resendAt, clock, 1400)).toBe(60_000);
    // The resend opens 60 s after receipt; the expiry is counted from the request start, 0.4 s earlier.
    expect(leftAtEarliest(resendAt, clock, 61_400)).toBe(0);
    expect(leftAtLatest(expiresAt, clock, 61_400)).toBe(119_600);
    expect(leftAtLatest(expiresAt, clock, 180_600)).toBe(400);
    expect(leftAtLatest(expiresAt, clock, 181_000)).toBe(0);
  });

  it.each([
    ["단말 +4분", 4 * 60_000],
    ["단말 -4분", -4 * 60_000],
    ["단말 +10시간", 10 * 3_600_000],
  ])("%s이어도 결과가 같다", (_, skew) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse(serverNow) + skew);
    const skewed = serverClock(serverNow, 1000, 1400);
    if (!skewed) throw Error();
    expect(leftAtLatest(expiresAt, skewed, 31_400)).toBe(150_000 - 400);
    expect(leftAtEarliest(resendAt, skewed, 31_400)).toBe(30_000);
    // The device clock changing while the screen is open does not move either countdown.
    vi.setSystemTime(Date.parse(serverNow) - skew);
    expect(leftAtLatest(expiresAt, skewed, 31_400)).toBe(150_000 - 400);
    expect(leftAtEarliest(resendAt, skewed, 31_400)).toBe(30_000);
  });

  it("새로고침 뒤에는 페이지의 서버 시각을 탐색 시작(0)과 화면 준비 시점 사이로 본다", () => {
    const page = serverClock("2026-12-21T03:00:20.000Z", 0, 900);
    if (!page) throw Error();
    expect(leftAtLatest(expiresAt, page, 900)).toBe(160_000 - 900);
    expect(leftAtEarliest(resendAt, page, 900)).toBe(40_000);
  });

  it.each([
    [undefined, 0, 1],
    ["", 0, 1],
    ["not a time", 0, 1],
    [1_766_286_000_000, 0, 1],
    [serverNow, 2, 1],
    [serverNow, Number.NaN, 1],
  ])("잘못된 기준은 쓰지 않는다 %#", (value, from, to) => {
    expect(serverClock(value, from, to)).toBeUndefined();
  });

  // NEW-P2-01: a lost answer recovered with the same request key returns the original deadlines; the clock is
  // anchored on the server time of the recovering answer (header), sent at 1000 and received at 1400.
  const recovered = (afterSeconds: number) => serverClock(new Date(Date.parse(serverNow) + afterSeconds * 1000).toISOString(), 1000, 1400);

  it("발급 응답 유실 65초 뒤 복구하면 약 115초 남고 재전송할 수 있다", () => {
    const at = recovered(65);
    if (!at) throw Error();
    expect(leftAtLatest(expiresAt, at, 1400)).toBe(115_000 - 400);
    expect(leftAtEarliest(resendAt, at, 1400)).toBe(-5_000);
  });

  it("발급 응답 유실 190초 뒤 복구하면 만료이고 재전송할 수 있다", () => {
    const at = recovered(190);
    if (!at) throw Error();
    expect(leftAtLatest(expiresAt, at, 1400)).toBeLessThanOrEqual(0);
    expect(leftAtEarliest(resendAt, at, 1400)).toBeLessThanOrEqual(0);
  });

  it("같은 요청키를 여러 번 복구해도 기한은 늘지 않는다", () => {
    // Each replay carries the same deadlines; a later recovery only leaves less time.
    const left = [10, 65, 120, 179].map((s) => {
      const at = recovered(s);
      if (!at) throw Error();
      return leftAtLatest(expiresAt, at, 1400);
    });
    expect(left).toEqual([170_000 - 400, 115_000 - 400, 60_000 - 400, 1_000 - 400]);
  });

  it("재전송·만료 경계: 서버가 허용하기 전에는 재전송을 열지 않고 만료를 넘겨 표시하지 않는다", () => {
    const at = recovered(57);
    if (!at) throw Error();
    // Resend: the server allows it from 03:01:00, at the earliest 3 s after the answer arrived (1400).
    expect(leftAtEarliest(resendAt, at, 4399)).toBe(1);
    expect(leftAtEarliest(resendAt, at, 4400)).toBe(0);
    // Expiry: counted from the request start (1000), so it ends 0.4 s early rather than late.
    expect(leftAtLatest(expiresAt, at, 124_000)).toBe(0);
    expect(leftAtLatest(expiresAt, at, 123_999)).toBe(1);
  });
});
