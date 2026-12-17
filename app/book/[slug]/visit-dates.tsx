"use client";

import { useEffect, useRef, useState } from "react";
import { bookingRequest } from "../../../lib/booking/client";
import styles from "../booking.module.css";

// 서울의 달력 날짜를 UTC 자정으로 계산해 브라우저 시간대와 일광 절약 시간의 영향을 피한다.
function shift(date: string, days: number) {
  return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
}

const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: "short", timeZone: "UTC" });

export function dateLabel(day: string) {
  const [, month, date] = day.split("-").map(Number);
  return `${month}월 ${date}일 (${weekday.format(new Date(day))})`;
}

type Props = {
  slug: string;
  service: string;
  revision: number;
  policy: number;
  today: string;
  lastDay: string;
  day: string;
  onSelect: (date: string) => void;
  selectedStatus: string;
};

export function VisitDates({ slug, service, revision, policy, today, lastDay, day, onSelect, selectedStatus }: Props) {
  const offset = (Date.parse(day) - Date.parse(today)) / 86400000;
  const first = shift(today, Math.floor(offset / 7) * 7);
  const days = Array.from({ length: 7 }, (_, i) => shift(first, i)).filter((date) => date <= lastDay);
  const last = days[days.length - 1];
  const month = first.slice(0, 7) === last.slice(0, 7)
    ? `${first.slice(0, 4)}년 ${Number(first.slice(5, 7))}월`
    : `${Number(first.slice(5, 7))}월 – ${Number(last.slice(5, 7))}월`;
  const cache = useRef<Record<string, string>>({});
  const [statuses, setStatuses] = useState<Record<string, string>>({});

  // 선택한 날은 항상 새로 조회한다. 나머지는 빠른 이동이 끝나면 하루씩 확인한다.
  useEffect(() => {
    if (!selectedStatus) return;
    cache.current = { ...cache.current, [day]: selectedStatus };
    setStatuses(cache.current);
    if (selectedStatus === "오류") return;
    let current = true;
    const timer = window.setTimeout(async () => {
      for (let date = first; date <= last; date = shift(date, 1)) {
        if (cache.current[date]) continue;
        const result = await bookingRequest<string[]>("slots", { slug, service, day: date, revision, policy });
        if (!current) return;
        const state = result.ok ? result.data.length ? "가능" : "예약 불가" : "오류";
        cache.current = { ...cache.current, [date]: state };
        setStatuses(cache.current);
        if (!result.ok) break;
      }
    }, 500);
    return () => { current = false; window.clearTimeout(timer); };
  }, [slug, service, revision, policy, day, first, last, selectedStatus]);

  const allClosed = days.every((date) => (date === day ? selectedStatus : statuses[date]) === "예약 불가");

  return (
    <section aria-label="방문 날짜">
      <div className={styles.row}>
        <h2>방문 날짜</h2>
        <div className={styles.month}>
          <button type="button" aria-label="이전 7일" disabled={first === today} onClick={() => onSelect(shift(first, -7))}>‹</button>
          <span aria-live="polite">{month}</span>
          <button type="button" aria-label="다음 7일" disabled={last === lastDay} onClick={() => onSelect(shift(first, 7))}>›</button>
        </div>
      </div>
      <div className={styles.calendar}>
        {days.map((date) => {
          const selected = day === date;
          const status = selected ? selectedStatus : statuses[date];
          return (
            <button type="button" key={date} data-date={date} aria-pressed={selected}
              aria-label={`${date.slice(0, 4)}년 ${dateLabel(date)} ${status ?? ""}`} onClick={() => onSelect(date)}>
              <span>{date === today ? "오늘" : weekday.format(new Date(date))}</span>
              {Number(date.slice(-2))}
              <small>{selected && status === "가능" ? "✓" : status || "조회"}</small>
            </button>
          );
        })}
      </div>
      {allClosed && <p className="mt-3 text-muted" role="status">표시된 날짜에는 예약 가능한 시간이 없어요.</p>}
    </section>
  );
}
