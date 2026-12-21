import { it, expect, vi } from "vitest";
import { admission } from "../../lib/booking-lookup/server";
const rollback = { data: null, error: { code: "40001" } },
  busy = { data: { status: "retry" }, error: null },
  ok = { data: { status: "accepted" }, error: null };
it("승인 롤백만 최대 세 번 판정", async () => {
  const fn = vi.fn().mockResolvedValueOnce(rollback).mockResolvedValueOnce(busy).mockResolvedValue(ok);
  expect(await admission(fn, true)).toEqual(ok.data);
  expect(fn).toHaveBeenCalledTimes(3);
  const stuck = vi.fn().mockResolvedValue(busy);
  await expect(admission(stuck, true)).rejects.toThrow();
  expect(stuck).toHaveBeenCalledTimes(3);
  const ip = vi.fn().mockResolvedValueOnce(rollback).mockResolvedValue(ok);
  await admission(ip, false);
  expect(ip).toHaveBeenCalledTimes(2);
});
it.each(["55P03", "40P01", "", "23514"])("장애·통신 불명 시 반복 금지 %s", async (code) => {
  const fn = vi.fn().mockResolvedValue({ data: null, error: { code } });
  await expect(admission(fn, true)).rejects.toThrow();
  expect(fn).toHaveBeenCalledTimes(1);
});

import { listResult } from "../../lib/booking-lookup/server";
it("FIND-02/40 빈 목록과 오류를 구별하고 허용한 필드만 반환", () => {
  const empty = {
    status: "authenticated",
    serverNow: new Date().toISOString(),
    expiresAt: new Date().toISOString(),
    upcoming: [],
    ended: [],
  };
  expect(listResult(empty)).toEqual(empty);
  for (const bad of [null, {}, { ...empty, ended: null }, { ...empty, upcoming: [{}] }])
    expect(() => listResult(bad)).toThrow();
  const item = {
    bookingId: "00000000-0000-4000-8000-000000000001",
    startsAt: empty.serverNow,
    serviceName: "시술",
    status: "confirmed",
    depositStatus: "not_required",
  };
  expect(listResult({ ...empty, token: "secret", upcoming: [{ ...item, phone: "hidden" }] })).toEqual({
    ...empty,
    upcoming: [item],
  });
});
