import Link from "next/link";
import type { SetupProgress, SetupState, SetupStep } from "../../lib/dashboard/setup";
import { BookingLink } from "./booking-link";
import styles from "./dashboard.module.css";
import { Check } from "./icons";

type StepView = { key: SetupStep; title: string; text: string; action?: { href: string; label: string } };

function stepViews(progress: SetupProgress, state: SetupState, slug: string): StepView[] {
  const { done, ready } = progress;
  const privateOnly = state.services > 0 && state.publicServices === 0;
  return [
    {
      key: "shop",
      title: "샵 등록",
      text: "샵 이름과 공개 주소를 등록했어요.",
    },
    {
      key: "hours",
      title: "영업시간 설정",
      text: done.hours ? "영업시간을 설정했어요." : "예약을 받을 요일과 시간을 15분 단위로 설정해 주세요.",
      action: { href: "/dashboard/hours", label: "영업시간 설정하기" },
    },
    {
      key: "services",
      title: "시술 등록·공개",
      text: done.services ? `고객이 선택할 수 있는 시술이 ${state.publicServices}개 있어요.`
        : privateOnly ? "등록한 시술이 모두 비공개예요. 공개로 바꾸면 고객 예약 화면에 보여요."
          : "시술의 시간과 가격을 등록하고 공개로 설정해야 고객이 선택할 수 있어요.",
      action: privateOnly ? { href: "/dashboard/services", label: "시술 공개하기" }
        : { href: "/dashboard/services/new", label: "시술 등록하기" },
    },
    {
      key: "link",
      title: "예약 링크 확인",
      text: ready ? "고객에게 보낼 링크예요. 직접 열어 시술과 시간이 보이는지 확인해 주세요."
        : "영업시간과 공개 시술을 설정하면 고객에게 보낼 링크를 확인할 수 있어요.",
      action: ready ? { href: `/book/${slug}`, label: "고객 예약 화면 열기" } : undefined,
    },
  ];
}

/** 샵 등록 직후 홈에 보이는 준비 안내. 실제 설정 상태(영업시간·공개 시술·예약 수)로만 단계를 표시한다. */
export function SetupGuide({ progress, state, slug }: { progress: SetupProgress; state: SetupState; slug: string }) {
  const steps = stepViews(progress, state, slug);
  return (
    <section className={styles.guide} aria-labelledby="setup-title">
      <div className={styles.bar}>
        <h2 id="setup-title">예약 받을 준비</h2>
        <p className={styles.barNote}>설정 {progress.completed}/3단계 완료</p>
      </div>
      <ol className={styles.steps}>
        {steps.map((step, index) => {
          const complete = step.key !== "link" && progress.done[step.key];
          const current = step.key === progress.next;
          return (
            <li key={step.key} data-step={complete ? "done" : current ? "current" : "todo"}
              aria-current={current ? "step" : undefined}>
              <span className={styles.marker} aria-hidden="true">{complete ? <Check /> : step.key === "link" ? "→" : index + 1}</span>
              <div>
                <h3>{step.title}{complete && <span className="sr-only"> (완료)</span>}</h3>
                <p className={styles.stepText}>{step.text}</p>
                {step.key === "link" && progress.ready && <BookingLink key={slug} path={`/book/${slug}`} />}
              </div>
              {step.action && (current || (step.key === "link" && progress.ready)) && (
                <Link prefetch={false} href={step.action.href}
                  className={current ? `auth-button ${styles.stepAction}` : `text-link ${styles.stepAction}`}>{step.action.label}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** 영업시간·시술 화면 위에서 남은 단계를 한 줄로 알려 준다. */
export function SetupHint({ progress, state, page }: { progress: SetupProgress; state: SetupState; page: "hours" | "services" }) {
  if (progress.ready) return null;
  const here = progress.next === page;
  const next = progress.next === "hours"
    ? { href: "/dashboard/hours", label: "영업시간 설정" } : { href: "/dashboard/services", label: "시술 등록·공개" };
  return (
    <p className={styles.hint}>
      예약 받을 준비 {progress.completed}/3단계 ·{" "}
      {here
        ? page === "hours" ? "영업시간을 하나 이상 추가하고 저장해 주세요."
          : state.services > 0 ? "등록한 시술을 공개로 바꾸면 고객이 예약할 수 있어요." : "공개 시술을 하나 이상 등록하면 고객이 예약할 수 있어요."
        : <>다음은 <Link prefetch={false} href={next.href} className="text-link">{next.label}</Link></>}
    </p>
  );
}

/** 샵 등록 화면에서 앞으로의 순서를 미리 보여 준다. */
export function SetupPreview() {
  return (
    <ol className={styles.preview} aria-label="샵 등록 이후 순서">
      {["샵 등록", "영업시간 설정", "시술 등록·공개", "예약 링크 확인"].map((label, index) => (
        <li key={label} data-current={index === 0 || undefined}>
          <span className={styles.marker} aria-hidden="true">{index + 1}</span>{label}
        </li>
      ))}
    </ol>
  );
}
