"use client";

import { useState } from "react";
import styles from "./landing.module.css";

const features = [
  ["오늘 일정", "링크로 받은 예약과 직접 추가한 예약을 시간순으로 확인하세요. 점심시간이나 개인 일정은 미리 막아 둘 수 있어요."],
  ["고객 예약 링크", "샵의 예약 링크를 공유하세요. 고객은 회원가입 없이 시술과 날짜를 고르고 예약 가능한 시간만 확인할 수 있어요."],
  ["예약금 확인", "시술별로 예약금을 정하고 고객 입금 알림을 한곳에서 확인하세요. 은행에서 입금액을 확인한 뒤 예약금과 일치하면 예약을 확정하세요."],
];

// 실데이터나 시안 속 예약을 노출하지 않고 제품의 화면 구성만 보여 준다.
function Week() {
  return <div className={styles.week}>{Array.from("월화수목금토일", (day) => <span key={day}>{day}</span>)}</div>;
}

function Schedule() {
  return (
    <div className={styles.schedule}>
      <strong>오늘 일정 <small>전체 일정 〉</small></strong>
      <Week />
      {["완료", "확정", "시간 차단", "확정 대기"].map((state) => (
        <div className={styles.entry} key={state}><i /><i /><span>{state}</span></div>
      ))}
    </div>
  );
}

function Deposits() {
  return (
    <div className={styles.deposits}>
      <strong>확인할 입금 <small>전체 보기 〉</small></strong>
      <div className={styles.highlight}>고객 입금 알림 <i /><i /></div>
      <p>은행에서 입금 내역을 확인해 주세요.</p>
      <div className={styles.entry}>입금 알림 대기 <i /></div>
      <div className={styles.entry}>입금 확인 완료 <i /></div>
      <div className={styles.entry}>추가 확인 <i /></div>
    </div>
  );
}

function Customer() {
  return (
    <div className={styles.customer}>
      <strong>틈예약 <small>고객 예약</small></strong>
      <b>시술 선택</b>
      {["시술 시간", "준비 시간"].map((text) => <div key={text} className={styles.entry}>◉ <i />{text}</div>)}
      <b>방문 날짜</b>
      <Week />
      <b>방문 시간</b>
      {["오전", "오후"].map((text) => <div key={text} className={styles.entry}>{text}<i /><i /><i /></div>)}
      <span>예약자 정보 입력　→</span>
    </div>
  );
}

export function ProductPreview() {
  const [customer, setCustomer] = useState(false);
  return (
    <div className={styles.demo} id="preview">
      <fieldset className={styles.switcher} aria-label="미리보기 선택">
        <button type="button" aria-pressed={!customer} onClick={() => setCustomer(false)}>사업자 대시보드</button>
        <button type="button" aria-pressed={customer} onClick={() => setCustomer(true)}>고객 예약</button>
      </fieldset>
      <div className={styles.products} data-customer={customer} aria-hidden="true">
        <div className={styles.owner}>
          <div className={styles.menu}>
            <b>틈예약</b>
            <span>홈</span><span>예약 관리</span><span>예약금</span><span>알림</span>
            <hr />
            <span>샵 정보</span><span>시술</span><span>영업시간</span><span>예약 정책</span>
          </div>
          <div className={styles.board}>
            <strong>사업자 홈 <small>예약 링크 열기 ↗</small></strong>
            <div className={styles.tools}>오늘 일정 <span>시간 차단</span><span>＋ 예약 추가</span></div>
            <Schedule />
            <Deposits />
          </div>
        </div>
        <Customer />
      </div>
      <div className={styles.caption}><small>제품 화면 미리보기</small><a className="text-link" href="#about">주요 기능 보기 ↓</a></div>
    </div>
  );
}

export function Features() {
  const [active, setActive] = useState<number | null>(0);
  return (
    <section className={`shell ${styles.features}`} id="about" aria-label="주요 기능">
      <h2>하루의 예약을 한눈에</h2>
      <div className={styles.grid}>
        <div>
          {features.map(([name, text], index) => (
            <article key={name}>
              <button type="button" aria-expanded={active === index} aria-controls={`feature-${index}`}
                onClick={() => setActive(active === index ? null : index)}>
                <span>0{index + 1}</span>{name}
              </button>
              <p id={`feature-${index}`} hidden={active !== index}>{text}</p>
            </article>
          ))}
        </div>
        <figure aria-hidden="true">
          {active === 1 ? <Customer /> : active === 2 ? <Deposits /> : <Schedule />}
        </figure>
      </div>
    </section>
  );
}
