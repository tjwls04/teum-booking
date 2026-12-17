import Link from "next/link";
import { PublicPage } from "./site-header";

export default function NotFound() {
  return (
    <PublicPage className="shell grid min-h-[65svh] content-center justify-items-start gap-6 py-16">
      <p className="text-xl font-medium text-accent">404</p>
      <h1 className="section-title">페이지를 찾을 수 없어요</h1>
      <p className="text-muted">주소를 확인해 주세요. 예약하러 오셨다면 샵에서 받은 링크를 다시 열어 주세요.</p>
      <Link href="/" className="primary-link">틈예약 홈으로 <span aria-hidden="true">→</span></Link>
    </PublicPage>
  );
}
