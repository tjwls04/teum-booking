import type { LookupList, LookupDetail, CustomerAction } from "./types";

type Failure = {
  status:
    | "invalid"
    | "restart"
    | "locked"
    | "stopped"
    | "limited"
    | "expired"
    | "forbidden"
    | "unavailable"
    | "unsupported"
    | "stale"
    | "unconfirmed";
  message?: string;
};
export type Prepared = { flow: string; generation: number; requestKey: string };
export type Receipt = {
  status: "accepted";
  flow: string;
  generation: number;
  expiresAt: string;
  resendAt: string;
  message: string;
};
type Contact = { name: string; phone: string };
const lock = "teum-lookup";
const random = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) => x.toString(16).padStart(2, "0")).join("");
const unavailable = { status: "unavailable" } as const;
const stale = { status: "stale" } as const;

export function lookupClient(slug: string, hide: () => void) {
  const key = `${lock}:${slug}`;
  let tab = "",
    context = "",
    revision = 0,
    disposed = false,
    ending = false;
  let channel: BroadcastChannel | undefined;
  try {
    tab = sessionStorage.getItem("lookup-tab") || random();
    sessionStorage.setItem("lookup-tab", tab);
    context = sessionStorage.getItem(key) || "";
    ending = !!sessionStorage.getItem(`${key}:ending`);
    channel = new BroadcastChannel(lock);
    channel.onmessage = () => {
      if (context) invalidate();
    };
  } catch {
    tab = "";
  }
  function invalidate() {
    revision++;
    hide();
  }
  function forget() {
    context = "";
    ending = false;
    try {
      sessionStorage.removeItem(key);
      sessionStorage.removeItem(`${key}:ending`);
    } catch {}
  }
  async function send<T>(
    op: string,
    body: object,
    ctx = "",
    answered?: (r: Response) => void,
  ): Promise<T | Failure> {
    try {
      const r = await fetch(`/api/booking-lookup/${op}`, {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-Lookup-Tab": tab,
          ...(ctx ? { "X-Lookup-Context": ctx } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      if (r.status === 204) return { status: "closed" } as T;
      const data = await r.json();
      answered?.(r);
      if (r.ok) return data;
      return typeof data?.status === "string" ? data : unavailable;
    } catch {
      return unavailable;
    }
  }
  async function exclusive<T>(work: () => Promise<T>): Promise<T | Failure> {
    if (!tab || !navigator.locks?.request) return { status: "unsupported" };
    try {
      return await navigator.locks.request(lock, () => (disposed ? stale : work()));
    } catch {
      return unavailable;
    }
  }
  async function list(): Promise<LookupList | Failure> {
    if (ending) return { status: "unconfirmed" };
    if (!context) return { status: "expired" };
    const version = ++revision,
      ctx = context;
    const data = await send<LookupList>("list", { slug }, ctx);
    if (version !== revision || disposed) return stale;
    if (data.status === "expired") {
      await exclusive(async () => {
        if (version === revision) await send("logout", { slug, expiredOnly: true }, ctx);
      });
      if (version !== revision || disposed) return stale;
      forget();
    }
    return data;
  }
  return {
    hasContext: () => !!context,
    invalidate,
    dispose() {
      disposed = true;
      revision++;
      channel?.close();
    },
    prepare: (prior?: Pick<Receipt, "flow" | "generation">) =>
      exclusive(() =>
        send<Prepared>(
          "prepare",
          prior ? { slug, flow: prior.flow, generation: prior.generation } : { slug },
        ),
      ),
    /**
     * `serverTime` gets the server's current time from the answer's header. A replayed request key returns the
     * original receipt, whose deadlines may be well past, so the countdown must not start from the receipt.
     */
    request: (contact: Contact, prepared: Prepared, serverTime?: (at: string | null) => void) =>
      send<Receipt>(
        prepared.generation === 1 ? "request" : "resend",
        { slug, ...contact, requestKey: prepared.requestKey },
        "",
        (r) => serverTime?.(r.headers.get("X-Lookup-Server-Time")),
      ),
    abandon: (flow: string) => send<{ status: "closed" }>("abandon", { flow }),
    list,
    async action(op: CustomerAction, bookingId: string): Promise<LookupDetail | Failure> {
      if (!context || ending) return { status: "expired" };
      const version = ++revision;
      const result = await send<LookupDetail>(op, { slug, bookingId }, context);
      return disposed || version !== revision ? stale : result;
    },
    async verify(
      contact: Contact,
      receipt: Pick<Receipt, "flow" | "generation">,
      code: string,
    ): Promise<LookupList | Failure> {
      const result = await exclusive(async () => {
        invalidate();
        const ctx = random();
        sessionStorage.setItem(key, ctx);
        sessionStorage.removeItem(`${key}:ending`);
        context = ctx;
        ending = false;
        const response = await send<{ status: "verified" }>(
          "verify",
          { slug, ...contact, flow: receipt.flow, generation: receipt.generation, code },
          ctx,
        );
        if (response.status === "verified" || response.status === "unavailable")
          channel?.postMessage("invalidate");
        else if (context === ctx) forget();
        return response;
      });
      if (disposed) return stale;
      if (result.status === "verified" || (result.status === "unavailable" && context)) return list();
      return result.status === "unavailable" ? unavailable : result;
    },
    async logout(): Promise<{ status: "closed" } | Failure> {
      invalidate();
      if (!context) return { status: "unconfirmed" };
      ending = true;
      try {
        sessionStorage.setItem(`${key}:ending`, "1");
      } catch {}
      const ctx = context;
      return exclusive(async () => {
        if (ctx !== context) return stale;
        const result = await send<{ status: "closed" }>("logout", { slug }, ctx);
        if (result.status === "closed") {
          forget();
          channel?.postMessage("invalidate");
        } else if (result.status === "expired") {
          forget();
          return { status: "unconfirmed" } as const;
        }
        return result;
      });
    },
  };
}
