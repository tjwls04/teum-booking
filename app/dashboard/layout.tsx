import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { dashboardContext } from "../../lib/dashboard/server";
import { logOut } from "../auth/actions";
import { AuthForm } from "../auth/auth-form";
import { DashboardNav } from "./dashboard-nav";
import styles from "./dashboard.module.css";
import { SessionHistory } from "./session-history";

export const metadata: Metadata = {
  title: "샵 관리",
  robots: { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  icons: { apple: "/app-icon-180.png" },
};

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { supabase, user, shop, error } = await dashboardContext();
  const count = shop ? await supabase.rpc("r8_unread", { p_shop: shop.id }) : null;
  const unread = typeof count?.data === "number" ? count.data : 0;

  return (
    <div className={styles.workspace}>
      <SessionHistory />
      <a className={styles.skip} href="#dashboard-main">본문으로 건너뛰기</a>
      <DashboardNav hasShop={Boolean(shop)} unread={unread}
        logout={<AuthForm action={logOut} mode="logout" submitLabel="로그아웃" />} />
      <main className={styles.main} id="dashboard-main" tabIndex={-1}>
        <header className={styles.account}>
          <div>
            <span className="wordmark-symbol" aria-hidden="true" />
            <div className={styles.identity}>
              <strong>{shop?.name ?? "샵 관리"}</strong>
              {!shop && <small>{user.email}</small>}
            </div>
          </div>
          {shop && (
            <Link href={`/book/${shop.slug}`} className="text-link">
              예약 링크 열기 <span aria-hidden="true">↗</span>
            </Link>
          )}
        </header>
        <div className={styles.content}>
          {error ? <p className="auth-error" role="alert">샵 정보를 불러오지 못했어요. 새로고침해 주세요.</p> : children}
        </div>
      </main>
    </div>
  );
}
