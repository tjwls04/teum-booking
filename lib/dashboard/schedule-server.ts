import "server-only";

import { type BookingStatus, getRange, type Schedule, type ScheduleView } from "./schedule";
import type { requireShop } from "./server";

export async function readSchedule(
  { supabase, shop }: Awaited<ReturnType<typeof requireShop>>,
  day: string,
  view: ScheduleView,
  status: BookingStatus | "",
) {
  const { from, until } = getRange(day, view);
  const result = await supabase.rpc("r6_schedule", {
    p_shop: shop.id,
    p_from: from < "2000-01-01" ? "2000-01-01" : from,
    p_until: until > "2100-01-01" ? "2100-01-01" : until,
    p_status: status || null,
  });
  return { schedule: result.error ? null : result.data as Schedule | null, status: result.status };
}
