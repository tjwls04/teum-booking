import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { seoulClock, seoulDateTime, won } from "../../../../lib/booking/types";
import { depositDeadlineLabel, depositStatusLabel, moneyEventLabels } from "../../../../lib/dashboard/deposits";
import { type BookingDetail, seoulDay, statusLabels } from "../../../../lib/dashboard/schedule";
import { requireShop } from "../../../../lib/dashboard/server";
import { isUuid } from "../../../../lib/dashboard/settings";
import styles from "../../dashboard.module.css";
import { BackLink } from "../../icons";
import { Heading, ReadError } from "../../section";
import { Field, ServiceRequestId, SettingsForm } from "../../settings-form";
import { changeBooking } from "../actions";

const eventLabels: Record<string, string> = {
  created: "예약 생성", rescheduled: "시간 변경", cancelled: "취소", expired: "만료",
  completed: "시술 완료", no_show: "노쇼", deposit_reported: "고객 입금 알림", deposit_reported_late: "예약 종료 후 고객 입금 알림",
  corrected_to_completed: "상태 정정 · 노쇼 → 완료",
  corrected_to_no_show: "상태 정정 · 완료 → 노쇼",
};

function Operation({ shop, booking, name, label, children }: {
  shop: string; booking: BookingDetail; name: string; label: string; children?: ReactNode;
}) {
  return (
    <details className={styles.operation}>
      <summary>{label}</summary>
      <SettingsForm action={changeBooking} submitLabel={label}>
        <ServiceRequestId initial={randomUUID()} />
        <input type="hidden" name="shop" value={shop} />
        <input type="hidden" name="booking" value={booking.id} />
        <input type="hidden" name="revision" value={booking.revision} />
        <input type="hidden" name="operation" value={name} />
        {children}
      </SettingsForm>
    </details>
  );
}

export default async function DetailPage({ params, searchParams }: PageProps<"/dashboard/schedule/[bookingId]">) {
  const { supabase, shop } = await requireShop();
  const { bookingId } = await params;
  if (!isUuid(bookingId)) notFound();
  const { data, error } = await supabase.rpc("r6_detail", { p_shop: shop.id, p_booking: bookingId });
  if (error) return <ReadError />;
  const booking = data as BookingDetail | null;
  if (!booking) notFound();
  const { saved } = await searchParams;
  const active = booking.status === "confirmed" || booking.status === "pending_deposit";
  const correctable = booking.status === "completed" || booking.status === "no_show";
  const targetStatus = booking.status === "completed" ? "no_show" : "completed";
  const started = Date.parse(booking.starts_at) <= Date.now();
  const day = seoulDay(new Date(booking.starts_at));
  const fields = [
    ["고객", booking.customer_name],
    ["휴대전화 번호", booking.customer_phone],
    ["시술", booking.service_name],
    ["예약 시간", `${seoulDateTime(booking.starts_at)} ~ ${seoulDateTime(booking.ends_at)}`],
    ["시술·준비", `${booking.duration_minutes}분 · ${booking.buffer_minutes}분`],
    ["예약 방식", booking.source === "online" ? "온라인" : "수동"],
    ["총 금액", won(booking.price_krw)],
    ["예약금", `${won(booking.deposit_krw)} · ${depositStatusLabel(booking)}`],
  ];
  if (booking.deposit_due_at) fields.push([depositDeadlineLabel(booking), seoulDateTime(booking.deposit_due_at)]);
  if (booking.money_followup_status === "review_needed") fields.push(["입금·환불 추가 확인", "확인 필요"]);
  if (booking.money_followup_status === "resolved_recorded") fields.push(["입금·환불 추가 확인", "처리 기록됨"]);

  const operations = [
    active && !started && (
      <Operation key={`move:${booking.revision}`} shop={shop.id} booking={booking} name="move" label="시간 변경">
        <Field label="새 시작 (서울 시간)" name="start" type="datetime-local" step={900}
          initial={`${day}T${seoulClock(booking.starts_at)}`} required hint="서울 시간 기준, 15분 단위로 입력해 주세요." />
      </Operation>
    ),
    active && (
      <Operation key={`cancel:${booking.revision}`} shop={shop.id} booking={booking} name="cancel" label="예약 취소">
        <Field label="취소 사유" name="reason" maxLength={200} required />
        {booking.deposit_krw > 0 && <p className="text-sm text-muted">예약을 취소한 뒤 예약금 입금이나 환불 여부를 확인해 주세요.</p>}
      </Operation>
    ),
    started && booking.status === "confirmed" && (
      <Operation key="complete" shop={shop.id} booking={booking} name="complete" label="시술 완료로 기록" />
    ),
    started && booking.status === "confirmed" && (
      <Operation key="no_show" shop={shop.id} booking={booking} name="no_show" label="노쇼로 기록" />
    ),
    correctable && (
      <Operation key={`correct:${booking.revision}`} shop={shop.id} booking={booking}
        name="correct" label={`${statusLabels[targetStatus]}로 정정`}>
        <input type="hidden" name="targetStatus" value={targetStatus} />
        <Field label="정정 사유" name="reason" maxLength={200} required />
      </Operation>
    ),
  ].filter(Boolean);

  return (
    <>
      <BackLink href={`/dashboard/schedule?date=${day}`}>일정으로 돌아가기</BackLink>
      <Heading title="예약 상세" saved={saved === "1"}
        actions={booking.deposit_krw > 0 && <Link prefetch={false} className="status-link" href={`/dashboard/deposits/${booking.id}`}>예약금 관리</Link>} />
      <div className={styles.detailGrid}>
        <div className={styles.detailMain}>
          <dl className={styles.detail}>
            <div><dt>상태</dt><dd className="state" data-state={booking.status}>{statusLabels[booking.status]}</dd></div>
            {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {(booking.cancellation_policy || booking.deposit_policy) && (
            <details className={styles.operation}>
              <summary>예약 당시 안내</summary>
              <p className="text-sm whitespace-pre-wrap">{booking.cancellation_policy}</p>
              <p className="text-sm whitespace-pre-wrap">{booking.deposit_policy}</p>
            </details>
          )}
        </div>
        <div className={styles.detailSide}>
          {operations.length > 0 && (
            <section aria-labelledby="operations-title">
              <h2 id="operations-title" className={styles.subTitle}>예약 처리</h2>
              {operations}
            </section>
          )}
          <section aria-labelledby="history-title">
            <h2 id="history-title" className={styles.subTitle}>변경 이력</h2>
            {booking.events.length === 0 ? <p className="text-muted">기록된 변경이 없어요.</p> : (
              <ul className={styles.history}>
                {booking.events.map((event) => (
                  <li key={event.id}>
                    <div className="min-w-0">
                      <p className={styles.eventTitle}>{eventLabels[event.type] ?? moneyEventLabels[event.type] ?? "예약 이력"}</p>
                      {event.channel && <p className={styles.eventNote}>{event.channel === "kakao" ? "카카오톡" : "전화"}</p>}
                      {event.from && event.to && <p className={styles.eventNote}>{seoulDateTime(event.from)} → {seoulDateTime(event.to)}</p>}
                      {event.reason && <p className={styles.eventNote}>{event.reason}</p>}
                    </div>
                    <time className={styles.eventTime} dateTime={event.at}>{seoulDateTime(event.at)}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
