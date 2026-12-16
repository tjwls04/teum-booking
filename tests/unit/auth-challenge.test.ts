import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "../../app/auth/callback/route";
import { challengeCookie, parseChallenge } from "../../lib/auth/challenge";

const token = "Ab0_-".repeat(8); // 40자

function callback(query: string) {
  return GET(new NextRequest(`https://app.example/auth/callback?${query}`));
}

// AUTH-03: 메일 링크의 GET은 토큰을 소비하지 않고, 형식이 맞는 도전만 10분짜리 HttpOnly 쿠키로 남긴다.
describe("parseChallenge", () => {
  it("email·recovery와 32~256자 토큰을 허용한다", () => {
    expect(parseChallenge("email", "a".repeat(32))).toEqual({ type: "email", token: "a".repeat(32) });
    expect(parseChallenge("recovery", "a".repeat(256))).toEqual({ type: "recovery", token: "a".repeat(256) });
  });

  it.each([
    ["signup", token],
    ["magiclink", token],
    ["", token],
    [null, token],
    ["email", null],
    ["email", ""],
    ["email", "a".repeat(31)],
    ["email", "a".repeat(257)],
    ["email", `${token}.`],
    ["email", `${token}/`],
    ["email", `${token}\n`],
    ["email", `${token}:extra`],
    ["email", "토큰".repeat(20)],
  ])("%j, %j는 거절한다", (type, value) => {
    expect(parseChallenge(type, value)).toBeNull();
  });
});

describe("GET /auth/callback", () => {
  it("이메일 확인 링크는 /auth/confirm으로 303 이동하고 도전 쿠키를 설정한다", () => {
    const response = callback(`type=email&token_hash=${token}`);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/auth/confirm");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");

    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${challengeCookie}=email%3A${token}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/auth(;|$)/);
    expect(cookie).toMatch(/Max-Age=600/);
    expect(cookie).toMatch(/SameSite=lax/i);
  });

  it("복구 링크는 /auth/reset-password로 이동한다", () => {
    const response = callback(`type=recovery&token_hash=${token}`);
    expect(response.headers.get("location")).toBe("/auth/reset-password");
    expect(response.headers.get("set-cookie")).toContain(`${challengeCookie}=recovery%3A${token}`);
  });

  it.each([
    ["type 누락", `token_hash=${token}`],
    ["token_hash 누락", "type=email"],
    ["지원하지 않는 type", `type=signup&token_hash=${token}`],
    ["짧은 토큰", "type=email&token_hash=short"],
    ["type 중복", `type=email&type=recovery&token_hash=${token}`],
    ["token_hash 중복", `type=email&token_hash=${token}&token_hash=${token}`],
    ["외부 next 파라미터만 있음", "next=https://evil.example"],
    ["빈 쿼리", ""],
  ])("%s이면 link-invalid로 보내고 쿠키를 남기지 않는다", (_name, query) => {
    const response = callback(query);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/auth/link-invalid");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("외부 next 파라미터가 있어도 이동 위치는 내부 경로로 고정된다", () => {
    const response = callback(`type=email&token_hash=${token}&next=https://evil.example/x`);
    expect(response.headers.get("location")).toBe("/auth/confirm");
  });
});
