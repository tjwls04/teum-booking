"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { seoulDateTime } from "../../../lib/booking/types";
import {
  addDays, type BlockItem, type BookingItem, type BookingStatus, dayHeading, getRange, overlapsDay,
  type Schedule, scheduleHref, type ScheduleView, statusLabels, validDay, weekday,
} from "../../../lib/dashboard/schedule";
import { type ScheduleUpdate, watchSchedule } from "../../../lib/dashboard/schedule-refresh";
import { SettingsForm } from "../settings-form";
import { releaseBlock } from "./actions";
import { Counts } from "./counts";
import styles from "./schedule.module.css";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"] as const;

function ScheduleRows({ bookings, blocks, shopId, day }: {
  bookings: BookingItem[]; blocks: BlockItem[]; shopId: string; day: string;
}) {
  const rows = [
    ...bookings.map((value) => ({ kind: "booking" as const, value })),
    ...blocks.map((value) => ({ kind: "block" as const, value })),
  ].sort((a, b) => Date.parse(a.value.starts_at) - Date.parse(b.value.starts_at));
  if (!rows.length) return <p className="text-sm text-muted">일정이 없어요.</p>;

  return (
    <ul className={styles.rows}>
      {rows.map(({ kind, value }) => (
        <li className={styles.row} data-block={kind === "block" || undefined} key={`${kind}:${value.id}`}>
          {kind === "booking" ? (
            <div className="min-w-0">
              <Link prefetch={false} className="text-link" href={`/dashboard/schedule/${value.id}`}>{value.customer_name} · {value.service_name}</Link>
              <p className="text-sm text-muted">{seoulDateTime(value.starts_at)} · <span className="state" data-state={value.status}>{statusLabels[value.status]}</span></p>
            </div>
          ) : (
            <>
              <div className="min-w-0 py-2">
                <p className="font-semibold text-pine">시간 차단 · {value.reason}</p>
                <p className="text-sm text-muted">{seoulDateTime(value.starts_at)} ~ {seoulDateTime(value.ends_at)}</p>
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
        <p className="auth-notice mb-3" role="status">표시 한도를 넘었어요. 더 좁은 기간을 선택해 주세요.</p>}
      {view !== "day" && (
        <nav className={styles.month} aria-label={view === "month" ? "월간 캘린더" : "주간 캘린더"}>
          {weekdays.map((name) => <div key={name} className={styles.day}>{name}</div>)}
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
          <h2 className="mt-6 mb-2 font-bold text-pine">예약·차단 목록</h2>
          <ScheduleRows bookings={bookings} blocks={blocks} shopId={shopId} day={day} />
        </>
      ) : daysWithItems.map((entry) => (
        <section className="mt-4" key={entry.date} aria-label={dayHeading(entry.date)}>
          {view === "week" && (
            <h2 className="font-semibold">
              <Link prefetch={false} href={scheduleHref(entry.date, "day", status)} className="text-link">{dayHeading(entry.date)}</Link>
            </h2>
          )}
          <ScheduleRows bookings={entry.bookings} blocks={entry.blocks} shopId={shopId} day={entry.date} />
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
        <div className="auth-error mb-3">
          <p role="alert">{schedule
            ? "일정을 갱신하지 못했어요. 마지막으로 확인한 일정이에요."
            : "일정을 불러오지 못했어요."}</p>
          <button type="button" className="text-link" onClick={() => void watcher.current?.refresh()}>다시 시도</button>
        </div>
      )}
      {schedule && <Calendar day={day} view={view} status={status} shopId={shopId} schedule={schedule} />}
    </>
  );
}
