"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { bookingRequest } from "../../../lib/booking/client";
import { type BookingRequest, bookingTerms, type Catalog, consentVersion, seoulClock, validToken, won } from "../../../lib/booking/types";
import { measureBottomBar } from "../../bottom-bar";
import { dateLabel, VisitDates } from "./visit-dates";
import styles from "../booking.module.css";

// 고객이 동의한 조건은 새로고침 뒤에도 동의를 비교하는 데만 쓰고 서버로 보내지 않는다.
type Consent = { terms: string; accountRevision?: string };
type Envelope = { token: string; booking: BookingRequest } & Partial<Consent>;
type Times = { key: string; value: string[]; error?: string };
const failed = "예약이 됐는지 아직 확인하지 못했어요. ‘예약 신청 다시 확인’을 눌러 주세요.";

function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function BookingForm({ slug, lookup }: { slug: string; lookup:boolean }) {
  const dialog=useRef<HTMLDialogElement>(null);
  const opener=useRef<HTMLButtonElement>(null);
  const selectionKey=`teum-visit:${slug}`;
  const storageKey = `teum-r5-pending:${slug}`;
  const [catalog, setCatalog] = useState<Catalog>();
  const [catalogError, setCatalogError] = useState("");
  const [catalogRequest, refreshCatalog] = useState({ slug });
  const [slotVersion, refreshSlots] = useState(0);
  const [serviceId, setService] = useState("");
  const [day, setDay] = useState("");
  const [start, setStart] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [consent, setConsent] = useState<Consent>();
  const [times, setTimes] = useState<Times>();
  const [pending, setPending] = useState<Envelope>();
  const [localReady, setLocalReady] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [invalid, setInvalid] = useState<"name" | "phone">();
  const heading = useRef<HTMLHeadingElement>(null);
  const timeHeading = useRef<HTMLHeadingElement>(null);
  const retryTimes = useRef<HTMLButtonElement>(null);
  // 늦게 도착한 조건으로 조회가 다시 시작되면 초점이 있는 버튼이 먼저 사라진다.
  const bindRetryTimes = useCallback((button: HTMLButtonElement | null) => {
    if (!button && retryTimes.current && document.activeElement === retryTimes.current) {
      (timeHeading.current ?? heading.current)?.focus();
    }
    retryTimes.current = button;
  }, []);
  const retryCatalog = useRef<HTMLButtonElement>(null);
  const requestError = useRef<HTMLParagraphElement>(null);
  const submitting = useRef(false);

  useEffect(() => {
    if (!message) return;
    requestError.current?.focus({ preventScroll: true });
    requestError.current?.scrollIntoView({ block: "center" });
  }, [message]);
  // 시술 변경과 단계 이동으로 달력이 다시 열려도 보조 조회 속도를 유지한다.
  const nextPreview = useRef(0);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (!raw && lookup) {
        const saved=sessionStorage.getItem(selectionKey);
        sessionStorage.removeItem(selectionKey);
        if(saved){
          try{
            const choice=JSON.parse(saved);
            if(typeof choice?.service==="string" && typeof choice.day==="string" && typeof choice.start==="string"){
              setService(choice.service);setDay(choice.day);setStart(choice.start);
            }
          }catch{}
        }
      }
      if (raw) {
        const stored: Envelope = JSON.parse(raw);
        if (!validToken(stored?.token) || stored.booking?.slug !== slug || typeof stored.booking.key !== "string") {
          setMessage("앞서 보낸 예약 신청을 불러올 수 없어요. 다시 신청하기 전에 예약이 이미 됐는지 확인해 주세요.");
          return;
        }
        setPending(stored);
        setReview(true);
        setCustomerName(stored.booking.name);
        setCustomerPhone(stored.booking.phone);
        setService(stored.booking.service);
        setDay(new Date(stored.booking.start).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }));
        if (typeof stored.terms === "string") {
          setConsent({ terms: stored.terms, accountRevision: stored.accountRevision });
        }
      }
      setLocalReady(true);
    } catch {
      setMessage("이 브라우저에는 예약 진행 정보를 저장할 수 없어요.");
    }
  }, [slug, storageKey,lookup,selectionKey]);

  useEffect(() => {
    let current = true;
    bookingRequest<Catalog>("catalog", catalogRequest).then((result) => {
      if (!current) return;
      if (result.ok) {
        if (document.activeElement === retryCatalog.current) {
          const next = result.data.services.length ? timeHeading.current : null;
          (next ?? heading.current)?.focus();
        }
        setCatalog(result.data);
        setCatalogError("");
        setDay((value) => value >= result.data.today && value <= result.data.lastDay ? value : result.data.today);
        setService((value) => result.data.services.some((item) => item.id === value) ? value : result.data.services[0]?.id ?? "");
      } else {
        setCatalogError(result.message);
      }
    });
    return () => { current = false; };
  }, [catalogRequest]);

  const service = catalog?.services.find((item) => item.id === serviceId);
  // 동의는 체크 당시의 예약 조건과 현재 조건이 같을 때만 유지한다.
  const terms = catalog && service ? bookingTerms(catalog, service) : "";
  const accountRevision = service && service.deposit > 0 ? catalog?.depositAccountRevision ?? undefined : undefined;
  const consented = terms !== "" && consent?.terms === terms && consent.accountRevision === accountRevision;
  const termsChanged = terms !== "" && consent !== undefined && !consented;
  const accountChanged = consent?.accountRevision !== undefined && consent.accountRevision !== accountRevision;
  const revision = service?.revision;
  const policy = catalog?.policyRevision;
  const slotKey = `${serviceId}:${day}:${revision}:${policy}:${slotVersion}`;
  useEffect(() => {
    if (!serviceId || !day || !revision || !policy) return;
    let current = true;
    bookingRequest<string[]>("slots", { slug, service: serviceId, day, revision, policy }).then((result) => {
      if (!current) return;
      setTimes(result.ok
        ? { key: slotKey, value: result.data }
        : { key: slotKey, value: [], error: result.message });
    });
    return () => { current = false; };
  }, [slug, serviceId, day, revision, policy, slotKey]);

  useEffect(()=>{
    function restore(e:PageTransitionEvent){
      if(e.persisted && !pending){
        dialog.current?.close();
        setTimes(undefined);
        refreshCatalog({slug});
        refreshSlots(v=>v+1);
      }
    }
    window.addEventListener("pageshow",restore);
    return ()=>window.removeEventListener("pageshow",restore);
  },[slug,pending]);

  async function transmit(envelope: Envelope) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage("");
    const result = await bookingRequest<{ created: boolean }>("create", envelope.booking, envelope.token);
    if (result.ok) {
      try { sessionStorage.removeItem(storageKey); } catch {}
      window.location.replace(`/booking-confirmation#${envelope.token}`);
      return;
    }

    // These DB checks happen after successful idempotency lookup under the shop lock.
    if (["r5_revision", "r5_time"].includes(result.code)) {
      try {
        sessionStorage.removeItem(storageKey);
        setPending(undefined);
        setStart("");
        refreshCatalog({ slug });
        refreshSlots((value) => value + 1);
        setMessage(result.message);
      } catch {
        setMessage(failed);
      }
    } else {
      setMessage(result.code === "unavailable" || result.code === "r5_missing" ? failed : result.message);
    }
    submitting.current = false;
    setBusy(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || catalogError || submitting.current || pending || !service || !policy || !localReady || !validTimes?.value.includes(start)) return;

    const form = new FormData(event.currentTarget);
    if (!consented || form.get("consent") !== "yes") return;
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").replace(/[ -]/g, "");
    const field = !name || /[\p{Cc}]/u.test(name) ? "name" : !/^01[016789][0-9]{7,8}$/.test(phone) ? "phone" : undefined;
    if (field) {
      setInvalid(field);
      event.currentTarget.querySelector<HTMLInputElement>(`input[name="${field}"]`)?.focus();
      return;
    }
    if(!dialog.current || dialog.current.open) return;
    setCustomerName(name);setCustomerPhone(String(form.get("phone")??""));
    dialog.current.showModal();
    dialog.current.querySelector("h2")?.focus();
  }

  async function confirmContact(){
    if(!dialog.current?.open || !service || !policy || pending || submitting.current || !consented || !selected || catalogError) return;
    dialog.current.close();
    const name=customerName.trim(), phone=customerPhone.replace(/[ -]/g,"");
    try {
      const envelope = {
        token: newToken(),
        booking: { slug, service: service.id, start, revision: service.revision, policy, name, phone, consent: consentVersion, key: crypto.randomUUID() },
        terms,
        accountRevision,
      };
      sessionStorage.setItem(storageKey, JSON.stringify(envelope));
      setPending(envelope);
      await transmit(envelope);
    } catch {
      setMessage("예약 진행 정보를 저장할 수 없어 신청을 보내지 못했어요.");
    }
  }

  const validTimes = times?.key === slotKey ? times : undefined;
  useEffect(() => {
    // 직접 재시도한 동안에만 초점을 돌린다. 다른 곳으로 이동했다면 따라가지 않는다.
    if (document.activeElement !== timeHeading.current) return;
    if (catalogError) retryCatalog.current?.focus();
    else if (validTimes?.error) retryTimes.current?.focus();
  }, [catalogError, validTimes]);
  const selected = !!validTimes?.value.includes(start);
  useEffect(()=>{
    if (!pending && start && validTimes && !validTimes.error && !selected) {
      dialog.current?.close();
      setStart("");
      setMessage("선택한 시간에 예약할 수 없어요. 다른 시간을 선택해 주세요.");
    }
  },[pending,start,validTimes,selected]);
  const visit = day ? dateLabel(day) : "";
  const error = invalid === "phone"
    ? "휴대전화 번호를 확인해 주세요. 010 등으로 시작하는 10~11자리 숫자를 입력해 주세요."
    : "이름을 확인해 주세요. 공백만 입력할 수 없어요.";
  const requestNotice = message && <p ref={requestError} tabIndex={-1} className="auth-error" role="alert">{message}</p>;

  const summary = service && (
    <>
      <div className={styles.selected} aria-live={review ? undefined : "polite"}>
        <strong>{service.name}</strong>
        <span>{visit}{visit && " · "}{selected ? seoulClock(start) : "시간을 선택해 주세요"}</span>
        {review && (
          <div className="grid text-sm text-muted">
            <span>시술 시간 {service.duration}분</span>
            {service.buffer > 0 && <span>시술 후 샵 준비 시간 {service.buffer}분</span>}
          </div>
        )}
      </div>
      <dl className={styles.details}>
        <div><dt>총 시술 금액</dt><dd>{won(service.price)}</dd></div>
        <div><dt>{service.deposit > 0 ? "입금할 예약금" : "예약금"}</dt><dd>{service.deposit ? won(service.deposit) : "없음"}</dd></div>
      </dl>
    </>
  );

  function changeStep(next: boolean) {
    setReview(next);
    setInvalid(undefined);
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }

  return (
    <main className={`booking-shell ${styles.main}`}>
      <div className={styles.content}>
        <header className={styles.header}>
          <h1 ref={heading} tabIndex={-1} className="section-title">{catalog?.name ?? "고객 예약"}</h1>
          {service && !pending && (
            <ol className={styles.steps} aria-label="예약 단계">
              <li aria-current={!review ? "step" : undefined}>1. 시술·일정</li>
              <li aria-hidden="true">›</li>
              <li aria-current={review ? "step" : undefined}>2. 예약 확인</li>
            </ol>
          )}
        </header>
        {lookup && catalog && !review && !pending && <p className={styles.findLink}>이미 예약하셨나요?{" "}
          <a className="text-link" href={`/book/${slug}/find`} onClick={()=>{
            try{sessionStorage.setItem(selectionKey,JSON.stringify({service:serviceId,day,start}));}catch{}
          }}>내 예약 찾기 →</a></p>}
        {pending ? (
          <section className={styles.section} aria-busy={busy}>
            <h2 className="font-bold text-pine">예약 신청 내역 확인</h2>
            <p className="text-muted">선택한 시간은 {seoulClock(pending.booking.start)}입니다.</p>
            <p className="text-muted">앞서 보낸 예약 신청을 다시 확인해요. 아직 접수되지 않았다면 같은 내용으로 예약을 진행해요. 중복으로 예약되지 않아요.</p>
            {requestNotice}
            <button className="auth-button" type="button" disabled={busy} onClick={() => void transmit(pending)}>
              {busy ? "확인 중…" : "예약 신청 다시 확인"}
            </button>
          </section>
        ) : (
          <>
            {catalogError && (
              <div>
                <p className="auth-error" role="alert">{catalogError}</p>
                <button ref={retryCatalog} type="button" className="text-link" onClick={() => refreshCatalog({ slug })}>샵 정보 다시 불러오기</button>
              </div>
            )}
            {!catalog && !catalogError && <p role="status">샵 정보를 불러오는 중이에요.</p>}
            {catalog && !catalog.services.length && <p>현재 예약할 수 있는 시술이 없어요.</p>}
            {catalog && service && (
              <form onSubmit={submit} className={styles.layout}>
                {review && (
                  <section className={styles.review} aria-label="예약 내용">
                    <div className={styles.row}>
                      <h2>예약 내용</h2>
                      <button className="text-link" type="button" onClick={() => changeStep(false)}>시술·일정 변경</button>
                    </div>
                    {summary}
                  </section>
                )}
                <div className={styles.content}>
                  {requestNotice}
                  {(!review || !start) && (
                    <>
                      <section aria-label="시술 선택">
                        <h2>시술 선택</h2>
                        {catalog.services.map((item) => (
                          <button type="button" key={item.id} className={styles.service}
                            aria-pressed={serviceId === item.id} value={item.id}
                            onClick={() => {
                              if (serviceId === item.id) return;
                              setTimes(undefined);
                              setService(item.id);
                              setStart("");
                              setConsent(undefined);
                            }}>
                            <span>
                              {item.name}
                              <small>시술 {item.duration}분{item.buffer > 0 && ` · 준비 ${item.buffer}분`}</small>
                            </span>
                            <b>{won(item.price)}</b>
                          </button>
                        ))}
                        {service.description && <p className="mt-3 whitespace-pre-wrap text-muted">{service.description}</p>}
                      </section>
                      <VisitDates key={`${serviceId}:${revision}:${policy}:${slotVersion}`}
                        slug={slug} service={serviceId} revision={service.revision} policy={catalog.policyRevision}
                        nextPreview={nextPreview} today={catalog.today} lastDay={catalog.lastDay} day={day}
                        selectedStatus={!validTimes ? "" : validTimes.error ? "오류" : validTimes.value.length ? "가능" : "예약 불가"}
                        onSelect={(date) => {
                          if (date === day) return;
                          setDay(date);
                          setStart("");
                          setTimes(undefined);
                        }} />
                      <section aria-label="방문 시간" className={styles.section}>
                        <div className={styles.row}><h2 ref={timeHeading} tabIndex={-1}>방문 시간</h2><small>서울 시간 기준</small></div>
                        {!validTimes && <p role="status">가능한 시간을 불러오는 중이에요.</p>}
                        {validTimes?.error && (
                          <div>
                            {validTimes.error !== message && <p className="auth-error" role="alert">{validTimes.error}</p>}
                            <button ref={bindRetryTimes} type="button" className="text-link" onClick={() => {
                              timeHeading.current?.focus();
                              setStart("");
                              refreshCatalog({ slug });
                              refreshSlots((value) => value + 1);
                            }}>예약 조건 다시 불러오기</button>
                          </div>
                        )}
                        {validTimes && !validTimes.error && !validTimes.value.length && <p role="status">이 날짜에 예약 가능한 시간이 없어요.</p>}
                        {!!validTimes?.value.length && ["오전", "오후"].map((period, index) => {
                          const slots = validTimes.value.filter((time) => (seoulClock(time) < "12:00") === (index === 0));
                          return (
                            <div key={period} className={styles.period}>
                              <h3>{period}</h3>
                              <div className={styles.times}>
                                {!slots.length && <small>예약 불가</small>}
                                {slots.map((time) => (
                                  <button className={styles.time} type="button" key={time} aria-pressed={start === time}
                                    onClick={() => {
                                      setStart(time);
                                      if (localReady) setMessage("");
                                      if (review) changeStep(true);
                                    }}>
                                    {seoulClock(time)}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </section>
                    </>
                  )}
                  {review && (
                    <>
                      <fieldset className={styles.section}>
                        <legend>예약자 정보</legend>
                        <div className={styles.fields}>
                          <div><label>이름<input className="auth-input" name="name" autoComplete="name" maxLength={60}
                            aria-invalid={invalid === "name"} aria-describedby={invalid === "name" ? "name-error" : undefined}
                            value={customerName} onChange={(event) => {
                              setCustomerName(event.currentTarget.value);
                              if (invalid === "name") setInvalid(undefined);
                            }} required />
                            </label>
                            {invalid === "name" && <p id="name-error" className="auth-error" role="alert">{error}</p>}
                          </div>
                          <div><label>휴대전화 번호<input className="auth-input" name="phone" type="tel" autoComplete="tel-national"
                            placeholder="010-0000-0000" maxLength={20}
                            aria-invalid={invalid === "phone"} aria-describedby={invalid === "phone" ? "phone-error" : undefined}
                            value={customerPhone} onChange={(event) => {
                              setCustomerPhone(event.currentTarget.value);
                              if (invalid === "phone") setInvalid(undefined);
                            }} required />
                            </label>
                            {invalid === "phone" && <p id="phone-error" className="auth-error" role="alert">{error}</p>}
                          </div>
                        </div>
                      </fieldset>
                      <fieldset className={styles.section}>
                        <legend>예약 조건</legend>
                        {service.deposit > 0 && (
                          <>
                            <h3>예약금 안내</h3>
                            <p>예약을 신청하면 입금 계좌를 안내해 드려요.</p>
                            <p>예약 신청 후 {catalog.reportMinutes}분 이내에 예약금을 입금하고 ‘입금 알리기’를 눌러 주세요. 예약 시작 시간이 더 빠르면 시작 전에 두 가지를 모두 마쳐 주세요.</p>
                            <p>샵에서 입금을 확인하면 예약이 확정돼요.</p>
                            <p className="whitespace-pre-wrap text-muted">{catalog.depositPolicy}</p>
                          </>
                        )}
                        {service.deposit === 0 && <p>예약금 없이 바로 확정돼요.</p>}
                        <h3>취소 안내</h3>
                        <p className="text-muted">
                          {service.deposit > 0 && catalog.cancellationMinutes > 0 && "확정 전에는 예약 시작 전까지 직접 취소할 수 있어요. "}
                          {catalog.cancellationMinutes === 0
                            ? "예약 시작 전까지 직접 취소할 수 있어요."
                            : `확정 예약은 시작 ${catalog.cancellationMinutes}분 전부터 직접 취소할 수 없어요.`}
                        </p>
                        {catalog.cancellationPolicy && <p className="whitespace-pre-wrap text-muted">{catalog.cancellationPolicy}</p>}
                      </fieldset>
                      {termsChanged && <p className="auth-notice" role="status">{accountChanged
                        ? "예약금 입금 계좌가 바뀌었어요. 예약 조건을 확인한 뒤 다시 동의해 주세요. 새 계좌는 신청 후 안내해 드려요."
                        : "예약 조건이 바뀌었어요. 위 안내를 확인하고 다시 동의해 주세요."}</p>}
                      <label className={styles.choice}>
                        <input type="checkbox" name="consent" value="yes" required checked={consented}
                          onChange={(event) => setConsent(event.currentTarget.checked ? { terms, accountRevision } : undefined)} />
                        <span>예약 조건을 확인했으며, 예약 처리 및 문의 대응을 위한 이름·휴대전화 번호 수집과 이용에 동의합니다. (필수)</span>
                      </label>
                      <div className={styles.submit}>
                        <button ref={opener} className="auth-button" type="submit" disabled={!localReady || !selected || !!catalogError}>
                          {service.deposit > 0 ? "예약 신청하기" : "예약하기"}
                        </button>
                      </div>
                    </>
                  )}
                </div>
                {!review && (
                  <aside className={`${styles.review} ${styles.next}`} aria-label="예약 내용" ref={measureBottomBar}>
                    {summary}
                    <div className={styles.submit}>
                      <button className="auth-button" type="button" disabled={!localReady || !selected || !!catalogError}
                        onClick={() => changeStep(true)}>예약자 정보 입력 <span aria-hidden="true">→</span></button>
                    </div>
                  </aside>
                )}
              </form>
            )}
            {!(catalog && service) && requestNotice}
          </>
        )}
      </div>
      <dialog ref={dialog} className={styles.contact} aria-labelledby="contact-title" aria-describedby="contact-hint"
        onCancel={()=>opener.current?.focus()} onClose={e=>{
          if(!submitting.current) {
            if(e.currentTarget.returnValue==="edit") document.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
            else opener.current?.focus();
          }
          e.currentTarget.returnValue="";
        }}>
        <div className={styles.row}><h2 id="contact-title" tabIndex={-1}>예약자 정보가 맞나요?</h2>
          <button type="button" aria-label="닫기" onClick={()=>dialog.current?.close()}>×</button></div>
        <dl className={styles.details}>
          <div><dt>이름</dt><dd>{customerName.trim()}</dd></div>
          <div><dt>휴대전화 번호</dt><dd>{customerPhone.replace(/[ -]/g,"").replace(/^(\d{3})(\d{3,4})(\d{4})$/,"$1-$2-$3")}</dd></div>
        </dl>
        <p id="contact-hint">{lookup?"예약할 때 입력한 이름과 휴대전화 번호로 나중에 예약을 찾을 수 있어요. 입력한 정보가 정확한지 확인해 주세요.":"예약 안내를 위해 이름과 휴대전화 번호가 정확한지 확인해 주세요."}</p>
        <div className={styles.contactButtons}>
          <button type="button" className="status-link" onClick={()=>dialog.current?.close("edit")}>수정하기</button>
          <button type="button" className="auth-button" onClick={confirmContact}>{service?.deposit?"예약 신청하기":"예약하기"}</button>
        </div>
      </dialog>
    </main>
  );
}
