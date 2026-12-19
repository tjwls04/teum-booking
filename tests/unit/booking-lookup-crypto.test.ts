import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import {
  newCode,
  secret,
  uuidBytes,
  bytea,
  codeMac,
  compareCode,
  sessionValues,
  identity,
  mac,
} from "../../lib/booking-lookup/crypto";
const ticket = "00112233-4455-6677-8899-aabbccddeeff",
  shop = randomUUID(),
  key = randomBytes(32);
it("6자리 난수 형식과 선행 0 및 세대 결합", () => {
  const samples = Array.from({ length: 128 }, newCode);
  expect(samples.every((s) => /^\d{6}$/.test(s)) && new Set(samples).size > 1).toBe(true);
  const h = codeMac(key, 1, ticket, 1, shop, "000001");
  const digest = createHash("sha256")
    .update(Buffer.from("00112233445566778899aabbccddeeff", "hex"))
    .update(h)
    .digest("hex");
  expect(compareCode(ticket, digest, h).matched).toBe(true);
  expect(compareCode(ticket, digest, codeMac(key, 1, ticket, 2, shop, "000001")).matched).toBe(false);
  expect(compareCode(ticket, digest, codeMac(key, 2, ticket, 1, shop, "000001")).matched).toBe(false);
  expect(compareCode(ticket, digest, codeMac(key, 1, shop, 1, ticket, "000001")).matched).toBe(false);
});
it("고정 길이 UUID, bytea와 잘못된 challenge 거절", () => {
  expect(bytea(Buffer.alloc(32))).toBe(`\\x${"00".repeat(32)}`);
  expect(() => uuidBytes(`${ticket}0`)).toThrow();
  for (const size of [31, 33]) expect(() => bytea(Buffer.alloc(size))).toThrow();
  for (const x of ["", "gg".repeat(32), "ab".repeat(31), "A1".repeat(32)])
    expect(() => compareCode(ticket, x, key)).toThrow();
});
it("용도 구분·UTF8 경계·키·세션", () => {
  expect(secret(key.toString("base64url"))?.equals(key)).toBe(true);
  expect(secret(randomBytes(31).toString("base64url"))).toBeNull();
  expect(mac(key, "number", 1, "가", "나").equals(mac(key, "ip", 1, "가", "나"))).toBe(false);
  expect(mac(key, "n", 1, "가", "나").equals(mac(key, "n", 1, "가나", ""))).toBe(false);
  const { p_token, p_binding } = sessionValues(key);
  expect(p_token === p_binding).toBe(false);
});
it("FIND-03 공백·조합형·ASCII 번호", () => {
  const ph = "01000000000";
  expect(identity("\u00a0가  A　", "010-0000 0000")).toEqual({ name: "가  A", phone: ph });
  expect(identity("가", ph)?.name).not.toBe("가");
  for (const x of ["010\t00000000", "０1000000000", `${ph}0`]) expect(identity("가", x)).toBeNull();
  expect(identity("가\n나", ph)).toBeNull();
});
