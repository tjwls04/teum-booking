import { randomBytes, randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// 모든 값은 npm run test:e2e가 주입한 전용 로컬 Supabase 설정이다. 운영 주소·비밀값을 읽지 않는다.
function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name}이 없습니다. npm run test:e2e로 실행하세요.`);
  return value;
}

export const apiUrl = required("E2E_API_URL");
export const mailUrl = required("E2E_MAIL_URL");
export const baseUrl = required("E2E_BASE_URL");
const publishableKey = required("E2E_PUBLISHABLE_KEY");
const secretKey = required("E2E_SECRET_KEY");
export const runId = required("E2E_RUN_ID");
const emailDomain = required("E2E_EMAIL_DOMAIN");

const authOptions = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } as const;

/** 로그인하지 않은 방문자의 권한(anon)으로 공개 키만 쓰는 클라이언트 */
export const anon = createClient(apiUrl, publishableKey, { auth: authOptions });

/** 서버 역할 클라이언트. 이 테스트가 만든 데이터를 읽고 검증하는 데만 쓴다. */
export const admin = createClient(apiUrl, secretKey, { auth: authOptions });

export type Cookie = {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Lax";
};

export type Service = { id: string; name: string; price: number; deposit: number };

export type Tenant = {
  label: string;
  email: string;
  password: string;
  userId: string;
  shopId: string;
  slug: string;
  shopName: string;
  /** 사업자 본인 권한(RLS 적용)의 클라이언트 */
  client: SupabaseClient;
  cookies: Cookie[];
  /** 예약금 없음 30분+준비 15분 · 30,000원 */
  free: Service;
  /** 예약금 5,000원 30분+준비 15분 · 30,000원 */
  paid: Service;
  /** 비공개 시술 */
  hidden: Service;
  /** 이 샵에서 아직 쓰지 않은 서울 날짜. 테스트마다 다른 날을 써서 서로의 시간을 건드리지 않는다. */
  claimDay: () => string;
};

export function seoulDay(offsetDays: number) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

/** 서울 시각 문자열("2026-12-20", "10:00")을 오프셋 포함 ISO로 바꾼다. */
export function seoulStart(day: string, time: string) {
  return `${day}T${time}:00+09:00`;
}

function ok(result: { error: { message: string } | null }, what: string) {
  if (result.error) throw new Error(`${what} 실패: ${result.error.message}`);
}

function must<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  ok(result, what);
  if (result.data === null) throw new Error(`${what} 실패: 결과 없음`);
  return result.data;
}

async function signIn(email: string, password: string) {
  const jar = new Map<string, { value: string; maxAge?: number }>();
  const client = createServerClient(apiUrl, publishableKey, {
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: true },
    cookies: {
      getAll: () => [...jar].map(([name, { value }]) => ({ name, value })),
      setAll(list) {
        for (const { name, value, options } of list) {
          if (value) jar.set(name, { value, maxAge: options?.maxAge });
          else jar.delete(name);
        }
      },
    },
    auth: { autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`로컬 로그인 실패(${error.code ?? error.status}). 5분당 로그인 한도에 걸렸다면 잠시 뒤 다시 실행하세요.`);
  const now = Math.floor(Date.now() / 1000);
  const cookies: Cookie[] = [...jar].map(([name, { value, maxAge }]) => ({
    name,
    value,
    domain: new URL(baseUrl).hostname,
    path: "/",
    expires: now + (maxAge ?? 3600),
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
  }));
  if (!cookies.length) throw new Error("로그인 쿠키가 만들어지지 않았습니다.");
  return { client: client as unknown as SupabaseClient, cookies };
}

async function revision(client: SupabaseClient, shopId: string) {
  const row = must<{ policy_revision: number }>(await client.from("shops").select("policy_revision").eq("id", shopId).single(), "샵 버전 조회");
  return row.policy_revision as number;
}

const defaultCancellationPolicy = (cancellationMinutes: number) =>
  cancellationMinutes ? "샵 문의" : "E2E 취소 안내: 예약 시작 전까지 취소할 수 있어요.";

async function policyArgs(client: SupabaseClient, shopId: string, cancellationMinutes: number, cancellationPolicy: string) {
  return {
    p_shop_id: shopId,
    p_revision: await revision(client, shopId),
    p_notice: 120,
    p_window: 60,
    p_cancellation_notice: cancellationMinutes,
    p_report: 60,
    p_cancellation_policy: cancellationPolicy,
    p_deposit_policy: "E2E 예약금 안내: 이체 후 이체 사실을 알려 주세요.",
    p_bank: "E2E은행",
    p_account_number: "000-000-000000",
    p_account_holder: "E2E 예금주",
  };
}

/** 고객이 동의한 조건(취소 안내)을 바꾼다. 같은 워커의 다른 테스트를 위해 text를 undefined로 두면 원래 문구로 되돌린다. */
export async function setCancellationPolicy(tenant: Tenant, text?: string) {
  ok(await tenant.client.rpc("r4_save_policy", await policyArgs(tenant.client, tenant.shopId, 0, text ?? defaultCancellationPolicy(0))), "취소 안내 변경");
}

const weekdays = [1, 2, 3, 4, 5, 6, 7];
// 매일 09–18시 영업, 12–13시 휴식. 분 단위.
const periods = weekdays.flatMap((iso_weekday) => [
  { iso_weekday, period_kind: "opening", start_minute: 540, end_minute: 1080 },
  { iso_weekday, period_kind: "break", start_minute: 720, end_minute: 780 },
]);

/** 새 사업자 계정·샵·시술을 만든다. 모든 이름은 실행 접두사를 가져 정리 대상이 한정된다. */
export async function createTenant(label: string, cancellationMinutes = 0): Promise<Tenant> {
  const id = `e2e-${runId}-${label}`;
  const email = `${id}@${emailDomain}`;
  const password = `E2e-${randomBytes(12).toString("hex")}`;
  const shopName = `E2E 샵 ${label.toUpperCase()}`;

  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) throw new Error(`로컬 사업자 계정 생성 실패: ${created.error?.message}`);
  const userId = created.data.user.id;
  const { client, cookies } = await signIn(email, password);

  const shopId = must(await client.rpc("r4_save_shop", { p_shop_id: null, p_revision: null, p_name: shopName, p_slug: id }), "샵 등록") as string;
  ok(await client.rpc("r4_save_hours", { p_shop_id: shopId, p_revision: await revision(client, shopId), p_periods: periods }), "영업시간 저장");
  ok(await client.rpc("r4_save_policy", await policyArgs(client, shopId, cancellationMinutes, defaultCancellationPolicy(cancellationMinutes))), "예약 정책 저장");

  async function service(name: string, deposit: number, state: "public" | "private"): Promise<Service> {
    const serviceId = must(
      await client.rpc("r5_create_service", {
        p_shop_id: shopId,
        p_request_id: randomUUID(),
        p_name: name,
        p_description: "",
        p_duration: 30,
        p_buffer: 15,
        p_price: 30000,
        p_deposit: deposit,
        p_state: state,
      }),
      `시술 등록(${name})`,
    ) as string;
    return { id: serviceId, name, price: 30000, deposit };
  }

  const free = await service(`E2E 일반 시술 ${label}`, 0, "public");
  const paid = await service(`E2E 예약금 시술 ${label}`, 5000, "public");
  const hidden = await service(`E2E 비공개 시술 ${label}`, 0, "private");

  let next = 2;
  return {
    label, email, password, userId, shopId, slug: id, shopName, client, cookies, free, paid, hidden,
    claimDay: () => seoulDay(next++),
  };
}

/** 사업자 RPC로 수동 예약을 하나 만든다(다른 화면을 검증하기 위한 사전 데이터). */
export async function seedBooking(tenant: Tenant, options: { service: Service; day: string; time: string; name: string; phone?: string }) {
  const service = must<{ revision: number }>(await tenant.client.from("services").select("revision").eq("id", options.service.id).single(), "시술 버전 조회");
  return must(
    await tenant.client.rpc("r6_manual", {
      p_shop: tenant.shopId,
      p_service: options.service.id,
      p_service_revision: service.revision,
      p_policy: await revision(tenant.client, tenant.shopId),
      p_key: randomUUID(),
      p_start: seoulStart(options.day, options.time),
      p_name: options.name,
      p_phone: options.phone ?? "01000000000",
      p_channel: "kakao",
    }),
    "수동 예약 생성",
  ) as string;
}

export type BookingRow = {
  id: string;
  status: string;
  deposit_status: string;
  money_followup_status: string;
  customer_name: string;
  starts_at: string;
  revision: number;
  deposit_due_at: string | null;
  source: string;
};

export async function bookingsOf(shopId: string) {
  return must(
    await admin
      .from("bookings")
      .select("id,status,deposit_status,money_followup_status,customer_name,starts_at,revision,deposit_due_at,source")
      .eq("shop_id", shopId)
      .order("created_at"),
    "예약 조회",
  ) as BookingRow[];
}

export async function bookingById(id: string) {
  return must(
    await admin
      .from("bookings")
      .select("id,status,deposit_status,money_followup_status,customer_name,starts_at,revision,deposit_due_at,source")
      .eq("id", id)
      .single(),
    "예약 조회",
  ) as BookingRow;
}

/** 이 예약이 점유한 15분 슬롯의 시작 시각(ISO, 오름차순) */
export async function slotsOf(bookingId: string) {
  const rows = must(await admin.from("occupied_slots").select("slot_start").eq("booking_id", bookingId).order("slot_start"), "점유 조회");
  return rows.map((row: { slot_start: string }) => Date.parse(row.slot_start));
}

export async function eventTypes(bookingId: string) {
  const rows = must(await admin.from("booking_events").select("event_type").eq("booking_id", bookingId).order("created_at"), "이벤트 조회");
  return rows.map((row: { event_type: string }) => row.event_type);
}

export async function slotCountOfShop(shopId: string) {
  const result = await admin.from("occupied_slots").select("slot_start", { count: "exact", head: true }).eq("shop_id", shopId);
  if (result.error) throw new Error("점유 개수 조회 실패");
  return result.count ?? 0;
}
