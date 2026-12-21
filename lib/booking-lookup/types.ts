import type { Confirmation } from "../booking/types";

export type LookupBooking = Pick<Confirmation, "serviceName" | "startsAt" | "status" | "depositStatus"> & {
  bookingId: string;
};
export type LookupList = {
  status: "authenticated";
  serverNow: string;
  expiresAt: string;
  upcoming: LookupBooking[];
  ended: LookupBooking[];
};

export type CustomerAction = "confirm" | "cancel" | "report";
export type LookupDetail = { status: "detail"; booking: Confirmation; expiresAt: string };
