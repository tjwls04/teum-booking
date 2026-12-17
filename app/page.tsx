import Image from "next/image";
import Link from "next/link";
import { Features, ProductPreview } from "./landing-preview";
import styles from "./landing.module.css";
import { Wordmark } from "./site-header";

const guide = [
  ["샵 이름과 예약 주소를 정하세요.", "사업자로 가입한 뒤 고객에게 보여 줄 이름과 링크를 만드세요."],
  ["시술과 영업시간을 등록하세요.", "가격과 소요 시간, 준비 시간, 예약금과 취소 조건을 정하세요."],
  ["고객에게 링크를 보내세요.", "카카오톡이나 프로필에 링크를 공유하고 들어온 예약을 확인하세요."],
];

const faq = [
  ["고객도 회원가입을 해야 하나요?", "가입 없이 예약할 수 있어요. 시술과 방문 시간을 선택한 뒤 이름과 휴대전화 번호를 입력하고 예약 조건과 개인정보 수집·이용에 동의하면 돼요."],
  ["예약금을 받지 않아도 되나요?", "네. 시술별로 예약금 없이 운영할 수 있어요. 이때는 예약 신청이 정상적으로 처리되면 바로 확정돼요."],
  ["전화로 받은 예약은 어떻게 관리하나요?", "사업자 화면에서 예약을 직접 추가하세요. 예약된 시간은 고객이 보는 예약 가능 시간에서 빠져요."],
];

export default function HomePage() {
  return (
    <>
      <header className="site-header">
        <div className="shell">
          <Wordmark />
          <nav className="site-nav" aria-label="서비스 소개">
            <a href="#about">주요 기능</a>
            <a href="#how">이용 방법</a>
            <a href="#faq">자주 묻는 질문</a>
          </nav>
          <nav className="site-account" aria-label="사업자 계정">
            <Link href="/auth/login">로그인</Link>
            <Link href="/auth/signup" className="status-link">회원가입 <span aria-hidden="true">↗</span></Link>
          </nav>
        </div>
      </header>
      <main className={styles.home}>
        <section className={styles.intro} aria-labelledby="home-title">
          <div className={styles.copy}>
            <h1 id="home-title">1인 샵의 예약 관리,<br />입금 확인까지 한곳에서</h1>
            <p>고객은 링크에서 빈 시간을 고르고,<br /> 사장님은 오늘 일정과 예약금을 함께 확인하세요.</p>
            <Link href="/auth/signup" className="status-link">사업자로 가입하기 <span aria-hidden="true">→</span></Link>
          </div>
          <ProductPreview />
        </section>
        <Features />
        <section id="how" className={styles.guide} aria-label="이용 방법">
          <div className={`shell ${styles.split}`}>
            <div>
              <h2>처음 시작할 때</h2>
              <div className={styles.photo}>
                <Image src="/images/salon-chair.jpg" alt="거울 앞에 놓인 갈색 시술 의자" fill sizes="(max-width: 800px) 92vw, 30vw" />
              </div>
            </div>
            <ol>
              {guide.map(([title, text], i) => (
                <li key={title}><span aria-hidden="true">0{i + 1}</span><div><h3>{title}</h3><p>{text}</p></div></li>
              ))}
            </ol>
          </div>
        </section>
        <section className={`shell ${styles.split}`} id="faq">
          <h2>자주 묻는 질문</h2>
          <div>
            {faq.map(([question, answer]) => (
              <details key={question}><summary>{question}</summary><p>{answer}</p></details>
            ))}
          </div>
        </section>
      </main>
      <footer className="border-t border-rule">
        <div className="shell flex min-h-24 flex-wrap items-center justify-between gap-3 py-4">
          <Wordmark />
          <Link href="/setup" className="text-link">개발 상태</Link>
          <Link href="/auth/signup" className="text-link">사업자로 가입하기 <span aria-hidden="true">↗</span></Link>
        </div>
      </footer>
    </>
  );
}
