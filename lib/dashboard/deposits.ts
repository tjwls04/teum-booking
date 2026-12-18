import type { BookingStatus } from "./schedule";

export const depositLabels = {
  not_required: "없음",
  awaiting_transfer: "입금 알림 대기",
  reported: "고객 입금 알림",
  verified: "입금 확인 완료",
} as const;

export function depositDeadlineLabel(booking: { status: BookingStatus; deposit_status: keyof typeof depositLabels }) {
  return booking.status === "pending_deposit" && booking.deposit_status === "awaiting_transfer"
    ? "예약금 입금 및 알림 기한" : "예약금 입금 및 알림 기한 (기록)";
}

export function depositStatusLabel(booking: { status: BookingStatus; deposit_status: keyof typeof depositLabels; events?: { type: string }[] }) {
  if (booking.deposit_status === "awaiting_transfer" && (booking.status === "cancelled" || booking.status === "expired")) {
    // 종료 후 알림은 입금 상태를 바꾸지 않고 이벤트에만 남는다. 목록에는 이벤트가 없다.
    return booking.events?.some((event) => event.type === "deposit_reported_late")
      ? moneyEventLabels.deposit_reported_late : "입금 미확인";
  }
  return depositLabels[booking.deposit_status];
}

export const depositTabs = {
  waiting: "입금 알림 대기",
  reported: "확인할 입금",
  verified: "입금 확인 완료",
  review: "추가 확인",
  resolved: "추가 확인 완료",
} as const;

export const moneyEventLabels: Record<string, string> = {
  deposit_verified: "입금 확인 · 예약 확정",
  deposit_verified_after_close: "종료된 예약의 입금 확인",
  deposit_discrepancy: "입금액 차이 기록",
  manual_refund_recorded: "기록된 환불액",
  no_refund_recorded: "환불 없이 처리한 기록",
  deposit_reported: "고객 입금 알림",
  deposit_reported_late: "예약 종료 후 고객 입금 알림",
  expired: "예약 만료",
  cancelled: "예약 취소",
};

export type DepositTab = keyof typeof depositTabs;

export type DepositItem = {
  id: string;
  customer_name: string;
  service_name: string;
  starts_at: string;
  deposit_due_at: string | null;
  deposit_krw: number;
  status: BookingStatus;
  deposit_status: keyof typeof depositLabels;
};

export type DepositList = {
  counts: Partial<Record<DepositTab, number>>;
  items: DepositItem[];
};

export type DepositDetail = DepositItem & {
  revision: number;
  money_followup_status: "none" | "review_needed" | "resolved_recorded";
  refundable_krw: number;
  events: { id: string; type: string; at: string; amount_krw: number | null; reason: string | null }[];
};
