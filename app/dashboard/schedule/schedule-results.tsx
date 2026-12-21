"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { seoulDateTime } from "../../../lib/booking/types";
import {
  addDays, type BlockItem, type BookingItem, type BookingStatus, dayHeading, getRange, overlapsDay,
  type Schedule, scheduleHref, type ScheduleView, statusLabels, validDay, weekday,
} from "../../../lib/dashboard/schedule";
import { type ScheduleUpdate, watchSchedule } from "../../../lib/dashboard/schedule-refresh";
import dash from "../dashboard.module.css";
import { Chevron } from "../icons";
import { SettingsForm } from "../settings-form";
import { StartTime } from "../start-time";
import { releaseBlock } from "./actions";
import { Counts } from "./counts";
import styles from "./schedule.module.css";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"] as const;

function ScheduleRows({ bookings, blocks, shopId, day, dated, empty }: {
  bookings: BookingItem[]; blocks: BlockItem[]; shopId: string; day: string; dated?: boolean; empty: string;
}) {
  const rows = [
    ...bookings.map((value) => ({ kind: "booking" as const, value })),
    ...blocks.map((value) => ({ kind: "block" as const, value })),
  ].sort((a, b) => Date.parse(a.value.starts_at) - Date.parse(b.value.starts_at));
  if (!rows.length) return <p className={styles.empty}>{empty}</p>;

  return (
    <ul className={dash.agenda}>
      {rows.map(({ kind, value }) => (
        <li key={`${kind}:${value.id}`} className={kind === "block" ? styles.block : undefined}>
          {kind === "booking" ? (
            <Link prefetch={false} className={dash.appt} data-status={value.status} href={`/dashboard/schedule/${value.id}`}>
              <StartTime value={value.starts_at} day={dated ? undefined : day} />
              <span className={dash.person}><b className={dash.name}>{value.customer_name}</b><span className={dash.sub}>{value.service_name}</span></span>
              <span className={dash.state}>{statusLabels[value.status]}</span>
              <Chevron />
            </Link>
          ) : (
            <>
              <div className={styles.blockInfo}>
                <p>시간 차단 · {value.reason}</p>
                <p>{seoulDateTime(value.starts_at)} ~ {seoulDateTime(value.ends_at)}</p>
              </div>
              <SettingsForm action={releaseBlock} submitLabel="차단 해제">
                <input type="hidden" name="shop" value={shopId} />
                <input type="hidden" name="block" value={value.id} />
                <input type="hidden" name="date" value={day} />
              </SettingsForm>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

type Selection = { day: string; view: ScheduleView; status: BookingStatus | ""; shopId: string };

function Calendar({ day, view, status, shopId, schedule }: Selection & { schedule: Schedule }) {
  const { from, until } = getRange(day, view);
  const days: string[] = [];
  for (let date = from; date < until; date = addDays(date, 1)) days.push(date);
  const bookings = schedule.bookings.slice(0, 500);
  const blocks = schedule.blocks.slice(0, 500);
  const daysWithItems = days.map((date) => ({
    date,
    bookings: bookings.filter((b) => overlapsDay(b.starts_at, b.occupied_until, date)),
    blocks: blocks.filter((b) => overlapsDay(b.starts_at, b.ends_at, date)),
  }));

  return (
    <>
      <Counts summary={schedule.summary} />
      {(schedule.bookings.length > 500 || schedule.blocks.length > 500) &&
        <p className="auth-notice" role="status">일정이 너무 많아 다 보여 드릴 수 없어요. 기간을 좁혀 주세요.</p>}
      {view !== "day" && (
        <nav className={styles.month} aria-label={view === "month" ? "월간 캘린더" : "주간 캘린더"}>
          {weekdays.map((name) => <div key={name} className={`${styles.day} ${styles.dayName}`}>{name}</div>)}
          {weekdays.slice(0, weekday(from)).map((name) => <div key={`blank-${name}`} className={styles.day} aria-hidden="true" />)}
          {daysWithItems.map((entry) => (
            <div key={entry.date} className={styles.day} data-selected={entry.date === day}>
              {validDay(entry.date) && (
                <Link prefetch={false} className="text-link w-full justify-center" href={scheduleHref(entry.date, "day", status)}
                  aria-label={`${dayHeading(entry.date)} 예약 ${entry.bookings.length}건, 차단 ${entry.blocks.length}건`}>
                  {Number(entry.date.slice(-2))}
                </Link>
              )}
              {entry.bookings.length > 0 && <span>{entry.bookings.length}건</span>}
              {entry.blocks.length > 0 && <span>차단 {entry.blocks.length}</span>}
            </div>
          ))}
        </nav>
      )}
      {view === "month" ? (
        <>
          <h2 className={styles.listTitle}>예약·차단 목록</h2>
          <ScheduleRows bookings={bookings} blocks={blocks} shopId={shopId} day={day} dated empty="이 달에는 일정이 없어요." />
        </>
      ) : daysWithItems.map((entry) => (
        <section className={styles.daySection} key={entry.date} aria-label={dayHeading(entry.date)}>
          {view === "week" && (
            <h2 className={styles.dayHeading}>
              <Link prefetch={false} href={scheduleHref(entry.date, "day", status)} className="text-link">{dayHeading(entry.date)}</Link>
            </h2>
          )}
          <ScheduleRows bookings={entry.bookings} blocks={entry.blocks} shopId={shopId} day={entry.date}
            empty={view === "week" ? "일정 없음" : "일정이 없어요."} />
        </section>
      ))}
    </>
  );
}

type Snapshot = {
  initial: Schedule | null;
  schedule: Schedule | null;
  kind: ScheduleUpdate["kind"];
};

export function ScheduleResults({ initialSchedule, day, view, status, shopId }: Selection & { initialSchedule: Schedule | null }) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const watcher = useRef<ReturnType<typeof watchSchedule> | null>(null);
  const params = new URLSearchParams({ date: day, view, status, shop: shopId });
  const url = `/dashboard/schedule/data?${params}`;

  useEffect(() => {
    const subscription = watchSchedule(url, (update) => {
      setSnapshot((previous) => {
        const lastSchedule = previous?.initial === initialSchedule ? previous.schedule : initialSchedule;
        if (update.kind === "ready") return { initial: initialSchedule, schedule: update.schedule, kind: update.kind };
        return {
          initial: initialSchedule,
          schedule: update.kind === "unavailable" ? lastSchedule : null,
          kind: update.kind,
        };
      });
    });
    watcher.current = subscription;
    return () => {
      subscription.stop();
      watcher.current = null;
    };
  }, [initialSchedule, url]);

  const initialKind = initialSchedule ? "ready" : "unavailable";
  const { schedule, kind } = snapshot?.initial === initialSchedule ? snapshot : { schedule: initialSchedule, kind: initialKind };
  if (kind === "unauthorized") {
    return (
      <div className="auth-error">
        <p role="alert">일정을 보려면 다시 로그인해 주세요.</p>
        <Link prefetch={false} href="/auth/login" className="text-link">로그인</Link>
      </div>
    );
  }

  return (
    <>
      {kind === "unavailable" && (
        <div className={`auth-error ${styles.refreshError}`}>
          <p role="alert">{schedule
            ? "일정을 새로 불러오지 못했어요. 마지막으로 불러온 일정이에요."
            : "일정을 불러오지 못했어요."}</p>
          <button type="button" className="status-link" onClick={() => void watcher.current?.refresh()}>다시 시도</button>
        </div>
      )}
      {schedule && <Calendar day={day} view={view} status={status} shopId={shopId} schedule={schedule} />}
    </>
  );
}
