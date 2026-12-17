import { type BookingStatus, type Schedule, statusLabels } from "../../../lib/dashboard/schedule";
import styles from "./schedule.module.css";

export function Counts({ summary }: { summary: Schedule["summary"] }) {
  return (
    <dl className={styles.counts}>
      {(Object.entries(statusLabels) as [BookingStatus, string][]).map(([status, text]) => (
        <div key={status} className="state" data-state={status}><dt>{text}</dt><dd className="font-semibold">{summary[status] ?? 0}</dd></div>
      ))}
    </dl>
  );
}
