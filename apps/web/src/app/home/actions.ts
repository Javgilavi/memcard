"use server";

import { cookies } from "next/headers";
import { HOME_STRIPS, type HomeStrip } from "@/lib/home-strips";

/**
 * Hides one of Home's strips, for a click before the page's script has loaded. After that, the
 * browser writes the same cookie by itself (components/home/strip.tsx).
 */
export async function hideStripAction(strip: HomeStrip, value: string) {
  if (!Object.hasOwn(HOME_STRIPS, strip) || !/^\d{4}(-\d\d-\d\d)?$/.test(String(value))) return;
  const { cookie, seconds } = HOME_STRIPS[strip];
  (await cookies()).set(cookie, value, { path: "/", maxAge: seconds, sameSite: "lax" });
}
