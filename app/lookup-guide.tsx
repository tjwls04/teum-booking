"use client";
import { useState } from "react";
export function LookupGuide({ shop, slug, origin }: { shop: string; slug: string; origin: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const value = `[${shop} 예약 확인 안내]

아래 주소를 열고 예약할 때 남긴 이름과 휴대전화 번호를 입력해 주세요.
문자로 받은 인증번호를 확인하면 예약을 다시 볼 수 있어요.

${origin}/book/${slug}/find`;
  return (
    <div className="grid gap-2 min-w-0">
      <button
        type="button"
        className="status-link"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setState("copied");
          } catch {
            setState("manual");
          }
        }}
      >
        예약 확인 안내 복사
      </button>
      <span role="status">
        {state === "copied"
          ? "예약 확인 안내를 복사했어요"
          : state === "manual"
            ? "아래 안내를 전체 선택해 직접 복사해 주세요."
            : ""}
      </span>
      {state === "manual" && (
        <textarea
          className="auth-input"
          rows={7}
          aria-label="예약 확인 안내 전문"
          value={value}
          readOnly
          ref={(el) => {
            if (el) {
              el.focus();
              el.select();
            }
          }}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </div>
  );
}
