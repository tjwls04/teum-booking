"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { measureBottomBar } from "../bottom-bar";
import { Wordmark } from "../site-header";
import styles from "./dashboard.module.css";

const primary = [
  ["/dashboard", "홈", "M3 10 12 3l9 7v10H3zM9 20v-7h6v7"],
  ["/dashboard/schedule", "예약 관리", "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18m-14 4h2m3 0h2m-7 3h2"],
  ["/dashboard/deposits", "예약금", "M2 5h20v14H2zM2 9h20M6 15h4"],
  ["/dashboard/notifications", "알림", "M3 17h18l-2-3v-4a7 7 0 0 0-14 0v4zM10 20q2 3 4 0"],
] as const;

const settings = [
  ["/dashboard#shop-info", "샵 정보", "M4 11v10h16V11M2 9l2-6h16l2 6q-2.5 5-5 0-2.5 5-5 0-2.5 5-5 0-2.5 5-5 0zM9 21v-6h6v6"],
  ["/dashboard/services", "시술", "M8 5h13M8 12h13M8 19h13M3 5h1m-1 7h1m-1 7h1"],
  ["/dashboard/hours", "영업시간", "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2"],
  ["/dashboard/policy", "예약 정책", "M5 2h10l4 4v16H5zM9 10h6m-6 4h6m-6 4h4"],
] as const;

function Icon({ path }: { path: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24"><path d={path} /></svg>;
}

export function DashboardNav({ hasShop, unread, logout }: {
  hasShop: boolean; unread: number; logout: ReactNode;
}) {
  const path = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [shopInfo, setShopInfo] = useState(false);

  useEffect(() => {
    function updateAnchor() {
      setShopInfo(path === "/dashboard" && window.location.hash === "#shop-info");
    }
    updateAnchor();
    window.addEventListener("hashchange", updateAnchor);
    return () => window.removeEventListener("hashchange", updateAnchor);
  }, [path]);

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 990px)");
    function closeOnDesktop() {
      if (!mobile.matches) dialog.current?.close();
    }
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, []);

  const current = hasShop && path === "/dashboard" && shopInfo ? "/dashboard#shop-info" : path;
  const inSettings = settings.some(([href]) => current === href || current.startsWith(`${href}/`));
  const settingsLinks = hasShop && settings.map(([href, label, icon]) => (
    <Link key={href} href={href} prefetch={false} className={styles.item}
      aria-current={current === href || current.startsWith(`${href}/`) ? "page" : undefined}
      onNavigate={() => {
        dialog.current?.close();
        setShopInfo(href === "/dashboard#shop-info");
      }}>
      <Icon path={icon} />{label}
    </Link>
  ));
  const signOut = (
    <div className={styles.logout}>
      <Icon path="M11 3H4v18h7m-1-9h11m-5-5 5 5-5 5" />
      {logout}
    </div>
  );

  return (
    <>
      <aside className={styles.sidebar} ref={measureBottomBar}>
        <Wordmark />
        <nav aria-label="사업자 메뉴" className={styles.navigation}>
          {primary.slice(0, hasShop ? undefined : 1).map(([href, label, icon]) => (
            <Link prefetch={false} key={href} href={href} className={styles.item}
              aria-label={href === "/dashboard/notifications" && unread > 0 ? `알림 ${unread}건` : undefined}
              onNavigate={() => setShopInfo(false)}
              aria-current={current === href || (href !== "/dashboard" && current.startsWith(`${href}/`)) ? "page" : undefined}>
              <Icon path={icon} />
              {hasShop ? label : "샵 등록"}
              {href === "/dashboard/notifications" && unread > 0 && (
                <span className={styles.count} aria-hidden="true">{unread > 99 ? "99+" : unread}</span>
              )}
            </Link>
          ))}
          <button className={`${styles.item} ${styles.more}`} type="button" aria-haspopup="dialog"
            data-active={inSettings} onClick={() => dialog.current?.showModal()}>
            <Icon path="M4 12h1m6.5 0h1m6.5 0h1" />더보기
          </button>
          {hasShop && (
            <div className={styles.settings}>
              <p>샵 설정</p>
              {settingsLinks}
            </div>
          )}
        </nav>
        {signOut}
      </aside>
      <dialog ref={dialog} aria-labelledby="more-title" className={styles.dialog}>
        <div className="flex items-center justify-between">
          <h2 id="more-title">더보기</h2>
          <button type="button" aria-label="닫기" onClick={() => dialog.current?.close()}>
            <Icon path="M5 5l14 14M19 5 5 19" />
          </button>
        </div>
        <nav aria-label="샵 설정">
          {settingsLinks}
          <Link className={styles.item} href="/" onNavigate={() => dialog.current?.close()}>
            <Icon path="M5 19 19 5M6 5h13v13" />틈예약 홈페이지
          </Link>
        </nav>
        {signOut}
      </dialog>
    </>
  );
}
