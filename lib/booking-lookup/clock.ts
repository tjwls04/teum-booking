/**
 * Server time read through the device's monotonic clock (performance.now()). The server's clock showed
 * `server` at some instant between the local readings `from` and `to`, so a countdown never depends on the
 * device's wall clock, which the customer may have set wrong or change while the screen is open.
 */
export type ServerClock = { server: number; from: number; to: number };

export function serverClock(serverNow: unknown, from: number, to: number): ServerClock | undefined {
  const server = typeof serverNow === "string" ? Date.parse(serverNow) : Number.NaN;
  return Number.isFinite(server) && Number.isFinite(from) && from <= to ? { server, from, to } : undefined;
}

/** Milliseconds until `at` with the server clock as late as it can be: an expiry is never overstated. */
export function leftAtLatest(at: string, clock: ServerClock, now: number) {
  return Date.parse(at) - (clock.server + now - clock.from);
}

/** Milliseconds until `at` with the server clock as early as it can be: a wait is never cut short. */
export function leftAtEarliest(at: string, clock: ServerClock, now: number) {
  return Date.parse(at) - (clock.server + now - clock.to);
}
