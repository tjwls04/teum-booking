import { type BookingStatus, statusLabels, validDay } from "../../../../lib/dashboard/schedule";
import { readSchedule } from "../../../../lib/dashboard/schedule-server";
import { readDashboardContext } from "../../../../lib/dashboard/server";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const day = params.get("date");
  const view = params.get("view");
  const status = params.get("status") ?? "";
  if (!validDay(day) || (view !== "day" && view !== "week" && view !== "month")
    || (status && !Object.hasOwn(statusLabels, status))) {
    return new Response(null, { status: 400, headers });
  }

  try {
    const { supabase, user, shop, error, authError, shopStatus } = await readDashboardContext();
    if (!user) {
      const unavailable = authError && (!authError.status || authError.status === 429 || authError.status >= 500);
      return new Response(null, { status: unavailable ? 503 : 401, headers });
    }
    if (error) return new Response(null, { status: shopStatus === 401 || shopStatus === 403 ? shopStatus : 503, headers });
    // The requested shop binds the refresh to the open screen. Use only the server-verified shop for the RPC.
    if (!shop || params.get("shop") !== shop.id) return new Response(null, { status: 403, headers });

    const result = await readSchedule({ supabase, shop }, day, view, status as BookingStatus | "");
    if (result.schedule) return Response.json(result.schedule, { headers });
    if (result.status === 401 || result.status === 403) return new Response(null, { status: result.status, headers });
  } catch {
    // The mounted schedule can retry a failed read while preserving its filters and inputs.
  }
  return new Response(null, { status: 503, headers });
}
