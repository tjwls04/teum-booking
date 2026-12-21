import Link from "next/link";
import { seoulDateTime, won } from "../../../lib/booking/types";
import { depositStatusLabel, type DepositList, type DepositTab, depositTabs } from "../../../lib/dashboard/deposits";
import { statusLabels } from "../../../lib/dashboard/schedule";
import { requireShop } from "../../../lib/dashboard/server";
import styles from "../dashboard.module.css";
import { Chevron } from "../icons";
import { Heading, ReadError } from "../section";

export default async function DepositPage({ searchParams }: PageProps<"/dashboard/deposits">) {
  const { supabase, shop } = await requireShop();
  const params = await searchParams;
  const tab = typeof params.tab === "string" && Object.hasOwn(depositTabs, params.tab) ? params.tab as DepositTab : "waiting";
  const page = typeof params.page === "string" && /^[1-9]\d{0,3}$/.test(params.page)
    ? Math.min(Number(params.page), 1000) : 1;
  const { data, error } = await supabase.rpc("r7_deposits", { p_shop: shop.id, p_tab: tab, p_page: page });
  const model = data as DepositList | null;

  return (
    <>
      <Heading title="예약금 관리" description="은행에서 확인한 입금·환불 내역을 기록하세요." />
      {error || !model ? <ReadError /> : (
        <>
          <nav className={styles.tabs} aria-label="예약금 분류">
            {(Object.entries(depositTabs) as [DepositTab, string][]).map(([key, label]) => (
              <Link prefetch={false} key={key} href={`/dashboard/deposits?tab=${key}`} className={styles.tabLink}
                aria-current={key === tab ? "page" : undefined}>
                {label} <span className={styles.tabCount}>{model.counts[key] ?? 0}</span>
              </Link>
            ))}
          </nav>
          {tab === "reported" && model.items.length > 0 && (
            <p className={styles.listNotice}>고객이 입금을 알렸습니다. 은행 앱에서 예약금이 실제로 들어왔는지 확인해 주세요.</p>
          )}
          {!model.items.length ? <p className={styles.empty}>해당하는 예약이 없어요.</p> : (
            <ul className={styles.agenda}>
              {model.items.slice(0, 40).map((item) => {
                const delayed = item.status === "pending_deposit" && item.deposit_status === "reported" && item.deposit_due_at
                  && Date.parse(item.deposit_due_at) <= Date.now();
                return (
                  <li key={item.id}>
                    <Link prefetch={false} className={styles.depositRow} href={`/dashboard/deposits/${item.id}`}>
                      <span className={styles.depositMain}>
                        <b className={styles.rowTitle}>{item.customer_name} · {item.service_name}</b>
                        <small className={styles.rowMeta}>{seoulDateTime(item.starts_at)}</small>
                        <small className={styles.rowMeta}>
                          <span className="state" data-state={item.status}>{statusLabels[item.status]}</span>
                          {" · "}
                          <span className="state" data-state={item.deposit_status}>{depositStatusLabel(item)}</span>
                        </small>
                        {delayed && <small className={`${styles.rowMeta} ${styles.delayed}`}>입금 확인 지연</small>}
                        {item.status === "pending_deposit" && item.deposit_status === "awaiting_transfer" && item.deposit_due_at && (
                          <small className={styles.rowMeta}>예약금 입금 및 알림 기한 {seoulDateTime(item.deposit_due_at)}</small>
                        )}
                      </span>
                      <strong className={styles.rowAmount}>{won(item.deposit_krw)}</strong>
                      <Chevron />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {(page > 1 || model.items.length > 40) && (
            <nav className={styles.pager} aria-label="예약금 목록 페이지">
              {page > 1 && <Link prefetch={false} className="status-link" href={`?tab=${tab}&page=${page - 1}`}>이전</Link>}
              <span>{page}페이지</span>
              {model.items.length > 40 && page < 1000 &&
                <Link prefetch={false} className="status-link" href={`?tab=${tab}&page=${page + 1}`}>다음</Link>}
            </nav>
          )}
        </>
      )}
    </>
  );
}
