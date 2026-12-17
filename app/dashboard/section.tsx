import type { ReactNode } from "react";
import styles from "./dashboard.module.css";

export type SavedSearch = { saved?: string | string[] };

export function Heading({ title, description, saved, actions, as: Title = "h1", compact }: {
  title: ReactNode;
  description?: string;
  saved?: boolean;
  /** 제목 오른쪽(좁은 화면에서는 아래)에 두는 주요 동작 */
  actions?: ReactNode;
  as?: "h1" | "h2";
  /** 한 화면 안의 두 번째 구역 제목 */
  compact?: boolean;
}) {
  return (
    <header className={compact ? `${styles.heading} ${styles.headingSection}` : styles.heading}>
      <div className={styles.titleRow}>
        <Title className="section-title">{title}</Title>
        {actions && <div className={styles.titleActions}>{actions}</div>}
      </div>
      {description && <p className="auth-description">{description}</p>}
      {saved && <p className="auth-notice mt-4" role="status">저장했어요.</p>}
    </header>
  );
}

export function ReadError() {
  return <p className="auth-error" role="alert">설정을 불러오지 못했어요. 새로고침해 주세요.</p>;
}
