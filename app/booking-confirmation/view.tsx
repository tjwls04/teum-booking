"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LookupGuide } from "../lookup-guide";
import type {CustomerAction} from "../../lib/booking-lookup/types";
import { bookingRequest } from "../../lib/booking/client";
import { type Confirmation, seoulDateTime, validToken, won } from "../../lib/booking/types";
import styles from "../book/booking.module.css";

const statusLabels = {
  pending_deposit: "예약금을 입금해 주세요",
  confirmed: "예약 확정",
  completed: "이용 완료",
  no_show: "미방문",
  cancelled: "예약 취소",
  expired: "예약 만료",
};

export function ConfirmationView({origin,session}:{origin?:string|null;session?:{
  id:string; load:(op:CustomerAction)=>Promise<Confirmation|undefined>; back:()=>void; logout:()=>void;
}}) {
  const [booking, setBooking] = useState<Confirmation>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [copied, setCopied] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const title=useRef<HTMLHeadingElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const displayedToken = useRef<string | null>(null);
  const inFlight = useRef<{ token: string } | null>(null);

  const load = useCallback(async (operation: "confirm" | "report" | "cancel" = "confirm") => {
    if(session){
      if(inFlight.current) return;
      const request={token:session.id};
      inFlight.current=request;
      setBusy(true);
      setConfirmingCancel(false);
      setMessage("");
      const detail=await session.load(operation);
      if(inFlight.current!==request) return;
      inFlight.current=null;
      setBooking(detail);
      if(!detail) setMessage("처리 결과를 확인하지 못했어요. 예약 상태를 다시 확인해 주세요.");
      setBusy(false);
      return;
    }
    const token = window.location.hash.slice(1);
    if (operation !== "confirm" && displayedToken.current !== token) return;
    if (!validToken(token)) {
      inFlight.current = null;
      setMessage("예약을 확인하려면 받아 둔 예약 확인 링크를 열어 주세요.");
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
  }, [session]);

  useEffect(() => {
    void load();
    if(session) {title.current?.focus();return ()=>{inFlight.current=null;};}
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
  }, [load,session]);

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
  const currentLabel = reported ? "샵에서 입금 확인 중" : booking ? statusLabels[booking.status] : "예약 확인";

  const reportButton = (awaiting || lateReport) && canReport && (
    <button className="auth-button" type="button" disabled={busy || confirmingCancel} onClick={() => void load("report")}>
      {busy ? "처리 중…" : lateReport ? "이미 입금한 내역 알리기" : "입금 알리기"}
    </button>
  );

  return (
    <main className={`booking-shell ${styles.main} ${styles.confirmation}`}>
      <div className={styles.content} aria-busy={busy}>
        {session && <div className={styles.row}><button type="button" className="text-link" onClick={session.back}>← 예약 목록</button>
          <button type="button" className="text-link" onClick={session.logout}>조회 종료</button></div>}
        <header className={styles.header}>
          <h1 ref={title} tabIndex={-1} aria-live="polite" className="section-title state" data-state={booking?.status}>{currentLabel}</h1>
        </header>
        {booking && (
          <>
            <dl className={`${styles.details} ${styles.receipt}`}>
              <div><dt>샵</dt><dd>{booking.shopName}</dd></div>
              <div><dt>시술</dt><dd>{booking.serviceName}</dd></div>
              <div><dt>방문 시간</dt><dd>{seoulDateTime(booking.startsAt)}</dd></div>
              <div><dt>전화번호</dt><dd>끝 {booking.phoneLast4}자리</dd></div>
              <div><dt>총 시술 금액</dt><dd>{won(booking.price)}</dd></div>
              {booking.deposit > 0 && !(awaiting && booking.account) && <div><dt>예약금</dt><dd>{won(booking.deposit)}</dd></div>}
            </dl>
            {booking.cancelResult === "cancelled" && <p role="status">예약을 취소했어요.</p>}
            {booking.cancelResult === "already_cancelled" && <p role="status">이미 취소된 예약이에요.</p>}
            {awaiting && booking.account && (
              <section className={styles.transfer}>
                <h2>입금 안내</h2>
                <dl className={styles.details}>
                  <div><dt>지금 입금할 예약금</dt><dd><strong>{won(booking.deposit)}</strong></dd></div>
                  <div><dt>계좌</dt><dd>{booking.account.bank} {booking.account.number}</dd></div>
                  <div><dt>예금주</dt><dd>{booking.account.holder}</dd></div>
                  {booking.dueAt && <div className={styles.deadline}><dt>예약금 입금 및 알림 기한</dt><dd>{seoulDateTime(booking.dueAt)}</dd></div>}
                </dl>
                <p>샵에서 입금을 확인하면 예약이 확정돼요.</p>
                {booking.depositPolicy && <p className="whitespace-pre-wrap text-muted">{booking.depositPolicy}</p>}
                {canReport && <p>이미 입금하셨다면 아래 버튼을 눌러 주세요.</p>}
                {reportButton}
              </section>
            )}
            {reported && <p>샵에 입금을 알렸어요. 샵이 확인할 때까지 예약 시간은 그대로 유지돼요.</p>}
            {booking.status === "expired" && (
              <p>예약금 입금 및 알림 기한이 지나 예약이 만료됐어요.</p>
            )}
            {booking.followup === "review_needed" && <p>예약은 종료됐어요. 입금 내역은 샵에 문의해 주세요.</p>}
            {!(awaiting && booking.account) && reportButton}
            {booking.cancellationPolicy && <p className="whitespace-pre-wrap text-muted">{booking.cancellationPolicy}</p>}
            {booking.deposit > 0 && (
              <p>환불 여부와 금액은 샵에서 확인해 별도로 처리해요.</p>
            )}
            {booking.cancelBefore ? (
              <section className={styles.cancel} aria-label="예약 취소">
                <h2>예약 취소 안내</h2>
                <p>{booking.cancelBefore === booking.startsAt ? "예약 시작" : seoulDateTime(booking.cancelBefore)} 전까지 직접 취소할 수 있어요.</p>
                {confirmingCancel ? (
                  <>
                    <p role="alert">예약을 취소할까요? 취소하면 다른 고객이 이 시간을 예약할 수 있어요.</p>
                    <div className={styles.cancelActions}>
                      <button ref={keepButton} type="button" className={styles.time} disabled={busy} onClick={() => setConfirmingCancel(false)}>예약 유지</button>
                      <button type="button" className="auth-button" disabled={busy} onClick={() => void load("cancel")}>
                        {busy ? "처리 중…" : "취소 확정"}
                      </button>
                    </div>
                  </>
                ) : (
                  <button type="button" className={styles.time} disabled={busy} onClick={() => setConfirmingCancel(true)}>예약 취소하기</button>
                )}
              </section>
            ) : booking.status !== "cancelled" && (
              <p role="status">
                {booking.status === "confirmed" || booking.status === "pending_deposit"
                  ? "직접 취소 기한이 지났어요." : "종료된 예약은 직접 취소할 수 없어요."} 샵에 문의해 주세요.
              </p>
            )}
            {!session && <><p className="text-sm text-muted">{booking.cancelBefore ? "이 링크에서 예약을 확인하고, 기한 안에는 취소도 할 수 있어요." : "이 링크로 예약 내용을 확인할 수 있어요."} 예약 확인 링크는 본인만 보관해 주세요.</p>
            <button type="button" className="text-link" onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.href);
                setCopied(true);
              } catch {
                setMessage("주소창에서 이 페이지의 링크를 직접 복사해 주세요.");
              }
            }}>{copied ? "예약 확인 링크를 복사했어요" : "예약 확인 링크 복사"}</button></>}
            {origin && booking.shopSlug && <LookupGuide origin={origin} shop={booking.shopName} slug={booking.shopSlug} />}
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
