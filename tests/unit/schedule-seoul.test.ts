import { describe, expect, it } from "vitest";
import {
  addDays,
  getRange,
  overlapsDay,
  seoulDay,
  startsInSeoul,
  validDay,
  weekday,
} from "../../lib/dashboard/schedule";

// WEB-03 (서울 자정 경계), OWN-07 (일·주·월 범위), OWN-01 (입력 형식). 날짜 판정 규칙은 DB가 정본이다.
describe("validDay", () => {
  it.each(["2026-12-16", "2028-02-29", "2099-12-31"])("실제 달력 날짜 %s를 허용한다", (day) => {
    expect(validDay(day)).toBe(true);
  });

  it.each([
    "2026-02-30",
    "2027-02-29",
    "2026-13-01",
    "2026-1-1",
    "2026-12-16T00:00",
    " 2026-12-16",
    "1999-12-31",
    "2100-01-01",
    "",
  ])("%j는 거절한다", (day) => {
    expect(validDay(day)).toBe(false);
  });

  it.each([null, undefined, 20261216, {}, ["2026-12-16"]])("문자열이 아닌 값 %j는 거절한다", (value) => {
    expect(validDay(value)).toBe(false);
  });
});

describe("seoulDay", () => {
  it("UTC 14:59:59.999는 서울 같은 날, 15:00은 다음 날이다", () => {
    expect(seoulDay(new Date("2026-12-15T14:59:59.999Z"))).toBe("2026-12-15");
    expect(seoulDay(new Date("2026-12-15T15:00:00.000Z"))).toBe("2026-12-16");
  });

  it("연말 UTC 시각이 서울에서는 해를 넘긴다", () => {
    expect(seoulDay(new Date("2026-12-31T15:00:00Z"))).toBe("2027-01-01");
  });

  it("기기 시간대와 무관하게 같은 결과를 낸다", () => {
    expect(seoulDay(new Date("2026-06-30T23:30:00+09:00"))).toBe("2026-06-30");
  });
});

describe("addDays / weekday", () => {
  it("월·연·윤년 경계를 넘는다", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-16", 0)).toBe("2026-12-16");
  });

  it("월요일 0 ~ 일요일 6으로 센다", () => {
    expect(weekday("2026-12-14")).toBe(0);
    expect(weekday("2026-12-16")).toBe(2);
    expect(weekday("2026-12-20")).toBe(6);
  });
});

describe("getRange", () => {
  it("일 단위는 하루와 앞뒤 날짜를 반환한다", () => {
    expect(getRange("2026-12-16", "day")).toEqual({
      from: "2026-12-16",
      until: "2026-12-17",
      previous: "2026-12-15",
      next: "2026-12-17",
    });
  });

  it("주 단위는 월요일에 시작한다 (수요일, 일요일, 월요일 입력)", () => {
    const week = {
      from: "2026-12-14",
      until: "2026-12-21",
      previous: "2026-12-07",
      next: "2026-12-21",
    };
    expect(getRange("2026-12-16", "week")).toEqual(week);
    expect(getRange("2026-12-20", "week")).toEqual(week);
    expect(getRange("2026-12-14", "week")).toEqual(week);
  });

  it("월 단위는 1일부터 다음 달 1일 전까지, 연도를 넘긴다", () => {
    expect(getRange("2026-12-16", "month")).toEqual({
      from: "2026-12-01",
      until: "2027-01-01",
      previous: "2026-11-01",
      next: "2027-01-01",
    });
  });

  it("31일 입력도 달을 건너뛰지 않는다", () => {
    expect(getRange("2026-01-31", "month")).toEqual({
      from: "2026-01-01",
      until: "2026-02-01",
      previous: "2025-12-01",
      next: "2026-02-01",
    });
    expect(getRange("2026-03-31", "month").previous).toBe("2026-02-01");
  });
});

describe("overlapsDay (서울 자정 기준)", () => {
  // 서울 12/16 23:00–24:00 은 UTC 14:00–15:00
  const lateNight = ["2026-12-16T14:00:00Z", "2026-12-16T15:00:00Z"] as const;

  it("서울 날짜에 완전히 속하면 그 날만 겹친다", () => {
    expect(overlapsDay(...lateNight, "2026-12-16")).toBe(true);
    expect(overlapsDay(...lateNight, "2026-12-17")).toBe(false);
    expect(overlapsDay(...lateNight, "2026-12-15")).toBe(false);
  });

  it("끝이 정확히 자정이면 다음 날과 겹치지 않고, 시작이 자정이면 전날과 겹치지 않는다", () => {
    expect(overlapsDay("2026-12-16T15:00:00Z", "2026-12-16T16:00:00Z", "2026-12-16")).toBe(false);
    expect(overlapsDay("2026-12-16T15:00:00Z", "2026-12-16T16:00:00Z", "2026-12-17")).toBe(true);
  });

  it("자정을 가로지르면 양쪽 날짜에 모두 나타난다", () => {
    const span = ["2026-12-16T14:30:00+00:00", "2026-12-16T15:30:00Z"] as const;
    expect(overlapsDay(...span, "2026-12-16")).toBe(true);
    expect(overlapsDay(...span, "2026-12-17")).toBe(true);
  });
});

describe("startsInSeoul", () => {
  it("15분 격자 입력을 +09:00 시각으로 바꾼다", () => {
    expect(startsInSeoul("2026-12-16T10:15")).toBe("2026-12-16T10:15:00+09:00");
    expect(startsInSeoul("2026-12-16T00:00")).toBe("2026-12-16T00:00:00+09:00");
    expect(startsInSeoul("2026-12-16T23:45")).toBe("2026-12-16T23:45:00+09:00");
  });

  it.each([
    "2026-12-16T10:10",
    "2026-12-16T10:01",
    "2026-12-16T24:00",
    "2026-12-16T9:00",
    "2026-12-16T10:15:00",
    "2026-12-16T10:15+09:00",
    "2026-02-30T10:00",
    "2026-12-16",
    "2026-12-16T10:15T10:15",
    "",
  ])("%j는 거절한다", (value) => {
    expect(startsInSeoul(value)).toBeNull();
  });
});
