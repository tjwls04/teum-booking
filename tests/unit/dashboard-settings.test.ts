import { describe, expect, it } from "vitest";
import { clockMinute, isUuid, toClock } from "../../lib/dashboard/settings";

// SHOP-03 입력층: 영업표 시각은 15분 단위. 겹침·범위 판정은 DB가 정본이다.
describe("clockMinute", () => {
  it("15분 단위 시각을 분으로 바꾼다", () => {
    expect(clockMinute("00:00")).toBe(0);
    expect(clockMinute("09:15")).toBe(555);
    expect(clockMinute("23:45")).toBe(1425);
  });

  it("24:00은 1440분으로 변환하고 그 이후 시각은 거절한다", () => {
    expect(clockMinute("24:00")).toBe(1440);
    expect(clockMinute("24:15")).toBeNull();
    expect(clockMinute("25:00")).toBeNull();
  });

  it.each(["09:10", "9:00", "09:00:00", "09-00", " 09:00", "", "09:60"])("%j는 거절한다", (value) => {
    expect(clockMinute(value)).toBeNull();
  });

  it.each([540, null, undefined, {}])("문자열이 아닌 값 %j는 거절한다", (value) => {
    expect(clockMinute(value)).toBeNull();
  });
});

describe("toClock", () => {
  it("분을 두 자리 시각 문자열로 바꾼다", () => {
    expect(toClock(0)).toBe("00:00");
    expect(toClock(555)).toBe("09:15");
    expect(toClock(1440)).toBe("24:00");
  });
});

describe("isUuid", () => {
  it("8-4-4-4-12 16진수만 허용하고 대소문자를 구분하지 않는다", () => {
    expect(isUuid("123e4567-e89b-12d3-a456-426614174000")).toBe(true);
    expect(isUuid("123E4567-E89B-12D3-A456-426614174000")).toBe(true);
  });

  it.each([
    "",
    "123e4567e89b12d3a456426614174000",
    "123e4567-e89b-12d3-a456-42661417400",
    "123e4567-e89b-12d3-a456-4266141740000",
    "123e4567-e89b-12d3-a456-42661417400g",
    " 123e4567-e89b-12d3-a456-426614174000",
    "123e4567-e89b-12d3-a456-426614174000\n",
  ])("%j는 거절한다", (value) => {
    expect(isUuid(value)).toBe(false);
  });
});
