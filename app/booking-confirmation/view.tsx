"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { bookingRequest } from "../../lib/booking/client";
import { type Confirmation, seoulDateTime, validToken, won } from "../../lib/booking/types";
import styles from "../book/booking.module.css";

const statusLabels = {
  pending_deposit: "예약금 입금 대기",
  confirmed: "예약 확정",
  completed: "이용 완료",
  no_show: "미방문",
  cancelled: "예약 취소",
  expired: "예약 만료",
};

export function ConfirmationView() {
  const [booking, setBooking] = useState<Confirmation>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [copied, setCopied] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const keepButton = useRef<HTMLButtonElement>(null);
  const displayedToken = useRef<string | null>(null);
  const inFlight = useRef<{ token: string } | null>(null);

  const load = useCallback(async (operation: "confirm" | "report" | "cancel" = "confirm") => {
    const token = window.location.hash.slice(1);
    if (operation !== "confirm" && displayedToken.current !== token) return;
    if (!validToken(token)) {
      inFlight.current = null;
      setMessage("예약을 확인하려면 발급받은 예약 확인 링크를 열어 주세요.");
      setBusy(false);
      return;
    }
    if (inFlight.current?.token === token) return;
    const request = { token };
    inFlight.current = request;
    setBusy(true);
    setMessage("");
    const result = await bookingRequest<Confirmation>(operation, {}, token);
    if (inFlight.current !== request || window.location.hash.slice(1) !== token) return;
    setConfirmingCancel(false);
    if (result.ok) {
      displayedToken.current = token;
      setBooking(result.data);
    } else {
      // After a lost response the old account or actions may no longer be valid.
      displayedToken.current = null;
      setBooking(undefined);
      setMessage(operation === "cancel" && result.code === "unavailable"
        ? "취소 결과를 확인하지 못했어요. 예약 상태를 다시 확인해 주세요."
        : result.message);
    }
    inFlight.current = null;
    setBusy(false);
  }, []);

  useEffect(() => {
    void load();
    function onLinkChange() {
      inFlight.current = null;
      displayedToken.current = null;
      setConfirmingCancel(false);
      setBooking(undefined);
      setCopied(false);
      void load();
    }
    window.addEventListener("hashchange", onLinkChange);
    return () => window.removeEventListener("hashchange", onLinkChange);
  }, [load]);

  useEffect(() => {
    if (!booking) return;
    // An unreported transfer expires no later than the visit. Refresh using DB-relative time.
    const deadline = booking.account ? booking.dueAt : booking.cancelBefore;
    if (!deadline) return;
    const ms = Date.parse(deadline) - Date.parse(booking.serverNow);
    if (!Number.isFinite(ms)) return;
    const timer = window.setTimeout(() => {
      if (!inFlight.current) {
        setBooking(undefined);
        void load();
      }
    }, Math.min(Math.max(1, ms), 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [booking, load]);

  useEffect(() => {
    if (confirmingCancel) {
      keepButton.current?.focus({ preventScroll: true });
      keepButton.current?.scrollIntoView({ block: "center" });
    }
  }, [confirmingCancel]);

  const awaiting = booking?.status === "pending_deposit" && booking.depositStatus === "awaiting_transfer";
  const reported = booking?.status === "pending_deposit" && booking.depositStatus === "reported";
  const canReport = booking?.canReport ?? (booking?.depositStatus === "awaiting_transfer" && booking.followup === "none"
    && ["pending_deposit", "expired", "cancelled"].includes(booking.status));
  const lateReport = canReport && (booking?.status === "cancelled" || booking?.status === "expired");
  const currentLabel = reported ? "사업자 입금 확인 대기" : booking ? statusLabels[booking.status] : "예약 확인";

  return (
    <main className={`booking-shell ${styles.main} ${styles.confirmation}`}>
      <div className={styles.content} aria-busy={busy}>
        <header className={styles.header}>
          <h1 aria-live="polite" className="section-title state" data-state={booking?.status}>{currentLabel}</h1>
        </header>
        {booking && (
          <>
            <dl className={`${styles.details} ${styles.receipt}`}>
              <div><dt>샵</dt><dd>{booking.shopName}</dd></div>
              <div><dt>시술</dt><dd>{booking.serviceName}</dd></div>
              <div><dt>방문</dt><dd>{seoulDateTime(booking.startsAt)}</dd></div>
              <div><dt>전화번호</dt><dd>끝 {booking.phoneLast4}자리</dd></div>
              <div><dt>총 금액</dt><dd>{won(booking.price)}</dd></div>
              {booking.deposit > 0 && <div><dt>예약금</dt><dd>{won(booking.deposit)}</dd></div>}
            </dl>
            {booking.cancelResult === "cancelled" && <p role="status">예약을 취소했어요.</p>}
            {booking.cancelResult === "already_cancelled" && <p role="status">이미 취소된 예약이에요.</p>}
            {awaiting && booking.account && (
              <section className={styles.transfer}>
                <h2>입금 안내</h2>
                <dl className={styles.details}>
                  <div><dt>계좌</dt><dd>{booking.account.bank} {booking.account.number}</dd></div>
                  <div><dt>예금주</dt><dd>{booking.account.holder}</dd></div>
                  {booking.dueAt && <div><dt>신고 기한</dt><dd>{seoulDateTime(booking.dueAt)}</dd></div>}
                </dl>
                <p>이체 후 기한 안에 이체 사실을 알려 주세요. 사업자의 확인 후 예약이 확정됩니다.</p>
                {booking.depositPolicy && <p className="whitespace-pre-wrap text-muted">{booking.depositPolicy}</p>}
              </section>
            )}
            {reported && <p>이체 신고가 접수됐어요. 사업자가 확인할 때까지 방문 시간은 유지됩니다.</p>}
            {booking.status === "expired" && (
              <p>신고 기한이 지나 방문 시간은 해제됐어요.</p>
            )}
            {booking.followup === "review_needed" && <p>사업자의 입금 내역 확인이 필요해요. 예약은 복원되지 않아요.</p>}
            {(awaiting || lateReport) && canReport && (
              <button className="auth-button" type="button" disabled={busy || confirmingCancel} onClick={() => void load("report")}>
                {busy ? "처리 중…" : lateReport ? "이미 이체한 내역 알리기" : "이체 사실 알리기"}
              </button>
            )}
            {booking.cancellationPolicy && <p className="whitespace-pre-wrap text-muted">{booking.cancellationPolicy}</p>}
            {booking.deposit > 0 && (
              <p>예약금은 자동 환불되지 않아요. 환불 여부와 금액은 사업자가 확인하고 별도로 처리해요.</p>
            )}
            {booking.cancelBefore ? (
              <section className={styles.cancel} aria-label="예약 취소">
                <h2>예약 취소 안내</h2>
                <p>{booking.cancelBefore === booking.startsAt ? "예약 시작" : seoulDateTime(booking.cancelBefore)} 전까지 직접 취소할 수 있어요.</p>
                {confirmingCancel ? (
                  <>
                    <p role="alert">예약을 취소할까요? 취소하면 다른 고객이 이 시간을 예약할 수 있어요.</p>
                    <button ref={keepButton} type="button" className={styles.time} disabled={busy} onClick={() => setConfirmingCancel(false)}>예약 유지</button>
                    <button type="button" className="auth-button" disabled={busy} onClick={() => void load("cancel")}>
                      {busy ? "처리 중…" : "취소 확정"}
                    </button>
                  </>
                ) : (
                  <button type="button" className={styles.time} disabled={busy} onClick={() => setConfirmingCancel(true)}>예약 취소하기</button>
                )}
              </section>
            ) : booking.status !== "cancelled" && (
              <p role="status">
                {booking.status === "confirmed" || booking.status === "pending_deposit"
                  ? "직접 취소 기한이 지났어요." : "종료된 예약은 직접 취소할 수 없어요."} 사업자에게 문의해 주세요.
              </p>
            )}
            <p className="text-sm text-muted">{booking.cancelBefore ? "이 링크로 예약을 조회하고 기한 내에 취소할 수 있어요." : "이 링크로 예약 내용을 확인할 수 있어요."} 다른 사람에게 공유하지 마세요.</p>
            <button type="button" className="text-link" onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.href);
                setCopied(true);
              } catch {
                setMessage("주소창에서 이 페이지의 링크를 직접 복사해 주세요.");
              }
            }}>{copied ? "예약 링크를 복사했어요" : "예약 링크 복사"}</button>
          </>
        )}
        {busy && !booking && <p role="status">예약 정보를 확인하는 중이에요.</p>}
        {message && <p className="auth-error" role="alert">{message}</p>}
        {(!busy && (booking || message)) && (
          <button type="button" className="text-link" onClick={() => void load()}>예약 상태 다시 확인</button>
        )}
      </div>
    </main>
  );
}
