import { randomUUID } from "node:crypto";
import Link from "next/link";
import { seoulDay, validDay } from "../../../../lib/dashboard/schedule";
import { requireShop } from "../../../../lib/dashboard/server";
import styles from "../../dashboard.module.css";
import { BackLink } from "../../icons";
import { Heading, ReadError } from "../../section";
import { Field, SelectField, ServiceRequestId, SettingsForm } from "../../settings-form";
import { manualBooking } from "../actions";
import { type ManualService, ManualServiceField } from "./service-field";

export default async function ManualPage({ searchParams }: PageProps<"/dashboard/schedule/new">) {
  const { supabase, shop } = await requireShop();
  const params = await searchParams;
  const day = validDay(params.date) ? params.date : seoulDay();
  const { data, error } = await supabase.from("services").select("id,name,revision,price_krw,deposit_krw")
    .eq("shop_id", shop.id).eq("is_active", true).order("created_at").returns<ManualService[]>();
  const services = data ?? [];
  return (
    <>
      <BackLink href={`/dashboard/schedule?date=${day}`}>일정으로 돌아가기</BackLink>
      <Heading title="수동 예약 등록" description="카카오톡이나 전화로 받은 예약을 등록하세요. 예약금이 있는 시술은 입금 대기로 저장돼요." />
      {error ? <ReadError /> : services.length === 0 ? (
        <div className={styles.emptyPanel}>
          <p>등록 가능한 시술이 없어요. 시술을 먼저 등록해 주세요.</p>
          <Link href="/dashboard/services" className="status-link">시술 관리</Link>
        </div>
      ) : (
        <SettingsForm action={manualBooking} submitLabel="예약 등록">
          <input type="hidden" name="shop" value={shop.id} />
          <input type="hidden" name="policy" value={shop.policy_revision} />
          <ServiceRequestId initial={randomUUID()} />
          <fieldset className={styles.group}>
            <legend>시술과 일시</legend>
            <ManualServiceField services={services} />
            <Field label="예약 시작 (서울 시간)" name="start" type="datetime-local" step={900} initial={`${day}T09:00`} required
              hint="15분 단위로 입력해 주세요. 영업시간·휴식 밖이거나 이미 점유된 시간이면 등록되지 않아요." />
          </fieldset>
          <fieldset className={styles.group}>
            <legend>고객과 접수 경로</legend>
            <div className={styles.fields}>
              <Field label="고객 이름" name="name" maxLength={60} required />
              <Field label="휴대전화 번호" name="phone" type="tel" maxLength={20} autoComplete="off" required />
            </div>
            <SelectField name="channel" label="예약 접수 경로" initial="kakao" options={[["kakao", "카카오톡"], ["phone", "전화"]]} />
          </fieldset>
        </SettingsForm>
      )}
    </>
  );
}
