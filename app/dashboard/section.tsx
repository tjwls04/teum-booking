import type { ReactNode } from "react";
import styles from "./dashboard.module.css";

export type SavedSearch = { saved?: string | string[] };

export function Heading({ title, description, saved, actions }: {
  title: ReactNode;
  description?: string;
  saved?: boolean;
  /** 제목 오른쪽(좁은 화면에서는 아래)에 두는 주요 동작 */
  actions?: ReactNode;
}) {
  return (
    <header className={styles.heading}>
      <div className={styles.titleRow}>
        <h1 className="section-title">{title}</h1>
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
