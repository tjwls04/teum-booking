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
