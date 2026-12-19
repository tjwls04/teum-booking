import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const uuid = (s: unknown): s is string =>
  typeof s === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
export const hex32 = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
export const generation = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 2147483647;
export const newCode = () => randomInt(1_000_000).toString().padStart(6, "0");
export const sha = (data: Buffer) => createHash("sha256").update(data).digest();

export function uuidBytes(value: string) {
  if (!uuid(value)) throw new Error("UUID 형식 오류");
  return Buffer.from(value.replaceAll("-", ""), "hex");
}
export function bytea(value: Buffer) {
  if (value.length !== 32) throw new Error("검증값 길이 오류");
  return `\\x${value.toString("hex")}`;
}
export function equalHex(expected: Buffer, value: unknown) {
  return hex32(value) && expected.length === 32 && timingSafeEqual(expected, Buffer.from(value, "hex"));
}

function int(value: number) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(value);
  return b;
}
// A purpose defines the fixed order and types. Only variable UTF-8 strings have a length prefix.
export function mac(key: Buffer, purpose: string, version: number, ...parts: (string | number | Buffer)[]) {
  const h = createHmac("sha256", key);
  for (const part of [`teum/lookup/${purpose}`, version, ...parts]) {
    if (typeof part === "number") h.update(int(part));
    else if (typeof part === "string") h.update(int(Buffer.byteLength(part))).update(part);
    else h.update(part);
  }
  return h.digest();
}

export function secret(value: string | undefined) {
  if (!value || !/^[\w-]{43,128}$/.test(value)) return null;
  const key = Buffer.from(value, "base64url");
  return key.length >= 32 && key.toString("base64url") === value ? key : null;
}

export function codeMac(key: Buffer, version: number, flow: string, gen: number, shop: string, code: string) {
  if (!generation(gen) || !/^[0-9]{6}$/.test(code)) throw new Error("인증 형식 오류");
  return mac(key, "otp", version, uuidBytes(flow), gen, uuidBytes(shop), Buffer.from(code, "ascii"));
}
export function compareCode(ticket: string, challenge: unknown, candidate: Buffer) {
  if (candidate.length !== 32 || !hex32(challenge)) throw new Error("티켓 응답 오류");
  const matched = equalHex(sha(Buffer.concat([uuidBytes(ticket), candidate])), challenge);
  return { matched, candidate: bytea(matched ? candidate : randomBytes(32)) };
}

// F derives both values again from the 32 cookie bytes. This version is independent of OTP rotation.
export function sessionValues(token: Buffer) {
  if (token.length !== 32) throw new Error("세션 형식 오류");
  return { p_token: bytea(sha(token)), p_binding: bytea(mac(token, "session-binding", 1)) };
}

export function identity(name: unknown, phone: unknown) {
  if (typeof name !== "string" || typeof phone !== "string" || phone.length > 20) return null;
  const n = name.trim(),
    ph = phone.replace(/[ -]/g, "");
  if (!n || n.length > 60 || /[\p{Cc}\p{Cs}]/u.test(n) || !/^01[016789][0-9]{7,8}$/.test(ph)) return null;
  return { name: n, phone: ph };
}
