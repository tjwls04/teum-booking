import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { seoulDateTime, won } from "../../../../lib/booking/types";
import { type DepositDetail, depositDeadlineLabel, depositStatusLabel, moneyEventLabels } from "../../../../lib/dashboard/deposits";
import { statusLabels } from "../../../../lib/dashboard/schedule";
import { requireShop } from "../../../../lib/dashboard/server";
import { isUuid } from "../../../../lib/dashboard/settings";
import styles from "../../dashboard.module.css";
import { BackLink } from "../../icons";
import { Heading, ReadError } from "../../section";
import { Field, ServiceRequestId, SettingsForm } from "../../settings-form";
import { recordDeposit } from "../actions";

const operations = {
  confirm: "입금 확인",
  receipt: "종료된 예약의 입금 기록",
  refund: "환불 기록",
  no_refund: "환불 없이 처리 기록",
} as const;

function DepositOperation({ shop, booking, operation }: {
  shop: string; booking: DepositDetail; operation: keyof typeof operations;
}) {
  const label = operations[operation];
  const isReceipt = operation === "confirm" || operation === "receipt";
  const acknowledgment = isReceipt ? "은행 입금 내역을 직접 확인했습니다."
    : operation === "refund" ? "직접 환불했고, 실제 환불한 금액을 확인했습니다."
      : "환불하지 않고 마무리하기로 한 것을 확인했습니다.";
  return (
    <details className={styles.operation}>
      <summary>{label}</summary>
      <SettingsForm action={recordDeposit} submitLabel={`${label} 저장`}>
        <ServiceRequestId initial={randomUUID()} />
        <input type="hidden" name="shop" value={shop} />
        <input type="hidden" name="booking" value={booking.id} />
        <input type="hidden" name="revision" value={booking.revision} />
        <input type="hidden" name="operation" value={operation} />
        {operation !== "no_refund" && (
          <Field name="amount" type="number" label={isReceipt ? "실제 입금액 (원)" : "실제 환불 금액 (원)"}
            initial={operation === "confirm" ? booking.deposit_krw : ""}
            min={1} max={operation === "refund" ? booking.refundable_krw : 2_147_483_647} step={1} required />
        )}
        <Field name="reason" label="처리 사유" maxLength={200} required={operation !== "confirm"}
          hint={operation === "confirm" ? "은행에서 확인한 입금 합계를 입력해 주세요. 예약금과 다르면 사유를 입력해 주세요. 차액이 기록되고 예약은 확정되지 않습니다." : "은행 계좌번호나 고객 연락처는 적지 마세요."} />
        <label className={styles.acknowledge}>
          <input type="checkbox" name="checked" value="yes" required />
          <span>{acknowledgment}</span>
        </label>
      </SettingsForm>
    </details>
  );
}

export default async function DepositDetails({ params, searchParams }: PageProps<"/dashboard/deposits/[bookingId]">) {
  const { supabase, shop } = await requireShop();
  const { bookingId } = await params;
  if (!isUuid(bookingId)) notFound();
  const { data, error } = await supabase.rpc("r7_deposit_detail", { p_shop: shop.id, p_booking: bookingId });
  if (error) return <ReadError />;
  const booking = data as DepositDetail | null;
  if (!booking) notFound();

  const { saved } = await searchParams;
  const pending = booking.status === "pending_deposit";
  const closed = booking.status === "cancelled" || booking.status === "expired";
  const review = booking.money_followup_status === "review_needed";
  const delayed = pending && booking.deposit_status === "reported" && booking.deposit_due_at
    && Date.parse(booking.deposit_due_at) <= Date.now();
  const verified = booking.deposit_status === "verified";
  const actualAmount = booking.events.find(({ type }) => verified
    ? type === "deposit_verified" || type === "deposit_verified_after_close"
    : type === "deposit_discrepancy")?.amount_krw;
  const actions: (keyof typeof operations)[] = [];
  if (pending) actions.push("confirm");
  if (closed && booking.deposit_status !== "verified") actions.push("receipt");
  if (closed && review) {
    if (booking.refundable_krw > 0) actions.push("refund");
    actions.push("no_refund");
  }

  return (
    <>
      <BackLink href="/dashboard/deposits">예약금 목록</BackLink>
      <Heading title="예약금 상세" description="실제 송금과 환불은 은행에서 진행하고, 이 화면에는 처리 결과만 기록하세요." saved={saved === "1"}
        actions={<Link prefetch={false} href={`/dashboard/schedule/${booking.id}`} className="status-link">예약 상세</Link>} />
      {delayed && <p className="auth-notice mb-4">입금 확인이 늦어지고 있어요. 확인할 때까지 예약 시간은 그대로예요.</p>}
      {pending && actualAmount != null && <p className="auth-notice mb-4">예약금과 다른 입금액이 기록됐어요. 실제 금액을 다시 확인해 주세요.</p>}
      <div className={styles.detailGrid}>
        <div className={styles.detailMain}>
          <dl className={styles.detail}>
            <div><dt>고객</dt><dd>{booking.customer_name}</dd></div>
            <div><dt>시술</dt><dd>{booking.service_name}</dd></div>
            <div><dt>방문</dt><dd>{seoulDateTime(booking.starts_at)}</dd></div>
            <div><dt>예약 상태</dt><dd className="state" data-state={booking.status}>{statusLabels[booking.status]}</dd></div>
            <div><dt>입금 상태</dt><dd className="state" data-state={booking.deposit_status}>{depositStatusLabel(booking)}</dd></div>
            <div><dt>예약 시 정한 예약금</dt><dd>{won(booking.deposit_krw)}</dd></div>
            {actualAmount != null && (
              <div><dt>{verified ? "확인된 입금액" : "기록된 입금액"}</dt><dd>{won(actualAmount)}{!verified && " · 차이 기록"}</dd></div>
            )}
            {actualAmount != null && actualAmount > booking.deposit_krw && (
              <div><dt>초과 입금액</dt><dd>{won(actualAmount - booking.deposit_krw)}</dd></div>
            )}
            {booking.deposit_due_at && <div><dt>{depositDeadlineLabel(booking)}</dt><dd>{seoulDateTime(booking.deposit_due_at)}</dd></div>}
            {review && <div><dt>추가 확인</dt><dd>확인 필요</dd></div>}
            {booking.money_followup_status === "resolved_recorded" && <div><dt>추가 확인</dt><dd>처리 기록됨</dd></div>}
            {closed && verified && <div><dt>환불액을 뺀 입금액</dt><dd>{won(booking.refundable_krw)}</dd></div>}
          </dl>
        </div>
        <div className={styles.detailSide}>
          {closed && <p className="text-sm text-muted">입금이나 환불을 기록해도 끝난 예약은 다시 열리지 않아요.</p>}
          {closed && review && booking.refundable_krw > 0 && (
            <p className="auth-notice">나눠서 환불했다면 모두 보낸 뒤 합계를 기록해 주세요. 저장하면 이번 추가 확인이 끝나요.</p>
          )}
          {actions.length > 0 && (
            <section aria-labelledby="record-title">
              <h2 id="record-title" className={styles.subTitle}>입금·환불 기록</h2>
              {actions.map((operation) => <DepositOperation key={`${operation}:${booking.revision}`} shop={shop.id} booking={booking} operation={operation} />)}
            </section>
          )}
          <section aria-labelledby="money-history-title">
            <h2 id="money-history-title" className={styles.subTitle}>입금·환불 내역</h2>
            {booking.events.length === 0 ? <p className="text-muted">아직 처리 기록이 없어요.</p> : (
              <ul className={styles.history}>
                {booking.events.map((event) => (
                  <li key={event.id}>
                    <div className="min-w-0">
                      <p className={styles.eventTitle}>{moneyEventLabels[event.type] ?? "입금·환불 기록"}</p>
                      {event.amount_krw != null && <p className={styles.eventNote}>{won(event.amount_krw)}</p>}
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
