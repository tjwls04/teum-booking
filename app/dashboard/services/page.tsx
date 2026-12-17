import Link from "next/link";
import { readSetupState, setupProgress } from "../../../lib/dashboard/setup";
import { requireShop, type Service, serviceColumns } from "../../../lib/dashboard/server";
import styles from "../dashboard.module.css";
import { Chevron } from "../icons";
import { Heading, ReadError } from "../section";
import { SetupHint } from "../setup-guide";

export default async function ServicesPage({ searchParams }: PageProps<"/dashboard/services">) {
  const { supabase, shop } = await requireShop();
  const [{ data, error }, { saved }, setup] = await Promise.all([
    supabase.from("services").select(serviceColumns).eq("shop_id", shop.id).order("created_at").returns<Service[]>(),
    searchParams,
    readSetupState(supabase, shop.id),
  ]);

  return (
    <>
      {setup && <SetupHint progress={setupProgress(setup)} state={setup} page="services" />}
      <Heading title="시술" description="가격과 시간을 정하고 공개 상태를 관리하세요." saved={saved === "1"}
        actions={<Link href="/dashboard/services/new" className={`auth-button ${styles.btnLink}`}>시술 등록</Link>} />
      {error && <ReadError />}
      {!error && !data?.length && (
        <div className={styles.emptyPanel}>
          <p>아직 등록한 시술이 없어요. 시술을 등록하고 공개로 설정해야 고객이 예약할 수 있어요.</p>
        </div>
      )}
      {Boolean(data?.length) && (
        <ul className={styles.agenda}>
          {data?.map((service) => (
            <li key={service.id}>
              <Link href={`/dashboard/services/${service.id}`} className={styles.serviceRow}>
                <span className={styles.serviceMain}>
                  <b className={styles.rowTitle}>{service.name}<span className="sr-only"> 수정</span></b>
                  <small className={styles.rowMeta}>
                    {service.duration_minutes}분{service.buffer_minutes > 0 && ` + 준비 ${service.buffer_minutes}분`}
                    {" · "}{service.price_krw.toLocaleString("ko-KR")}원
                    {service.deposit_krw > 0 && ` · 예약금 ${service.deposit_krw.toLocaleString("ko-KR")}원`}
                  </small>
                </span>
                <span className={styles.visibility} data-visibility={service.is_public && service.is_active ? "public" : "hidden"}>
                  {service.is_public ? "공개" : service.is_active ? "비공개" : "비활성"}
                </span>
                <Chevron />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
