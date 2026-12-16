import { describe, expect, it } from "vitest";
import { seoulClock, seoulDateTime, validSlug, validToken, won } from "../../lib/booking/types";

// WEB-01/SEC-03 입력층, WEB-03·WEB-04 표시. 금액 규칙의 정본은 DB이고 여기는 서식만 확인한다.
describe("validSlug", () => {
  it.each(["shop", "my-shop-1", "a", "123"])("%s를 허용한다", (slug) => {
    expect(validSlug(slug)).toBe(true);
  });

  it.each(["", "-shop", "shop-", "my--shop", "My-Shop", "my_shop", "my shop", "상점", "a".repeat(61)])(
    "%j는 거절한다",
    (slug) => {
      expect(validSlug(slug)).toBe(false);
    },
  );

  it("60자 경계는 허용한다", () => {
    expect(validSlug("a".repeat(60))).toBe(true);
  });

  it.each([null, undefined, 1, {}])("문자열이 아닌 %j는 거절한다", (value) => {
    expect(validSlug(value)).toBe(false);
  });
});

describe("validToken", () => {
  const token = "0123456789abcdef".repeat(4);

  it("소문자 16진수 64자만 허용한다", () => {
    expect(validToken(token)).toBe(true);
  });

  it.each([token.slice(1), `${token}0`, token.toUpperCase(), `${token.slice(1)}g`, ` ${token.slice(1)}`, "", null, 5])(
    "%j는 거절한다",
    (value) => {
      expect(validToken(value)).toBe(false);
    },
  );
});

describe("won", () => {
  it("천 단위 쉼표와 '원'을 붙인다", () => {
    expect(won(0)).toBe("0원");
    expect(won(5000)).toBe("5,000원");
    expect(won(30000)).toBe("30,000원");
    expect(won(1234567)).toBe("1,234,567원");
  });
});

describe("서울 시각 표시", () => {
  it("seoulClock은 UTC 시각을 서울 24시간제로 표시한다", () => {
    expect(seoulClock("2026-12-16T01:30:00Z")).toBe("10:30");
    expect(seoulClock("2026-12-15T15:00:00Z")).toBe("00:00");
    expect(seoulClock("2026-12-16T14:45:00Z")).toBe("23:45");
  });

  it("seoulDateTime은 서울 날짜·시각을 한국어로 표시한다", () => {
    const text = seoulDateTime("2026-12-15T15:30:00Z");
    expect(text).toContain("2026년 12월 16일");
    expect(text).toContain("12:30");
  });
});
