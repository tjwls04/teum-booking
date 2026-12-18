import { requireShop } from "../../../lib/dashboard/server";
import { readSetupState, setupProgress } from "../../../lib/dashboard/setup";
import type { Period } from "../../../lib/dashboard/settings";
import { Heading, ReadError } from "../section";
import { SetupHint } from "../setup-guide";
import { HoursEditor } from "./editor";

export default async function HoursPage({ searchParams }: PageProps<"/dashboard/hours">) {
  const { supabase, shop } = await requireShop();
  const [{ data, error }, { saved }, setup] = await Promise.all([
    supabase.from("shop_weekly_periods").select("iso_weekday, period_kind, start_minute, end_minute")
      .eq("shop_id", shop.id).order("iso_weekday").order("period_kind", { ascending: false })
      .order("start_minute").returns<Period[]>(),
    searchParams,
    readSetupState(supabase, shop.id),
  ]);

  return (
    <>
      {setup && <SetupHint progress={setupProgress(setup)} state={setup} page="hours" />}
      <Heading title="영업시간"
        description="서울 시간 기준으로 15분 단위로 입력해 주세요. 자정은 24:00으로, 자정 이후 시간은 다음 요일에 입력해 주세요."
        saved={saved === "1"} />
      {error ? <ReadError /> : (
        <HoursEditor key={shop.policy_revision} shopId={shop.id} revision={shop.policy_revision} periods={data ?? []} />
      )}
    </>
  );
}
