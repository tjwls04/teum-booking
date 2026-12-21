"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ConfirmationView } from "../../../booking-confirmation/view";
import { type Prepared, type Receipt, lookupClient } from "../../../../lib/booking-lookup/client";
import { type ServerClock, leftAtEarliest, leftAtLatest, serverClock } from "../../../../lib/booking-lookup/clock";
import type { CustomerAction, LookupBooking, LookupList } from "../../../../lib/booking-lookup/types";
import { seoulDateTime } from "../../../../lib/booking/types";
import styles from "./find.module.css";

type Client = ReturnType<typeof lookupClient>;
const labels = {
  pending_deposit: "예약금 입금 대기",
  confirmed: "예약 확정",
  completed: "이용 완료",
  no_show: "미방문",
  cancelled: "예약 취소",
  expired: "예약 만료",
};
const expired = "예약 조회가 종료됐어요. 다시 인증해 주세요.";
const uncertain =
  "이 화면의 예약 정보는 숨겼어요. 조회 종료를 확인하지 못했어요. 인증 후 30분이 지나면 자동으로 종료돼요.";
const unsupported =
  "이 브라우저에서는 안전하게 인증할 수 없어요. 다른 브라우저나 기존 예약 확인 링크를 이용해 주세요.";
const retry = "예약 정보를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
function countdown(ms: number) {
  const n = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}
function deposit(b: LookupBooking) {
  if (b.depositStatus === "reported" && b.status !== "pending_deposit") return "입금 알림 접수";
  if (b.depositStatus === "verified") return "입금 확인";
  return "";
}

export function Finder({
  slug,
  shop,
  origin,
  serverNow,
}: {
  slug: string;
  shop: string;
  origin: string;
  serverNow: string;
}) {
  const flowKey = `lookup-flow:${slug}`;
  const api = useRef<Client | null>(null);
  const [list, setList] = useState<LookupList>();
  const [id, choose] = useState("");
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [code, setCode] = useState("");
  const [receipt, setReceipt] = useState<Receipt>();
  // Countdowns use the server's time and performance.now(); `now` is a performance.now() reading.
  const [clock, setClock] = useState<ServerClock>();
  const [busy, setBusy] = useState(true),
    [message, setMessage] = useState("");
  const [mode, setMode] = useState<"form" | "checking" | "retry" | "ending">("checking");
  const [now, tick] = useState(0);
  const [pending, setPending] = useState<Prepared>();
  const [locked, setLocked] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const active = useRef(false),
    running = useRef(false);
  const focusId = useRef("");
  const heading = useRef<HTMLHeadingElement>(null);
  const error = useRef<HTMLParagraphElement>(null);
  const otp = useRef<HTMLInputElement>(null);
  const sensitive = useRef<HTMLDivElement>(null);
  const clear = useCallback(() => {
    if (sensitive.current) sensitive.current.hidden = true;
    window.clearTimeout(timer.current);
    setList(undefined);
    choose("");
  }, []);
  const wipe = useCallback(() => {
    setName("");
    setPhone("");
    setCode("");
    setReceipt(undefined);
    setClock(undefined);
    setPending(undefined);
    setLocked(false);
    try {
      sessionStorage.removeItem(flowKey);
    } catch {}
  }, [flowKey]);
  const accept = useCallback(
    (data: Awaited<ReturnType<Client["list"]>>, start: number) => {
      if (!active.current || data.status === "stale") return;
      setBusy(false);
      clear();
      if (data.status === "authenticated") {
        wipe();
        const left = Date.parse(data.expiresAt) - Date.parse(data.serverNow) - (performance.now() - start);
        if (left > 0) {
          setList(data);
          setMode("form");
          setMessage("");
          timer.current = window.setTimeout(() => {
            clear();
            setMode("checking");
            const client = api.current;
            if (!client) return;
            timer.current = window.setTimeout(
              async () => {
                const then = performance.now();
                const current = await client.list();
                if (api.current === client) accept(current, then);
              },
              Math.max(0, Date.parse(data.expiresAt) - Date.parse(data.serverNow) - left),
            );
          }, left);
          return;
        }
      }
      if (data.status === "unconfirmed") {
        setMode("ending");
        setMessage(uncertain);
        return;
      }
      if (data.status === "unavailable" || data.status === "limited") {
        setMode("retry");
        setMessage(data.message || retry);
        return;
      }
      wipe();
      setMode("form");
      setMessage(expired);
    },
    [clear, wipe],
  );
  const refresh = useCallback(async () => {
    const client = api.current;
    if (!client) return;
    clear();
    setBusy(true);
    setMode("checking");
    setMessage("");
    const start = performance.now();
    const data = await client.list();
    if (api.current === client) accept(data, start);
  }, [accept, clear]);

  useEffect(() => {
    active.current = true;
    const client = lookupClient(slug, () => {
      clear();
      if (!running.current && active.current) {
        wipe();
        setMode("form");
        setBusy(false);
        setMessage(expired);
      }
    });
    api.current = client;
    if (client.hasContext()) void refresh();
    else {
      setBusy(false);
      setMode("form");
      try {
        const saved = JSON.parse(sessionStorage.getItem(flowKey) || "null");
        if (saved?.receipt || saved?.pending) {
          // The first reading is lost with the reload: count from this page's server time, which was read
          // after navigation started (performance.now() 0) and before this effect ran.
          setClock(serverClock(serverNow, 0, performance.now()));
          setReceipt(saved.receipt);
          setPending(saved.pending);
          setMessage("같은 이름과 휴대전화 번호를 다시 입력해 주세요.");
        }
      } catch {
        setMessage(unsupported);
      }
    }
    const hide = () => {
      if (!client.hasContext() && !sensitive.current) return;
      active.current = false;
      client.invalidate();
      clear();
      setMode("checking");
      setMessage("");
    };
    const leave = () => {
      hide();
      setName("");
      setPhone("");
      setCode("");
      setLocked(false);
    };
    const show = () => {
      if (active.current || document.hidden) return;
      active.current = true;
      if (client.hasContext()) void refresh();
      else {
        setMode("form");
        setBusy(false);
        wipe();
        setMessage(expired);
      }
    };
    const visibility = () => (document.hidden ? hide() : show());
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", show);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active.current = false;
      client.dispose();
      api.current = null;
      window.clearTimeout(timer.current);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", show);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [slug, flowKey, refresh, clear, wipe, serverNow]);

  useEffect(() => {
    if (!receipt) return;
    const update = () => tick(performance.now());
    update();
    const handle = window.setInterval(update, 1000);
    // Background tabs throttle the interval; redraw as soon as the page is visible again.
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(handle);
      document.removeEventListener("visibilitychange", update);
    };
  }, [receipt]);
  useEffect(() => {
    if (message) error.current?.focus();
    if (list) {
      if (sensitive.current) sensitive.current.hidden = false;
      const target = focusId.current && document.getElementById(focusId.current);
      (target || heading.current)?.focus();
      focusId.current = "";
    }
  }, [list, message]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const client = api.current;
    if (!client || running.current) return;
    const input = { name: name.trim(), phone: phone.replace(/[ -]/g, "") };
    if (!input.name || /[\p{Cc}\p{Cs}]/u.test(input.name) || !/^01[016789][0-9]{7,8}$/.test(input.phone)) {
      setMessage("이름과 휴대전화 번호를 확인해 주세요.");
      return;
    }
    const verifying =
      receipt && !pending && (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "resend";
    if (verifying && !/^\d{6}$/.test(code)) {
      setMessage("인증번호 6자리를 입력해 주세요.");
      return;
    }
    running.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (verifying && receipt) {
        const started = performance.now();
        const data = await client.verify(input, receipt, code);
        if (api.current !== client || !active.current) return;
        setCode("");
        if (
          data.status === "invalid" ||
          data.status === "locked" ||
          data.status === "restart" ||
          data.status === "limited" ||
          data.status === "unsupported"
        ) {
          if (data.status === "restart" || data.status === "locked") wipe();
          setMessage(
            data.message || (data.status === "unsupported" ? unsupported : "인증번호를 다시 확인해 주세요."),
          );
        } else accept(data, started);
        return;
      }
      const prepared = pending || (await client.prepare(receipt));
      if ("status" in prepared) {
        setMessage(prepared.message || (prepared.status === "unsupported" ? unsupported : retry));
        if (prepared.status === "restart") wipe();
        return;
      }
      setPending(prepared);
      setLocked(true);
      sessionStorage.setItem(flowKey, JSON.stringify({ pending: prepared, receipt }));
      const sentAt = performance.now();
      const answered: { at: string | null } = { at: null };
      const result = await client.request(input, prepared, (at) => {
        answered.at = at;
      });
      if (api.current !== client) return;
      if (result.status === "unavailable") {
        setMessage(result.message || "인증번호 요청 결과를 확인하지 못했어요. ‘다시 시도하기’를 눌러 주세요.");
        return;
      }
      setPending(undefined);
      setLocked(!!receipt && locked);
      sessionStorage.setItem(
        flowKey,
        JSON.stringify({ receipt: result.status === "accepted" ? result : receipt }),
      );
      if (result.status === "accepted") {
        const at = performance.now();
        setLocked(true);
        // The header carries the server's time of this answer; a recovered receipt keeps its original deadlines.
        setClock(serverClock(answered.at, sentAt, at) ?? serverClock(serverNow, 0, at));
        setReceipt(result);
        tick(at);
        setCode("");
        requestAnimationFrame(() => otp.current?.focus());
      } else {
        if (result.status === "restart") wipe();
        setMessage(result.message || retry);
      }
    } catch {
      setMessage(unsupported);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const logout = useCallback(async () => {
    const client = api.current;
    if (!client || running.current) return;
    running.current = true;
    setBusy(true);
    clear();
    wipe();
    setMode("ending");
    const result = await client.logout();
    running.current = false;
    if (api.current !== client) return;
    setBusy(false);
    setMode(result.status === "closed" || !client.hasContext() ? "form" : "ending");
    setMessage(result.status === "closed" ? "예약 조회를 종료했어요." : uncertain);
  }, [clear, wipe]);
  const session = useMemo(
    () => ({
      id,
      logout,
      back() {
        focusId.current = id;
        void refresh();
      },
      async load(op: CustomerAction) {
        const result = await api.current?.action(op, id);
        if (result?.status === "detail") return result.booking;
        if (result?.status === "expired" || result?.status === "forbidden") void refresh();
      },
    }),
    [id, logout, refresh],
  );

  // Expiry is counted at the latest possible server time and the resend wait at the earliest, so the screen never
  // shows a code valid for longer, or a resend available sooner, than the server allows.
  const expiresIn = receipt && clock ? leftAtLatest(receipt.expiresAt, clock, now) : 0;
  const resendIn = receipt && clock ? leftAtEarliest(receipt.resendAt, clock, now) : 0;
  const reset = async () => {
    if (busy) return;
    const flow = receipt?.flow || pending?.flow;
    if (flow) {
      setBusy(true);
      const result = await api.current?.abandon(flow);
      setBusy(false);
      if (result?.status !== "closed" && result?.status !== "restart") {
        setMessage("인증을 종료하지 못했어요. 다시 시도해 주세요.");
        return;
      }
    }
    wipe();
    setMessage("");
    setMode("form");
  };
  return (
    <>
      {list ? (
        <div ref={sensitive}>
          {id ? (
            <ConfirmationView origin={origin} session={session} />
          ) : (
            <main className={`booking-shell ${styles.main}`}>
              <div className={styles.top}>
                <p>{shop}</p>
                <button type="button" className="text-link" onClick={logout}>
                  조회 종료
                </button>
              </div>
              <h1 className="section-title" ref={heading} tabIndex={-1}>
                내 예약
              </h1>
              {!list.upcoming.length && !list.ended.length ? (
                <p role="status">입력한 정보와 일치하는 예약이 없어요. 예약한 샵과 이름을 확인해 주세요.</p>
              ) : (
                (["upcoming", "ended"] as const).map((k) => (
                  <section key={k}>
                    <h2>
                      {k === "upcoming" ? "예정된 예약" : "최근 30일 종료된 예약"}{" "}
                      <span>{list[k].length}</span>
                    </h2>
                    {!list[k].length && <p className="text-muted">예약이 없어요.</p>}
                    {list[k].map((b) => (
                      <button
                        className={styles.item}
                        key={b.bookingId}
                        id={b.bookingId}
                        type="button"
                        onClick={() => choose(b.bookingId)}
                      >
                        <strong>{seoulDateTime(b.startsAt)}</strong>
                        <span>{b.serviceName}</span>
                        <span className="text-muted">
                          {b.status === "pending_deposit" && b.depositStatus === "reported"
                            ? "샵에서 입금 확인 중"
                            : labels[b.status]}
                          {deposit(b) && ` · ${deposit(b)}`}
                        </span>
                        <small>상세 보기 →</small>
                      </button>
                    ))}
                  </section>
                ))
              )}
              <a className="text-link" href={`/book/${slug}`}>
                예약 페이지로 돌아가기
              </a>
            </main>
          )}
        </div>
      ) : (
        <main className={`booking-shell ${styles.main}`}>
          <header>
            <p>{shop}</p>
            <h1 className="section-title">내 예약 찾기</h1>
          </header>
          {message && (
            <p
              role="alert"
              id="lookup-message"
              ref={error}
              tabIndex={-1}
              className={message === "예약 조회를 종료했어요." ? "auth-notice" : "auth-error"}
            >
              {message}
            </p>
          )}
          {mode === "checking" ? (
            <p role="status">예약 정보를 확인하고 있어요.</p>
          ) : mode === "ending" ? (
            <button className="auth-button" type="button" disabled={busy} onClick={logout}>
              조회 종료 다시 시도
            </button>
          ) : mode === "retry" ? (
            <>
              <button className="auth-button" type="button" onClick={refresh}>
                예약 목록 다시 확인
              </button>
              <button type="button" className="text-link" onClick={logout}>
                조회 종료
              </button>
            </>
          ) : (
            <form onSubmit={submit} className={styles.form}>
              <p>예약할 때 입력한 이름과 휴대전화 번호를 입력해 주세요.</p>
              <label>
                이름
                <input
                  aria-describedby={message ? "lookup-message" : undefined}
                  className="auth-input"
                  required
                  maxLength={60}
                  autoComplete="name"
                  value={name}
                  readOnly={locked || busy}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                휴대전화 번호
                <input
                  aria-describedby={message ? "lookup-message" : undefined}
                  className="auth-input"
                  type="tel"
                  required
                  maxLength={20}
                  autoComplete="tel-national"
                  placeholder="010-0000-0000"
                  value={phone}
                  readOnly={locked || busy}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
              {receipt && !pending && (
                <>
                  <p role="status" className="auth-notice">
                    {receipt.message}
                  </p>
                  <label>
                    인증번호
                    <input
                      ref={otp}
                      aria-describedby={message ? "lookup-message" : undefined}
                      className="auth-input"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="숫자 6자리"
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    />
                  </label>
                  <span role="status" className="sr-only">
                    {expiresIn <= 0
                      ? "인증번호가 만료됐어요."
                      : resendIn <= 0
                        ? "인증번호를 다시 받을 수 있어요."
                        : ""}
                  </span>
                  <small>
                    {expiresIn > 0
                      ? `남은 시간 ${countdown(expiresIn)}`
                      : "인증번호가 만료됐어요. 다시 받아 주세요."}
                  </small>
                </>
              )}
              <button type="submit" className="auth-button" disabled={busy}>
                {busy
                  ? "확인 중…"
                  : pending
                    ? "다시 시도하기"
                    : receipt
                      ? "내 예약 확인하기"
                      : "인증번호 받기"}
              </button>
              {receipt && !pending && (
                <button
                  type="submit"
                  className="text-link"
                  value="resend"
                  disabled={busy || resendIn > 0}
                >
                  인증번호 재전송
                  {resendIn > 0 && ` (${countdown(resendIn)})`}
                </button>
              )}
              {(receipt || pending) && (
                <button type="button" className="text-link" disabled={busy} onClick={reset}>
                  입력 정보 수정
                </button>
              )}
            </form>
          )}
          <a className="text-link" href={`/book/${slug}`}>
            ← 예약 페이지로 돌아가기
          </a>
        </main>
      )}
    </>
  );
}
