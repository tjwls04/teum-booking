import Link from "next/link";
import { seoulClock, won } from "../../../lib/booking/types";
import type { DepositItem, DepositList } from "../../../lib/dashboard/deposits";
import { addDays, dayHeading, seoulDay } from "../../../lib/dashboard/schedule";
import type { requireShop } from "../../../lib/dashboard/server";
import styles from "../dashboard.module.css";
import { Chevron } from "../icons";

const shownRequests = 3;

function visitLabel(startsAt: string) {
  const day = seoulDay(new Date(startsAt));
  const today = seoulDay();
  const label = day === today ? "오늘" : day === addDays(today, 1) ? "내일" : dayHeading(day).replace(/\s?\(.\)$/, "");
  return `${label} ${seoulClock(startsAt)}`;
}

function Request({ item }: { item: DepositItem }) {
  const delayed = item.deposit_due_at && Date.parse(item.deposit_due_at) <= Date.now();
  return (
    <li>
      <Link prefetch={false} href={`/dashboard/deposits/${item.id}`} className={styles.request}>
        <span>
          <b className={styles.requestName}>{item.customer_name}</b>
          <small className={styles.requestMeta}>{visitLabel(item.starts_at)} · {item.service_name}{delayed && " · 확인 지연"}</small>
        </span>
        <strong className={styles.amount}>{won(item.deposit_krw)}</strong>
        <Chevron />
      </Link>
    </li>
  );
}

/** 이체 신고를 받아 은행 입금 확인을 기다리는 예약과 예약금 현황. 값은 모두 r7_deposits의 실제 집계다. */
export async function DepositOverview({ supabase, shop }: Awaited<ReturnType<typeof requireShop>>) {
  const { data, error } = await supabase.rpc("r7_deposits", { p_shop: shop.id, p_tab: "reported", p_page: 1 });
  const list = data as DepositList | null;
  const counts = error ? undefined : list?.counts;
  const reported = counts?.reported ?? 0;
  const reportedHref = "/dashboard/deposits?tab=reported";
  const items = [...(list?.items ?? [])].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));

  return (
    <section aria-labelledby="deposit-title" className={styles.depositSection} data-urgent={reported > 0 || undefined}>
      <div className={styles.bar}>
        <h2 id="deposit-title">입금 확인 대기{counts && <em>{reported}건</em>}</h2>
        <Link prefetch={false} href={reportedHref} className="text-link"
          aria-label={counts ? `이체 신고 입금 확인 대기 ${reported}건 전체 보기` : "이체 신고 전체 보기"}>
          전체 보기 <Chevron />
        </Link>
      </div>
      {error || !counts ? <p className="auth-error" role="alert">예약금 상태를 불러오지 못했어요.</p> : (
        <>
          {reported > 0 ? (
            <div className={styles.requests}>
              <ul>{items.slice(0, shownRequests).map((item) => <Request key={item.id} item={item} />)}</ul>
              {reported > shownRequests && <p className={styles.moreRequests}>나머지 {reported - shownRequests}건은 전체 보기에서 확인하세요.</p>}
              <p className={styles.notice}>이체 신고 건은 은행 입금 내역을 확인해 주세요.</p>
            </div>
          ) : <p className={styles.depositEmpty}>입금 확인을 기다리는 이체 신고가 없어요.</p>}
          <dl className={styles.stats}>
            <div><dt>입금 대기</dt><dd>{counts.waiting ?? 0}건</dd></div>
            <div><dt>입금 확인 완료</dt><dd>{counts.verified ?? 0}건</dd></div>
            <div><dt>금전 후속 확인</dt><dd>{counts.review ?? 0}건</dd></div>
          </dl>
          <Link prefetch={false} href={reported > 0 ? reportedHref : "/dashboard/deposits"} className={`text-link ${styles.manage}`}>
            예약금 관리 열기
          </Link>
        </>
      )}
    </section>
  );
}
