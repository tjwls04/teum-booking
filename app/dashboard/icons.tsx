import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./dashboard.module.css";

function Icon({ path }: { path: string }) {
  return <svg className={styles.icon} aria-hidden="true" viewBox="0 0 24 24"><path d={path} /></svg>;
}

export function Chevron() {
  return <Icon path="m9 6 6 6-6 6" />;
}

export function Check() {
  return <Icon path="m5 12.5 4.5 4.5L19 7.5" />;
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link prefetch={false} href={href} className={styles.back}>
      <Icon path="m15 6-6 6 6 6" />{children}
    </Link>
  );
}
