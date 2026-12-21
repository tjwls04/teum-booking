import { lookupOrigin } from "../../lib/booking-lookup/page";
import { CustomerHeader } from "../site-header";
import type { Metadata } from "next";
import { ConfirmationView } from "./view";

export const metadata: Metadata = {
  title: "예약 확인",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function ConfirmationPage() {
  return (
    <>
      <CustomerHeader title="예약 확인" />
      <ConfirmationView origin={await lookupOrigin()} />
    </>
  );
}
