import Link from "next/link";
import { seoulClock } from "../../../lib/booking/types";
import {
  addDays, type BookingItem, type BookingStatus, dayHeading, type Schedule, scheduleHref, seoulDay, statusLabels, weekday,
} from "../../../lib/dashboard/schedule";
import type { requireShop } from "../../../lib/dashboard/server";
import styles from "../dashboard.module.css";
import { Chevron } from "../icons";
import { StartTime } from "../start-time";

const weekdayNames = ["월", "화", "수", "목", "금", "토", "일"] as const;
const listLimit = 30;

function WeekStrip({ day, today }: { day: string; today: string }) {
  const first = addDays(day, -weekday(day));
  return (
    <nav className={styles.week} aria-label="주간 날짜 선택">
      {weekdayNames.map((name, index) => {
        const date = addDays(first, index);
        return (
          <Link key={date} prefetch={false} href={date === today ? "/dashboard" : `/dashboard?date=${date}`}
            className={styles.weekLink} aria-current={date === day ? "date" : undefined} data-today={date === today || undefined}
            aria-label={`${dayHeading(date)}${date === today ? " 오늘" : ""}`}>
            <span className={styles.weekName}>{date === today ? "오늘" : name}</span>{Number(date.slice(8))}
          </Link>
        );
      })}
    </nav>
  );
}

function BookingRow({ item, day }: { item: BookingItem; day: string }) {
  return (
    <li>
      <Link prefetch={false} href={`/dashboard/schedule/${item.id}`} className={styles.appt} data-status={item.status}>
        <StartTime value={item.starts_at} day={day} />
        <span className={styles.person}><b className={styles.name}>{item.customer_name}</b><span className={styles.sub}>{item.service_name}</span></span>
        <span className={styles.state}>{statusLabels[item.status]}</span>
        <Chevron />
      </Link>
    </li>
  );
}

/** 선택한 날(기본은 오늘)의 예약과 시간 차단. 취소·만료는 일정에서 빠지므로 개수만 알려 준다. */
export async function Today({ supabase, shop, day }: Awaited<ReturnType<typeof requireShop>> & { day: string }) {
  const today = seoulDay();
  const { data, error } = await supabase.rpc("r6_schedule", {
    p_shop: shop.id, p_from: day, p_until: addDays(day, 1), p_status: null,
  });
  const schedule = data as Schedule | null;
  const inactive: BookingStatus[] = ["cancelled", "expired"];
  const bookings = schedule?.bookings.filter((item) => !inactive.includes(item.status)) ?? [];
  // r6_schedule의 목록은 501행에서 잘리지만 summary는 조회일 전체를 집계한다.
  const summary = schedule?.summary ?? {};
  const hidden = (summary.cancelled ?? 0) + (summary.expired ?? 0);
  const total = Object.values(summary).reduce((sum, count) => sum + count, 0) - hidden;
  const truncated = total > bookings.length;
  const rows = [
    ...bookings.map((value) => ({ kind: "booking" as const, value })),
    ...(schedule?.blocks ?? []).map((value) => ({ kind: "block" as const, value })),
  ].sort((a, b) => Date.parse(a.value.starts_at) - Date.parse(b.value.starts_at));
  const isToday = day === today;

  return (
    <section aria-labelledby="agenda-title" className={styles.agendaSection}>
      <div className={styles.bar}>
        <h2 id="agenda-title">{isToday ? "오늘의 예약" : "예약 일정"}{schedule && <em>{total}건</em>}</h2>
        <Link prefetch={false} href={scheduleHref(day, "day", "")} className="text-link">
          전체 일정 <Chevron />
        </Link>
      </div>
      <WeekStrip day={day} today={today} />
      {error || !schedule ? <p className="auth-error" role="alert">일정을 불러오지 못했어요. 새로고침해 주세요.</p> : (
        <>
          {rows.length ? (
            <ul className={styles.agenda}>
              {rows.slice(0, listLimit).map(({ kind, value }) => kind === "booking" ? (
                <BookingRow key={`b:${value.id}`} item={value} day={day} />
              ) : (
                <li key={`k:${value.id}`}>
                  <Link prefetch={false} href={scheduleHref(day, "day", "")} className={`${styles.appt} ${styles.blocked}`}>
                    <time className={styles.time}>{seoulDay(new Date(value.starts_at)) === day ? seoulClock(value.starts_at) : "00:00"}</time>
                    <span className={styles.person}>
                      <b className={styles.name}>{value.reason}</b>
                      <span className={styles.sub}>{seoulDay(new Date(value.ends_at)) === day ? seoulClock(value.ends_at) : "24:00"}까지</span>
                    </span>
                    <span className={styles.state}>시간 차단</span>
                    <Chevron />
                  </Link>
                </li>
              ))}
            </ul>
          ) : !truncated && <p className={styles.empty}>{isToday ? "오늘" : "이 날"} 예약이 없어요.</p>}
          {truncated && <p className={styles.note} role="status">조회 한도를 넘어 일부 예약이 보이지 않아요. 전체 일정에서 예약 상태별로 조회해 주세요.</p>}
          {!truncated && rows.length > listLimit && (
            <div className={styles.note}>
              <p>나머지 {rows.length - listLimit}건은 전체 일정에서 확인하세요.</p>
              <Link prefetch={false} className="text-link" href={scheduleHref(day, "day", "")}>전체 일정 보기</Link>
            </div>
          )}
          {hidden > 0 && (
            <div className={styles.note}>
              <p>취소·만료 {hidden}건은 일정에서 빠졌어요. 예약 관리에서 볼 수 있어요.</p>
              <Link prefetch={false} className="text-link" href={scheduleHref(day, "day", "")}>예약 관리 열기</Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}
