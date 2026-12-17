import Link from "next/link";
import {
  addDays, type BookingStatus, dayHeading, getRange, scheduleHref, type ScheduleView, seoulDay, statusLabels, validDay,
} from "../../../lib/dashboard/schedule";
import { readSchedule } from "../../../lib/dashboard/schedule-server";
import { requireShop } from "../../../lib/dashboard/server";
import styles from "../dashboard.module.css";
import { Heading } from "../section";
import schedule from "./schedule.module.css";
import { ScheduleResults } from "./schedule-results";

const viewLabels = { day: "일간", week: "주간", month: "월간" } as const;

export default async function SchedulePage({ searchParams }: PageProps<"/dashboard/schedule">) {
  const context = await requireShop();
  const params = await searchParams;
  const view: ScheduleView = params.view === "week" || params.view === "month" ? params.view : "day";
  const day = validDay(params.date) ? params.date : seoulDay();
  const status = typeof params.status === "string" && Object.hasOwn(statusLabels, params.status) ? params.status as BookingStatus : "";
  const { from, until, previous, next } = getRange(day, view);
  const { schedule: initial } = await readSchedule(context, day, view, status);
  const period = view === "month" ? `${from.slice(0, 4)}년 ${Number(from.slice(5, 7))}월`
    : view === "week" ? `${dayHeading(from)} ~ ${dayHeading(addDays(until, -1))}` : dayHeading(day);

  return (
    <>
      <Heading title="예약 관리" description="서울 기준으로 예약과 차단 일정을 확인하세요." saved={params.saved === "1"}
        actions={
          <>
            <Link prefetch={false} href={`/dashboard/schedule/block?date=${day}`} className="status-link">시간 차단</Link>
            <Link prefetch={false} href={`/dashboard/schedule/new?date=${day}`} className={`auth-button ${styles.btnLink}`}>수동 예약 등록</Link>
          </>
        } />
      <div className={styles.toolbar}>
        <nav className={styles.segment} aria-label="캘린더 보기">
          {(Object.entries(viewLabels) as [ScheduleView, string][]).map(([mode, text]) => (
            <Link prefetch={false} key={mode} href={scheduleHref(day, mode, status)} className={styles.segLink}
              aria-current={view === mode ? "page" : undefined}>{text}</Link>
          ))}
        </nav>
        <nav className={schedule.period} aria-label="기간 이동">
          {validDay(previous) ? <Link prefetch={false} href={scheduleHref(previous, view, status)} className="text-link">이전</Link> : <span />}
          <strong>{period}</strong>
          {validDay(next) ? <Link prefetch={false} href={scheduleHref(next, view, status)} className="text-link">다음</Link> : <span />}
          <Link prefetch={false} href={scheduleHref(seoulDay(), view, status)} className="status-link">오늘</Link>
        </nav>
      </div>
      <form action="/dashboard/schedule" method="get" className={schedule.filters}>
        <input type="hidden" name="view" value={view} />
        <label className="grid gap-1">
          기준 날짜
          <input type="date" name="date" className="auth-input" min="2000-01-01" max="2099-12-31" defaultValue={day} required />
        </label>
        <label className="grid gap-1">
          예약 상태
          <select name="status" className="auth-input" defaultValue={status}>
            <option value="">전체</option>
            {Object.entries(statusLabels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
        <button type="submit" className="auth-button">조회</button>
      </form>
      <ScheduleResults key={scheduleHref(day, view, status) + context.shop.id}
        day={day} view={view} status={status} shopId={context.shop.id} initialSchedule={initial} />
    </>
  );
}
