import Link from "next/link";
import { seoulDay, validDay, weekday } from "../../lib/dashboard/schedule";
import { dashboardContext } from "../../lib/dashboard/server";
import { readSetupState, setupProgress } from "../../lib/dashboard/setup";
import { weekdays } from "../../lib/dashboard/settings";
import styles from "./dashboard.module.css";
import { DepositOverview } from "./deposits/overview";
import { Today } from "./schedule/summary";
import { Heading } from "./section";
import { SetupGuide, SetupPreview } from "./setup-guide";
import { ShopForm } from "./shop-form";

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const { shop, supabase } = await dashboardContext();
  const params = await searchParams;
  if (!shop) {
    return (
      <>
        <Heading title="샵 등록" description="샵 이름과 고객에게 보낼 예약 링크 주소를 정해 주세요." />
        <SetupPreview />
        <ShopForm />
      </>
    );
  }

  const day = validDay(params.date) ? params.date : seoulDay();
  const setup = await readSetupState(supabase, shop.id);
  const progress = setup ? setupProgress(setup) : null;
  const guide = setup && progress?.visible && <SetupGuide progress={progress} state={setup} slug={shop.slug} />;

  return (
    <>
      <Heading
        saved={params.saved === "1"}
        title={
          <>
            {Number(day.slice(5, 7))}월 {Number(day.slice(8))}일 <span className={styles.dayName}>{weekdays[weekday(day)]}</span>
          </>
        }
        actions={
          <>
            <Link prefetch={false} href={`/dashboard/schedule/block?date=${day}`} className="status-link">시간 차단</Link>
            <Link prefetch={false} href={`/dashboard/schedule/new?date=${day}`} className={`auth-button ${styles.btnLink}`}>예약 추가</Link>
          </>
        } />
      {progress && !progress.ready && guide}
      <div className={styles.overview}>
        <DepositOverview shop={shop} supabase={supabase} />
        <Today shop={shop} supabase={supabase} day={day} />
      </div>
      {progress?.ready && guide}
    </>
  );
}
