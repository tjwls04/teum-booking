import Link from "next/link";
import { seoulDay, validDay, weekday } from "../../lib/dashboard/schedule";
import { dashboardContext } from "../../lib/dashboard/server";
import { readSetupState, setupProgress } from "../../lib/dashboard/setup";
import { weekdays } from "../../lib/dashboard/settings";
import { saveShop } from "./actions";
import { BookingLink } from "./booking-link";
import styles from "./dashboard.module.css";
import { DepositOverview } from "./deposits/overview";
import { Today } from "./schedule/summary";
import { Heading } from "./section";
import { SetupGuide, SetupPreview } from "./setup-guide";
import { Field, SettingsForm } from "./settings-form";

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const { shop, supabase } = await dashboardContext();
  const params = await searchParams;
  const day = validDay(params.date) ? params.date : seoulDay();
  const setup = shop ? await readSetupState(supabase, shop.id) : null;
  const progress = setup ? setupProgress(setup) : null;
  const guide = shop && setup && progress?.visible && <SetupGuide progress={progress} state={setup} slug={shop.slug} />;

  return (
    <>
      {shop && params.saved === "1" && <p className="auth-notice mb-6" role="status">저장했어요.</p>}
      {shop && (
        <>
          <Heading
            title={
              <>
                <span className="sr-only">사업자 홈 · </span>
                {Number(day.slice(5, 7))}월 {Number(day.slice(8))}일 <span className={styles.dayName}>{weekdays[weekday(day)]}</span>
                <span className="sr-only"> 일정, 입금 확인과 샵 정보</span>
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
            <Today shop={shop} supabase={supabase} day={day} />
            <DepositOverview shop={shop} supabase={supabase} />
          </div>
          {progress?.ready && guide}
        </>
      )}
      <section id="shop-info" tabIndex={-1} className={shop ? styles.shopInfo : undefined}>
        <Heading as={shop ? "h2" : "h1"} compact={Boolean(shop)} title={shop ? "샵 정보" : "샵 등록"}
          description={shop ? "고객에게 표시될 샵 이름과 공개 주소를 수정할 수 있어요." : "샵을 등록하면 시술과 영업시간을 설정할 수 있어요."}
        />
        {!shop && <SetupPreview />}
        <div className={styles.shopInfoBody}>
          <SettingsForm key={shop?.policy_revision ?? 0} action={saveShop} submitLabel={shop ? "샵 정보 저장" : "샵 등록하기"}>
            <input type="hidden" name="shop" value={shop?.id ?? ""} />
            <input type="hidden" name="revision" value={shop?.policy_revision ?? ""} />
            <Field name="name" label="샵 이름" initial={shop?.name} maxLength={80} required />
            <Field name="slug" label="공개 주소" initial={shop?.slug} minLength={3} maxLength={60}
              autoCapitalize="none" autoCorrect="off" spellCheck={false} required
              hint="영문 소문자, 숫자, 하이픈으로 3~60자를 입력해 주세요. 고객에게 보내는 예약 링크 끝에 들어가요."
            />
          </SettingsForm>
          {shop && progress?.ready && (
            <div className={styles.linkPanel}>
              <h3>고객 예약 링크</h3>
              <p className={styles.panelText}>고객은 이 링크로 가입 없이 예약해요. 카카오톡이나 문자로 보내 주세요. 공개 주소를 바꾸면 링크도 바뀌어요.</p>
              <BookingLink key={shop.slug} path={`/book/${shop.slug}`} />
            </div>
          )}
        </div>
      </section>
    </>
  );
}
