"use server";

import { addPushDevice, isCoreError, removePushDevice } from "@memcard/core";
import { getDb } from "@memcard/db";
import { isPushAddress, type PushAddress } from "@memcard/integrations/web-push";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { coreErrorMessage, type FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { deviceHere, deviceName, PUSH_COOKIE, pushAvailable, sendWelcome } from "@/lib/push";
import { requireViewer } from "@/lib/session";
import { siteOrigin } from "@/lib/site";

// Server actions are public endpoints: the address is checked, not just trusted.
const addressSchema = z
  .strictObject({
    endpoint: z.string().max(2000),
    p256dh: z.string().max(200),
    auth: z.string().max(100),
  })
  .refine(isPushAddress);

/** The longest a browser keeps a cookie. */
const COOKIE_DAYS = 400;

/** Turns notifications on in this browser. It counts as on only once a first one has been sent. */
export async function turnOnPushAction(raw: PushAddress): Promise<FormState> {
  const viewer = await requireViewer("/settings/notifications");
  const address = addressSchema.safeParse(raw);
  if (!pushAvailable() || !address.success) return { ok: false, message: t("push.failed") };
  const db = getDb();
  const name = deviceName((await headers()).get("user-agent") ?? "");
  try {
    const device = await addPushDevice(db, viewer.id, { ...address.data, name });
    if ((await sendWelcome(device)) !== "sent") {
      await removePushDevice(db, viewer.id, device.id);
      return { ok: false, message: t("push.failed") };
    }
    (await cookies()).set(PUSH_COOKIE, device.id, {
      httpOnly: true,
      sameSite: "lax",
      secure: siteOrigin().startsWith("https"),
      maxAge: COOKIE_DAYS * 24 * 60 * 60,
    });
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  revalidatePath("/settings/notifications");
  return { ok: true };
}

/** Turns them off on one of the player's devices: this browser, or another. */
export async function turnOffPushAction(id: string) {
  const viewer = await requireViewer("/settings/notifications");
  if (!pushAvailable() || !z.uuid().safeParse(id).success) return;
  await removePushDevice(getDb(), viewer.id, id);
  if ((await deviceHere()) === id) (await cookies()).delete(PUSH_COOKIE);
  revalidatePath("/settings/notifications");
}
