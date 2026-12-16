import { describe, expect, it } from "vitest";
import { passwordHint, readEmail, readPassword, validateNewPassword } from "../../lib/auth/form";
import { isBusinessUser } from "../../lib/auth/business-user";
import type { User } from "@supabase/supabase-js";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

// AUTH-02: 12자 및 72바이트 경계, 확인 불일치 구분.
describe("validateNewPassword", () => {
  const ok = (password: string) => validateNewPassword(password, form({ confirmPassword: password }));

  it("ASCII 12자는 허용하고 11자는 거절한다", () => {
    expect(ok("a".repeat(12))).toBeNull();
    expect(ok("a".repeat(11))).toEqual({ field: "password", message: passwordHint });
  });

  it("한글은 글자 수 12자 이상이면 허용한다 (코드 포인트 기준)", () => {
    expect(ok("가".repeat(12))).toBeNull();
    expect(ok("가".repeat(11))).toEqual({ field: "password", message: passwordHint });
  });

  it("UTF-8 72바이트는 허용하고 73바이트는 거절한다", () => {
    expect(ok("가".repeat(24))).toBeNull();
    expect(ok(`${"가".repeat(24)}a`)).toEqual({ field: "password", message: passwordHint });
  });

  it("ASCII 72자는 허용하고 73자는 거절한다", () => {
    expect(ok("a".repeat(72))).toBeNull();
    expect(ok("a".repeat(73))).toEqual({ field: "password", message: passwordHint });
  });

  it("이모지처럼 2 UTF-16 단위인 문자도 코드 포인트 하나로 센다", () => {
    expect(ok("😀".repeat(12))).toBeNull();
    expect(ok("😀".repeat(11))).toEqual({ field: "password", message: passwordHint });
    // 18 * 4 = 72바이트 허용, 19 * 4 = 76바이트 거절
    expect(ok("😀".repeat(18))).toBeNull();
    expect(ok("😀".repeat(19))).toEqual({ field: "password", message: passwordHint });
  });

  it("확인 입력이 다르면 confirmPassword 필드 오류를 반환한다", () => {
    expect(validateNewPassword("a".repeat(12), form({ confirmPassword: `${"a".repeat(11)}b` }))).toEqual({
      field: "confirmPassword",
      message: "비밀번호가 일치하지 않아요.",
    });
  });

  it("확인 입력이 없으면 불일치로 본다", () => {
    expect(validateNewPassword("a".repeat(12), form({}))?.field).toBe("confirmPassword");
  });

  it("길이 오류가 불일치 오류보다 먼저 보고된다", () => {
    expect(validateNewPassword("short", form({ confirmPassword: "other" }))?.field).toBe("password");
  });
});

describe("readEmail", () => {
  it("공백을 제거하고 소문자로 정규화한다", () => {
    expect(readEmail(form({ email: "  Owner@Example.COM " }))).toBe("owner@example.com");
  });

  it.each(["", "plain", "a@b", "a b@example.com", "@example.com", "a@@example.com", "a@example.", "a@.com"])(
    "%j는 거절한다",
    (email) => {
      expect(readEmail(form({ email }))).toBeNull();
    },
  );

  it("254자는 허용하고 255자는 거절한다", () => {
    const domain = "@example.com";
    expect(readEmail(form({ email: `${"a".repeat(254 - domain.length)}${domain}` }))).not.toBeNull();
    expect(readEmail(form({ email: `${"a".repeat(255 - domain.length)}${domain}` }))).toBeNull();
  });

  it("필드가 없거나 파일이면 null이다", () => {
    expect(readEmail(form({}))).toBeNull();
    const data = new FormData();
    data.set("email", new Blob(["a@b.co"]), "a.txt");
    expect(readEmail(data)).toBeNull();
  });
});

describe("readPassword", () => {
  it("공백을 보존한다 (자르지 않는다)", () => {
    expect(readPassword(form({ password: "  pw  " }))).toBe("  pw  ");
  });

  it("없으면 빈 문자열이다", () => {
    expect(readPassword(form({}))).toBe("");
  });
});

// AUTH-01/05: 사업자 세션은 이메일 인증을 마친 비익명 계정만 인정한다.
describe("isBusinessUser", () => {
  const base = { email: "owner@example.com", email_confirmed_at: "2026-12-16T00:00:00Z", is_anonymous: false } as User;

  it("인증된 이메일 계정을 허용한다", () => {
    expect(isBusinessUser(base)).toBe(true);
  });

  it("null, 이메일 없음, 미인증, 익명 계정은 거절한다", () => {
    expect(isBusinessUser(null)).toBe(false);
    expect(isBusinessUser({ ...base, email: undefined })).toBe(false);
    expect(isBusinessUser({ ...base, email_confirmed_at: undefined })).toBe(false);
    expect(isBusinessUser({ ...base, is_anonymous: true })).toBe(false);
  });
});
