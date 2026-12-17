import Link from "next/link";

export function Wordmark() {
  return (
    <Link href="/" className="wordmark">
      <span className="wordmark-symbol" aria-hidden="true" />
      틈예약
    </Link>
  );
}

export function PublicPage({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <>
      <header className="site-header">
        <div className="shell">
          <Wordmark />
          <nav aria-label="주 메뉴" className="site-nav">
            <Link href="/#about">서비스 소개</Link>
            <Link href="/setup">개발 상태</Link>
          </nav>
          <nav aria-label="사업자 계정" className="site-account">
            <Link href="/auth/login">로그인</Link>
            <Link href="/auth/signup" className="status-link">회원가입 <span aria-hidden="true">↗</span></Link>
          </nav>
        </div>
      </header>
      <main className={className}>{children}</main>
      <footer className="border-t border-rule">
        <div className="shell flex min-h-20 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
          <Wordmark />
          <Link href="/setup" className="text-link">개발 상태</Link>
          <p className="text-sm text-muted">샵인샵·1인 프리랜서를 위한 예약 관리</p>
        </div>
      </footer>
    </>
  );
}

export function CustomerHeader({ title }: { title: string }) {
  return (
    <header className="customer-header">
      <div className="booking-shell">
        <Wordmark />
        <span>{title}</span>
      </div>
    </header>
  );
}
