import { seoulClock, seoulDateTime } from "../../lib/booking/types";
import { seoulDay } from "../../lib/dashboard/schedule";
import styles from "./dashboard.module.css";

/** 눈에는 24시간제 시각(월간 목록과 전날 시작한 예약은 날짜 포함)을, 보조기기에는 날짜와 오전·오후가 있는 전체 일시를 전한다. */
export function StartTime({ value, day }: { value: string; day?: string }) {
  const start = seoulDay(new Date(value));
  const dated = start !== day;
  return (
    <time className={styles.time} dateTime={value}>
      <span aria-hidden="true" className={dated ? styles.dated : undefined}>
        {dated && <small className={styles.dateSmall}>{Number(start.slice(5, 7))}월 {Number(start.slice(8))}일</small>}
        {seoulClock(value)}
      </span>
      <span className="sr-only">{seoulDateTime(value)}</span>
    </time>
  );
}
