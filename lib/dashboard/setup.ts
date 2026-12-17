import type { SupabaseClient } from "@supabase/supabase-js";

/** 샵 등록 뒤 예약을 받기까지 필요한 설정의 실제 상태. 모두 사업자 본인 권한(RLS)으로 읽은 값이다. */
export type SetupState = {
  /** 영업 구간이 하나라도 있는지 */
  hours: boolean;
  /** 고객 예약 화면에 보이는(공개이면서 활성) 시술 수 */
  publicServices: number;
  /** 등록한 시술 수(비공개·비활성 포함) */
  services: number;
  /** 지금까지 받은 예약 수. 설정이 끝나기 전에는 읽지 않아 null이다. */
  bookings: number | null;
};

export type SetupStep = "shop" | "hours" | "services" | "link";

export type SetupProgress = {
  done: Record<"shop" | "hours" | "services", boolean>;
  /** 완료한 설정 단계 수(최대 3). 예약 링크 확인은 완료 여부를 알 수 없어 세지 않는다. */
  completed: number;
  /** 지금 해야 할 단계. 영업시간과 시술이 끝나면 예약 링크 확인이다. */
  next: SetupStep;
  ready: boolean;
  /** 설정이 끝나지 않았거나 아직 예약이 하나도 없으면 안내를 보여 준다. */
  visible: boolean;
};

export function setupProgress(state: SetupState): SetupProgress {
  const done = { shop: true, hours: state.hours, services: state.publicServices > 0 };
  const ready = done.hours && done.services;
  return {
    done,
    completed: Number(done.shop) + Number(done.hours) + Number(done.services),
    next: !done.hours ? "hours" : !done.services ? "services" : "link",
    ready,
    visible: !ready || state.bookings === 0,
  };
}

/** 읽기에 실패하면 null을 돌려 주고, 호출한 화면은 안내만 생략한다. */
export async function readSetupState(supabase: SupabaseClient, shopId: string): Promise<SetupState | null> {
  const [periods, services, published] = await Promise.all([
    supabase.from("shop_weekly_periods").select("iso_weekday", { count: "exact", head: true })
      .eq("shop_id", shopId).eq("period_kind", "opening"),
    supabase.from("services").select("id", { count: "exact", head: true }).eq("shop_id", shopId),
    supabase.from("services").select("id", { count: "exact", head: true })
      .eq("shop_id", shopId).eq("is_public", true).eq("is_active", true),
  ]);
  if (periods.error || services.error || published.error ||
    periods.count === null || services.count === null || published.count === null) return null;
  const state: SetupState = {
    hours: periods.count > 0,
    services: services.count,
    // r5_catalog는 공개·활성 시술을 추린 다음 최대 200개를 보여 준다.
    publicServices: Math.min(published.count, 200),
    bookings: null,
  };
  if (!setupProgress(state).ready) return state;
  const bookings = await supabase.from("bookings").select("id", { count: "exact", head: true }).eq("shop_id", shopId);
  return bookings.error ? state : { ...state, bookings: bookings.count };
}
