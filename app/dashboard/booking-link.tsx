"use client";

import { useEffect, useState } from "react";
import styles from "./dashboard.module.css";

/** 고객에게 보낼 전체 예약 주소를 보여 주고 복사한다. 주소는 이 브라우저가 연 주소를 따른다. */
export function BookingLink({ path }: { path: string }) {
  const [origin, setOrigin] = useState("");
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = `${origin}${path}`;

  return (
    <div className={styles.linkBox}>
      <code>{url}</code>
      <button type="button" disabled={!origin} className="status-link" onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setState("copied");
        } catch {
          setState("failed");
        }
      }}>예약 링크 복사</button>
      <span role="status" className={state === "idle" ? "sr-only" : state === "failed" ? "auth-error" : styles.copied}>
        {state === "copied" ? "복사했어요." : state === "failed" ? "복사하지 못했어요. 주소를 직접 선택해 복사해 주세요." : ""}
      </span>
    </div>
  );
}
