import { describe, expect, it } from "vitest";
import { bookingTerms, type Catalog, type PublicService, seoulClock, seoulDateTime, validSlug, validToken, won } from "../../lib/booking/types";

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

// WEB-06: 동의 대상 조건이 같으면 지문이 같아 기존 동의를 유지하고, 하나라도 바뀌면 재확인한다.
describe("bookingTerms", () => {
  const catalog: Catalog = {
    name: "샵", today: "2026-12-17", lastDay: "2027-03-17", policyRevision: 3, cancellationPolicy: "시작 전까지 취소",
    depositPolicy: "이체 후 알려 주세요", depositAccountRevision: null, reportMinutes: 60, cancellationMinutes: 0, services: [],
  };
  const service: PublicService = {
    id: "s1", name: "커트", description: "설명", revision: 1, duration: 30, buffer: 15, price: 30000, deposit: 5000,
  };
  const terms = bookingTerms(catalog, service);

  it.each<[string, Partial<Catalog>, Partial<PublicService>]>([
    ["시술 이름·설명·버전", {}, { name: "새 이름", description: "새 설명", revision: 9 }],
    ["영업시간 등으로 오른 정책 버전", { policyRevision: 4, today: "2026-12-18" }, {}],
  ])("%s이 바뀌어도 같다", (_name, catalogChange, serviceChange) => {
    expect(bookingTerms({ ...catalog, ...catalogChange }, { ...service, ...serviceChange })).toBe(terms);
  });

  it.each<[string, Partial<Catalog>, Partial<PublicService>]>([
    ["가격", {}, { price: 35000 }],
    ["예약금", {}, { deposit: 3000 }],
    ["시술 시간", {}, { duration: 45 }],
    ["준비 시간", {}, { buffer: 30 }],
    ["예약금 안내", { depositPolicy: "다른 안내" }, {}],
    ["예약금 입금 및 알림 기한", { reportMinutes: 30 }, {}],
    ["직접 취소 마감", { cancellationMinutes: 120 }, {}],
    ["취소 안내", { cancellationPolicy: "당일 취소 불가" }, {}],
  ])("%s이 바뀌면 달라진다", (_name, catalogChange, serviceChange) => {
    expect(bookingTerms({ ...catalog, ...catalogChange }, { ...service, ...serviceChange })).not.toBe(terms);
  });

  it("예약금 없는 시술은 사용하지 않는 예약금 안내 변경에 영향받지 않는다", () => {
    const free = { ...service, deposit: 0 };
    expect(bookingTerms({ ...catalog, depositPolicy: "다른 안내", reportMinutes: 10 }, free)).toBe(bookingTerms(catalog, free));
  });
});
