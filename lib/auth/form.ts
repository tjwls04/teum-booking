export type AuthField = "email" | "password" | "confirmPassword";
export type AuthState = { message?: string; field?: AuthField; success?: boolean };
export type AuthAction = (state: AuthState, data: FormData) => Promise<AuthState>;

export const passwordHint =
  "12자 이상 입력해 주세요. 영문·숫자만 사용하면 최대 72자, 한글만 사용하면 최대 24자까지 입력할 수 있어요. 문자를 섞거나 이모지를 사용하면 최대 글자 수가 달라져요.";
// The real limit is 72 bytes of UTF-8, so a mixed or emoji password can be rejected well under 72 characters.
export const passwordTooLong =
  "비밀번호가 너무 길어요. 최대 72바이트까지 입력할 수 있어요. 영문·숫자는 1바이트, 한글은 3바이트, 이모지는 보통 4바이트예요.";

export function readEmail(form: FormData) {
  const value = form.get("email");
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function readPassword(form: FormData) {
  const value = form.get("password");
  return typeof value === "string" ? value : "";
}

export function validateNewPassword(password: string, form: FormData): AuthState | null {
  if (password.length > 72 || new TextEncoder().encode(password).length > 72) {
    return { field: "password", message: passwordTooLong };
  }
  if ([...password].length < 12) return { field: "password", message: passwordHint };
  if (password !== form.get("confirmPassword")) {
    return { field: "confirmPassword", message: "비밀번호가 일치하지 않아요." };
  }
  return null;
}
