import { lookupOrigin } from "../../../lib/booking-lookup/page";
import { LookupGuide } from "../../lookup-guide";
import { dashboardContext, requireShop } from "../../../lib/dashboard/server";
import { readSetupState, setupProgress } from "../../../lib/dashboard/setup";
import { BookingLink } from "../booking-link";
import styles from "../dashboard.module.css";
import { Heading, ReadError } from "../section";
import { ShopForm } from "../shop-form";

export default async function ShopPage({ searchParams }: PageProps<"/dashboard/shop">) {
  const { shop, supabase } = await requireShop();
  const { user } = await dashboardContext();
  const { saved } = await searchParams;
  const origin=await lookupOrigin();
  const setup = await readSetupState(supabase, shop.id);

  return (
    <>
      <Heading title="샵 정보" />
      <div className={styles.shopInfoBody}>
        <ShopForm shop={shop} saved={saved === "1"} />
        <section className={styles.linkPanel} aria-labelledby="booking-link-title">
          <h2 id="booking-link-title">고객 예약 링크</h2>
          {!setup ? <ReadError /> : setupProgress(setup).ready ? (
            <BookingLink key={shop.slug} path={`/book/${shop.slug}`} />
          ) : <p className={styles.panelText}>영업시간과 공개 시술을 설정하면 예약 링크를 복사할 수 있어요.</p>}
          {origin && <div className={styles.linkGuide}><LookupGuide shop={shop.name} slug={shop.slug} origin={origin} /></div>}
          <p className={styles.panelText}>로그인 이메일 · {user.email}</p>
        </section>
      </div>
    </>
  );
}
