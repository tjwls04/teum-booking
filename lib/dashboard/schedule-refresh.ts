import type { Schedule } from "./schedule";

const intervalMs = 30_000;

export type ScheduleUpdate =
  | { kind: "ready"; schedule: Schedule }
  | { kind: "unavailable" }
  | { kind: "unauthorized" };

async function loadSchedule(url: string, signal: AbortSignal): Promise<ScheduleUpdate> {
  try {
    const response = await fetch(url, { signal, cache: "no-store" });
    if (response.status === 401 || response.status === 403) return { kind: "unauthorized" };
    if (response.ok) {
      const schedule = await response.json() as Schedule | null;
      if (Array.isArray(schedule?.bookings) && Array.isArray(schedule.blocks) && schedule.summary) {
        return { kind: "ready", schedule };
      }
    }
  } catch {
    // An aborted or failed read never replaces the last successful schedule.
  }
  return { kind: "unavailable" };
}

export function watchSchedule(url: string, onUpdate: (update: ScheduleUpdate) => void) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | undefined;

  function pause() {
    clearTimeout(timer);
    request?.abort();
    request = undefined;
  }

  async function refresh() {
    if (stopped || document.hidden || request) return;
    clearTimeout(timer);
    const current = new AbortController();
    request = current;
    const deadline = setTimeout(() => current.abort(), 10_000);
    const update = await loadSchedule(url, current.signal);
    clearTimeout(deadline);
    if (request !== current) return;
    request = undefined;
    if (update.kind === "unauthorized") stop();
    else timer = setTimeout(refresh, intervalMs);
    onUpdate(update);
  }

  function visibilityChanged() {
    if (document.hidden) pause();
    else void refresh();
  }

  function stop() {
    stopped = true;
    pause();
    document.removeEventListener("visibilitychange", visibilityChanged);
    window.removeEventListener("focus", refresh);
    window.removeEventListener("online", refresh);
  }

  document.addEventListener("visibilitychange", visibilityChanged);
  window.addEventListener("focus", refresh);
  window.addEventListener("online", refresh);
  void refresh();
  return { refresh, stop };
}
