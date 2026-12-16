import { beforeEach, describe, expect, it, vi } from "vitest";
import { challengeCookie } from "../../lib/auth/challenge";
import { form, Redirected, run } from "../support/actions";

const mocks = vi.hoisted(() => ({
  headers: new Headers(),
  jar: new Map<string, { value: string; options?: Record<string, unknown> }>(),
  auth: {
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
    verifyOtp: vi.fn(),
    updateUser: vi.fn(),
  },
  createClient: vi.fn(),
  createEmailClient: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  rpc: vi.fn(),
  shop: { data: null as { id: string } | null },
}));

vi.mock("next/headers", () => ({
  headers: async () => mocks.headers,
  cookies: async () => ({
    get: (name: string) => (mocks.jar.has(name) ? { name, value: mocks.jar.get(name)?.value } : undefined),
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      mocks.jar.set(name, { value, options });
    },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Redirected(path);
  },
}));
vi.mock("../../lib/supabase/server", () => ({
  createClient: mocks.createClient,
  createEmailClient: mocks.createEmailClient,
}));

const { confirmEmail, logIn, logOut, prepareEmailLink, resetPassword } = await import("../../app/auth/actions");

const token = "Ab0_-".repeat(8);
const business = { id: "u1", email: "owner@example.com", email_confirmed_at: "2026-12-16T00:00:00Z", is_anonymous: false };
const notificationId = "123e4567-e89b-12d3-a456-426614174000";
const bookingId = "223e4567-e89b-12d3-a456-426614174000";
const strongPassword = "correct horse battery";

const cookieValue = () => mocks.jar.get(challengeCookie)?.value;

beforeEach(() => {
  mocks.headers = new Headers({ origin: "https://app.example" });
  mocks.jar.clear();
  mocks.auth.signInWithPassword.mockReset().mockResolvedValue({ data: { session: {}, user: business }, error: null });
  mocks.auth.signOut.mockReset().mockResolvedValue({ error: null });
  mocks.auth.verifyOtp.mockReset().mockResolvedValue({ data: { session: null, user: business }, error: null });
  mocks.auth.updateUser.mockReset().mockResolvedValue({ error: null });
  mocks.createClient.mockReset().mockResolvedValue({
    auth: { signInWithPassword: mocks.auth.signInWithPassword, signOut: mocks.auth.signOut },
    rpc: mocks.rpc, from: mocks.from,
  });
  mocks.createEmailClient.mockReset().mockReturnValue({
    auth: { verifyOtp: mocks.auth.verifyOtp, updateUser: mocks.auth.updateUser, signOut: mocks.auth.signOut },
  });
  mocks.from.mockReset().mockReturnValue({ select: mocks.select });
  mocks.select.mockReset().mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReset().mockReturnValue({ maybeSingle: async () => mocks.shop });
  mocks.rpc.mockReset().mockResolvedValue({ data: { booking_id: bookingId, kind: "created" }, error: null });
  mocks.shop.data = { id: "s1" };
});

// AUTH-03/04/05, MSG-04: 메일 링크 처리와 로그인 후 이동. 세션 쿠키·실제 메일은 E2E 범위다.
describe("prepareEmailLink", () => {
  it("이메일 확인 도전을 10분짜리 HttpOnly 쿠키에 저장하고 확인 화면 경로를 돌려준다", async () => {
    expect(await prepareEmailLink("email", token)).toBe("/auth/confirm");
    expect(cookieValue()).toBe(`email:${token}`);
    expect(mocks.jar.get(challengeCookie)?.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/auth", maxAge: 600 });
  });

  it("복구 도전은 비밀번호 재설정 경로를 돌려준다", async () => {
    expect(await prepareEmailLink("recovery", token)).toBe("/auth/reset-password");
    expect(cookieValue()).toBe(`recovery:${token}`);
  });

  it.each([
    ["Origin 없음", {}],
    ["Origin 'null'", { origin: "null" }],
    ["cross-site", { origin: "https://app.example", "sec-fetch-site": "cross-site" }],
  ])("%s이면 쿠키 없이 null이다", async (_name, headers) => {
    mocks.headers = new Headers(headers);
    expect(await prepareEmailLink("email", token)).toBeNull();
    expect(cookieValue()).toBeUndefined();
  });

  it.each([
    ["알 수 없는 type", "signup", token],
    ["짧은 토큰", "email", "short"],
    ["토큰이 문자열 아님", "email", 5],
    ["type이 문자열 아님", null, token],
    ["토큰에 구분자", "email", `${token}:x`],
  ])("%s이면 쿠키 없이 null이다", async (_name, type, value) => {
    expect(await prepareEmailLink(type, value)).toBeNull();
    expect(cookieValue()).toBeUndefined();
  });
});

describe("confirmEmail", () => {
  it("도전 쿠키가 없으면 인증 없이 link-invalid로 이동한다", async () => {
    expect(await run(() => confirmEmail({}, form({})))).toEqual({ redirect: "/auth/link-invalid" });
    expect(mocks.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("복구용 쿠키로는 이메일 확인을 진행할 수 없다", async () => {
    mocks.jar.set(challengeCookie, { value: `recovery:${token}` });
    expect(await run(() => confirmEmail({}, form({})))).toEqual({ redirect: "/auth/link-invalid" });
    expect(mocks.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("손상된 쿠키(구분자 여분·형식 오류)는 거절한다", async () => {
    for (const value of [`email:${token}:extra`, `email:short`, "garbage", ""]) {
      mocks.jar.set(challengeCookie, { value });
      expect(await run(() => confirmEmail({}, form({})))).toEqual({ redirect: "/auth/link-invalid" });
    }
    expect(mocks.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("이메일 전용 클라이언트로 OTP 검증을 한 번 요청하고 도전 쿠키 삭제와 세션 폐기를 호출한다", async () => {
    mocks.jar.set(challengeCookie, { value: `email:${token}` });
    mocks.auth.verifyOtp.mockResolvedValue({ data: { session: { access_token: "t" }, user: business }, error: null });
    expect(await run(() => confirmEmail({}, form({})))).toEqual({ redirect: "/auth/login?notice=confirmed" });
    expect(mocks.createEmailClient).toHaveBeenCalledExactlyOnceWith();
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(mocks.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: token, type: "email" });
    expect(mocks.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(cookieValue()).toBe("");
    expect(mocks.jar.get(challengeCookie)?.options).toMatchObject({ maxAge: 0 });
  });

  it("검증 실패나 비사업자 계정은 link-invalid이며 쿠키는 이미 비워진다", async () => {
    mocks.jar.set(challengeCookie, { value: `email:${token}` });
    mocks.auth.verifyOtp.mockResolvedValue({ data: { session: null, user: null }, error: { message: "expired" } });
    expect(await run(() => confirmEmail({}, form({})))).toEqual({ redirect: "/auth/link-invalid" });
    expect(cookieValue()).toBe("");

    mocks.jar.set(challengeCookie, { value: `email:${token}` });
    mocks.auth.verifyOtp.mockResolvedValue({ data: { session: null, user: { ...business, is_anonymous: true } }, error: null });
    expect(await run(() => confirmEmail({}, form({})))).toEqual({ redirect: "/auth/link-invalid" });
  });

  it("외부 출처 요청은 토큰을 소비하지 않는다", async () => {
    mocks.jar.set(challengeCookie, { value: `email:${token}` });
    mocks.headers = new Headers({ origin: "https://app.example", "sec-fetch-site": "cross-site" });
    expect(await run(() => confirmEmail({}, form({})))).toEqual({ state: { message: "페이지를 다시 열어 시도해 주세요." } });
    expect(mocks.auth.verifyOtp).not.toHaveBeenCalled();
    expect(cookieValue()).toBe(`email:${token}`);
  });
});

describe("resetPassword", () => {
  const submit = (password = strongPassword, confirm = password) =>
    run(() => resetPassword({}, form({ password, confirmPassword: confirm })));

  beforeEach(() => {
    mocks.jar.set(challengeCookie, { value: `recovery:${token}` });
    mocks.auth.verifyOtp.mockResolvedValue({ data: { session: { access_token: "t" }, user: business }, error: null });
  });

  it("도전 쿠키가 없으면 link-invalid로 이동한다", async () => {
    mocks.jar.clear();
    expect(await submit()).toEqual({ redirect: "/auth/link-invalid" });
    expect(mocks.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("이메일용 쿠키로는 비밀번호를 바꿀 수 없다", async () => {
    mocks.jar.set(challengeCookie, { value: `email:${token}` });
    expect(await submit()).toEqual({ redirect: "/auth/link-invalid" });
  });

  it("약한 비밀번호·불일치는 토큰을 소비하지 않고 오류를 돌려준다 (같은 링크로 다시 시도 가능)", async () => {
    expect(await submit("short")).toEqual({ state: expect.objectContaining({ field: "password" }) });
    expect(await submit(strongPassword, "different password")).toEqual({
      state: expect.objectContaining({ field: "confirmPassword" }),
    });
    expect(mocks.auth.verifyOtp).not.toHaveBeenCalled();
    expect(cookieValue()).toBe(`recovery:${token}`);
  });

  it("이메일 전용 클라이언트로 OTP 검증·비밀번호 변경·세션 폐기를 요청한 뒤 로그인 화면으로 이동한다", async () => {
    expect(await submit()).toEqual({ redirect: "/auth/login?notice=password-reset" });
    expect(mocks.createEmailClient).toHaveBeenCalledExactlyOnceWith();
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(mocks.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: token, type: "recovery" });
    expect(mocks.auth.updateUser).toHaveBeenCalledWith({ password: strongPassword });
    expect(mocks.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(cookieValue()).toBe("");
  });

  it.each([
    ["same_password", "/auth/forgot-password?notice=same"],
    ["weak_password", "/auth/forgot-password?notice=weak"],
    ["unexpected_failure", "/auth/forgot-password?notice=retry"],
  ])("변경 오류 %s는 %s로 안내하고 세션은 폐기한다", async (code, redirect) => {
    mocks.auth.updateUser.mockResolvedValue({ error: { code } });
    expect(await submit()).toEqual({ redirect });
    expect(mocks.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it.each([
    ["토큰 검증 실패(이미 사용·만료)", { data: { session: null, user: null }, error: { message: "used" } }],
    ["세션 없음", { data: { session: null, user: business }, error: null }],
    ["비사업자 계정", { data: { session: { access_token: "t" }, user: { ...business, is_anonymous: true } }, error: null }],
  ])("%s이면 비밀번호를 바꾸지 않고 link-invalid로 이동한다", async (_name, result) => {
    mocks.auth.verifyOtp.mockResolvedValue(result);
    expect(await submit()).toEqual({ redirect: "/auth/link-invalid" });
    expect(mocks.auth.updateUser).not.toHaveBeenCalled();
  });

  it("검증은 실패했지만 세션이 생겼다면 폐기한다", async () => {
    mocks.auth.verifyOtp.mockResolvedValue({
      data: { session: { access_token: "t" }, user: { ...business, is_anonymous: true } },
      error: null,
    });
    await submit();
    expect(mocks.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});

describe("logIn", () => {
  const login = (values: Record<string, string> = {}) =>
    run(() => logIn({}, form({ email: " Owner@Example.com ", password: strongPassword, ...values })));

  it("정규화한 이메일로 로그인하고 대시보드로 이동한다", async () => {
    expect(await login()).toEqual({ redirect: "/dashboard" });
    expect(mocks.createClient).toHaveBeenCalledExactlyOnceWith(true);
    expect(mocks.createEmailClient).not.toHaveBeenCalled();
    expect(mocks.auth.signInWithPassword).toHaveBeenCalledWith({ email: "owner@example.com", password: strongPassword });
  });

  it("Origin이 누락되면 인증을 시도하지 않는다", async () => {
    mocks.headers = new Headers();
    expect(await login()).toEqual({ state: { message: "페이지를 다시 열어 시도해 주세요." } });
    expect(mocks.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it.each([
    ["잘못된 이메일", { email: "nope" }, { field: "email", message: "올바른 이메일 주소를 입력해 주세요." }],
    ["빈 비밀번호", { password: "" }, { field: "password", message: "비밀번호를 확인해 주세요." }],
    ["1025자 비밀번호", { password: "a".repeat(1025) }, { field: "password", message: "비밀번호를 확인해 주세요." }],
  ])("%s이면 인증을 시도하지 않는다", async (_name, values, state) => {
    expect(await login(values)).toEqual({ state });
    expect(mocks.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("비밀번호 1024자는 인증을 시도한다", async () => {
    await login({ password: "a".repeat(1024) });
    expect(mocks.auth.signInWithPassword).toHaveBeenCalled();
  });

  it.each([
    ["email_not_confirmed", "이메일 인증을 완료한 뒤 로그인해 주세요. 인증 메일을 다시 보낼 수 있어요."],
    ["invalid_credentials", "이메일 또는 비밀번호를 확인해 주세요."],
    ["over_request_rate_limit", "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요."],
  ])("로그인 오류 %s를 안내 문구로 바꾼다 (계정 존재 여부는 구분하지 않는다)", async (code, message) => {
    mocks.auth.signInWithPassword.mockResolvedValue({ data: { session: null, user: null }, error: { code } });
    expect(await login()).toEqual({ state: { message } });
  });

  it("세션이 없거나 비사업자 계정이면 세션을 폐기하고 거절한다", async () => {
    for (const data of [
      { session: null, user: business },
      { session: {}, user: { ...business, email_confirmed_at: undefined } },
      { session: {}, user: { ...business, is_anonymous: true } },
    ]) {
      mocks.auth.signOut.mockClear();
      mocks.auth.signInWithPassword.mockResolvedValue({ data, error: null });
      expect(await login()).toEqual({ state: { message: "인증한 사업자 이메일로 로그인해 주세요." } });
      expect(mocks.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    }
  });

  describe("알림 링크로 로그인", () => {
    it("본인 샵의 알림이면 해당 예약 상세로 이동한다", async () => {
      expect(await login({ notification: notificationId, owner_user_id: "other", shop: "s2" })).toEqual({
        redirect: `/dashboard/schedule/${bookingId}`,
      });
      expect(mocks.from).toHaveBeenCalledExactlyOnceWith("shops");
      expect(mocks.select).toHaveBeenCalledExactlyOnceWith("id");
      expect(mocks.eq).toHaveBeenCalledExactlyOnceWith("owner_user_id", business.id);
      expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("r8_target", { p_shop: "s1", p_id: notificationId });
    });

    it("입금 알림은 입금 상세로 이동한다", async () => {
      mocks.rpc.mockResolvedValue({ data: { booking_id: bookingId, kind: "deposit_reported" }, error: null });
      expect(await login({ notification: notificationId })).toEqual({ redirect: `/dashboard/deposits/${bookingId}` });
    });

    it.each([
      ["외부 URL", "https://evil.example/phish"],
      ["프로토콜 상대 URL", "//evil.example"],
      ["내부 경로 직접 지정", "/dashboard/settings"],
      ["경로 순회", `${notificationId}/../../x`],
      ["빈 값", ""],
    ])("%s는 알림 조회 없이 대시보드로 이동한다", async (_name, notification) => {
      expect(await login({ notification })).toEqual({ redirect: "/dashboard" });
      expect(mocks.rpc).not.toHaveBeenCalled();
    });

    it("샵이 없으면 대시보드로 이동한다", async () => {
      mocks.shop.data = null;
      expect(await login({ notification: notificationId })).toEqual({ redirect: "/dashboard" });
      expect(mocks.rpc).not.toHaveBeenCalled();
    });

    it("다른 샵의 알림이라 조회 결과가 없으면 알림 목록으로 이동한다", async () => {
      mocks.rpc.mockResolvedValue({ data: null, error: null });
      expect(await login({ notification: notificationId })).toEqual({ redirect: "/dashboard/notifications" });
    });
  });
});

describe("logOut", () => {
  it("로컬 세션을 폐기하고 로그인 화면으로 이동한다", async () => {
    expect(await run(() => logOut({}, form({})))).toEqual({ redirect: "/auth/login?notice=signed-out" });
    expect(mocks.createClient).toHaveBeenCalledExactlyOnceWith(true);
    expect(mocks.createEmailClient).not.toHaveBeenCalled();
    expect(mocks.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("실패하면 이동하지 않고 안내한다", async () => {
    mocks.auth.signOut.mockResolvedValue({ error: { message: "x" } });
    expect(await run(() => logOut({}, form({})))).toEqual({
      state: { message: "로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요." },
    });
  });
});
