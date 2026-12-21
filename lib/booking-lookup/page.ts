import "server-only";
import { headers } from "next/headers";
import { configuration, signedIngress } from "./security";

export async function lookupOrigin() {
  const h = await headers();
  const c = configuration();
  return c?.origin.startsWith("https://") && signedIngress(h, c) ? c.origin : null;
}
