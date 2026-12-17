"use client";

import { useId, useState } from "react";
import { won } from "../../../../lib/booking/types";
import { depositLabels } from "../../../../lib/dashboard/deposits";
import { statusLabels } from "../../../../lib/dashboard/schedule";
import styles from "../../dashboard.module.css";

export type ManualService = { id: string; name: string; revision: number; price_krw: number; deposit_krw: number };

export function ManualServiceField({ services }: { services: ManualService[] }) {
  const id = useId();
  const [value, setValue] = useState(`${services[0].id}:${services[0].revision}`);
  const selected = services.find((service) => `${service.id}:${service.revision}` === value) ?? services[0];

  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={id} className="font-semibold">시술</label>
      <select id={id} name="service" className="auth-input min-w-0" value={`${selected.id}:${selected.revision}`}
        onChange={(event) => setValue(event.currentTarget.value)}>
        {services.map((service) => (
          <option key={service.id} value={`${service.id}:${service.revision}`}>{service.name}</option>
        ))}
      </select>
      <div role="status" className={styles.serviceSummary}>
        <dl>
          <div><dt>총액</dt><dd>{won(selected.price_krw)}</dd></div>
          <div><dt>예약금</dt><dd>{won(selected.deposit_krw)}</dd></div>
          <div><dt>등록 예정 상태</dt>
          <dd className="state" data-state={selected.deposit_krw > 0 ? "awaiting_transfer" : "confirmed"}>
            {selected.deposit_krw > 0 ? depositLabels.awaiting_transfer : statusLabels.confirmed}
          </dd></div>
        </dl>
      </div>
    </div>
  );
}
