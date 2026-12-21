import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomerHeader } from "../../../site-header";
import { validSlug } from "../../../../lib/booking/types";
import { lookupOrigin } from "../../../../lib/booking-lookup/page";
import { configuration } from "../../../../lib/booking-lookup/security";
import { lookupClient } from "../../../../lib/booking-lookup/server";
import { Finder } from "./finder";

export const metadata: Metadata = {
  title: "내 예약 찾기",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};
export default async function FindPage({ params }: PageProps<"/book/[slug]/find">) {
  const { slug } = await params;
  const origin = await lookupOrigin(),
    config = configuration();
  if (!origin || !config || !validSlug(slug)) notFound();
  const { data, error } = await lookupClient(config)
    .from("shops")
    .select("name")
    .eq("slug", slug)
    .maybeSingle()
    .retry(false);
  if (!error && !data) notFound();
  return (
    <>
      <CustomerHeader title="내 예약 찾기" />
      {!data || error ? (
        <main className="booking-shell py-12">
          <p role="alert">샵 정보를 불러오지 못했어요.</p>
          <a className="text-link" href={`/book/${slug}/find`}>
            다시 시도
          </a>
        </main>
      ) : (
        // Server time of this render: after a reload the code countdown restarts from it, not the device clock.
        <Finder key={slug} origin={origin} slug={slug} shop={data.name} serverNow={new Date().toISOString()} />
      )}
    </>
  );
}
