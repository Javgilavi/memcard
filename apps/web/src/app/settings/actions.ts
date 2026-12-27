"use server";

import {
  allowSteamSignIn,
  assertCanPostPublicly,
  assertWithinLimit,
  clearEmailChange,
  disconnectAllApps,
  forgetDeletedAccount,
  hasPassword,
  listSavedGameIds,
  recomputeGameStatsFor,
  releaseDeleteAttempt,
  removeAllPushDevices,
  requestEmailChange,
  reserveDeleteAttempt,
  setAvatar,
  setDigestPreference,
  setSlots,
  stopSteamSignIn,
  unblockUser,
  updateProfile,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { APIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { type FormState, formString, toFormState } from "@/lib/actions";
import { digestAvailable } from "@/lib/digest";
import { emailAvailable, sendEmailChangeEmail } from "@/lib/email";
import { t } from "@/lib/i18n";
import { deleteStoredAvatar, storeAvatar, UploadError } from "@/lib/media";
import { deviceHere, pushAvailable } from "@/lib/push";
import {
  getPendingVerification,
  loadAuth,
  refreshViewer,
  requireViewer,
  signedInLately,
} from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { clearAllCopies } from "@/lib/visitor-copies";

export async function updateProfileAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const state = await toFormState(() =>
    updateProfile(getDb(), viewer.id, {
      name: formString(data, "name") ?? "",
      handle: formString(data, "handle") ?? "",
      bio: formString(data, "bio") ?? "",
    }),
  );
  if (state?.ok) {
    // Their old name and address shouldn't linger next to their reviews.
    clearAllCopies();
    await refreshViewer();
  }
  revalidatePath("/", "layout");
  return state;
}

export async function setSlotsAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const ids = [1, 2, 3, 4].map((n) => formString(data, `slot${n}`) ?? null);
  const state = await toFormState(() => setSlots(getDb(), viewer.id, ids));
  revalidatePath(`/u/${viewer.handle}`);
  return state;
}

/** Picks a preset avatar, or `null` to go back to initials. Removes any uploaded picture it replaces. */
export async function chooseAvatarAction(image: string | null): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const state = await toFormState(() => setAvatar(getDb(), viewer.id, image));
  if (state?.ok && viewer.image !== image) {
    clearAllCopies();
    await deleteStoredAvatar(viewer.id, viewer.image);
  }
  if (state?.ok) await refreshViewer();
  revalidatePath("/", "layout");
  return state;
}

export async function uploadAvatarAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const file = data.get("avatar");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, message: t("settings.avatarPick") };
  // Counted before the picture is resized and stored, the expensive part.
  const limited = await toFormState(async () => {
    await assertCanPostPublicly(getDb(), viewer.id);
    await assertWithinLimit(getDb(), viewer.id, "upload");
  });
  if (!limited?.ok) return limited;
  let url: string;
  try {
    url = await storeAvatar(viewer.id, file);
  } catch (error) {
    if (error instanceof UploadError) return { ok: false, message: error.message };
    throw error;
  }
  const state = await toFormState(() => setAvatar(getDb(), viewer.id, url));
  await deleteStoredAvatar(viewer.id, state?.ok ? viewer.image : url);
  if (state?.ok) {
    clearAllCopies();
    await refreshViewer();
  }
  revalidatePath("/", "layout");
  return state;
}

/**
 * Deletes the viewer's account for good. The typed handle guards against a
 * slip; the password (for accounts that have one, at most five wrong tries an
 * hour) against someone using a stolen session. Accounts that sign in with
 * Google or Discord need a session from the last day instead (Better Auth).
 */
export async function deleteAccountAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings/account");
  const typed = (formString(data, "confirm") ?? "").replace(/^@/, "").toLowerCase();
  if (typed !== viewer.handle.toLowerCase())
    return {
      ok: false,
      fields: { confirm: t("account.confirmMismatch", { handle: viewer.handle }) },
    };

  const db = getDb();
  // Read first: their games' numbers change once their saves go (and a failure here
  // mustn't use up a password check).
  const [needsPassword, gameIds] = await Promise.all([
    hasPassword(db, viewer.id),
    listSavedGameIds(db, viewer.id),
  ]);
  const password = data.get("password");
  let attempt: string | null = null;
  if (needsPassword) {
    if (typeof password !== "string" || password === "")
      return { ok: false, fields: { password: t("account.passwordRequired") } };
    attempt = await reserveDeleteAttempt(db, viewer.id);
    if (!attempt) return { ok: false, message: t("account.tooManyAttempts") };
  }

  try {
    await (await loadAuth()).api.deleteUser({
      body: needsPassword ? { password: password as string } : {},
      headers: await headers(),
    });
  } catch (error) {
    const code =
      error instanceof APIError ? (error.body as { code?: string } | undefined)?.code : undefined;
    // Only a wrong password uses up a check.
    if (code === "INVALID_PASSWORD")
      return { ok: false, fields: { password: t("account.wrongPassword") } };
    if (attempt) await releaseDeleteAttempt(db, attempt);
    if (!(error instanceof APIError)) throw error;
    if (code === "SESSION_EXPIRED") return { ok: false, message: t("account.signInAgain") };
    console.error("Deleting an account failed:", error);
    return { ok: false, message: t("errors.generic") };
  }
  await Promise.all([
    forgetDeletedAccount(db, viewer.id),
    recomputeGameStatsFor(db, gameIds),
  ]).catch((error) => console.error("Cleaning up after a deleted account failed:", error));
  clearAllCopies();
  redirect("/goodbye");
}

/**
 * Emails the signed-in player a link to set a new password, for when they
 * need it to delete their account. Same path, and limits, as Forgot password.
 */
export async function sendResetLinkAction(_state: FormState, _data: FormData): Promise<FormState> {
  await requireViewer("/settings/account");
  const session = await (await loadAuth()).api.getSession({ headers: await headers() });
  if (!session) return { ok: false, message: t("auth.genericError") };
  try {
    await (await loadAuth()).api.requestPasswordReset({
      body: { email: session.user.email, redirectTo: "/reset-password" },
      headers: await headers(),
    });
  } catch (error) {
    if (error instanceof APIError) return { ok: false, message: t("auth.genericError") };
    throw error;
  }
  return { ok: true };
}

export async function unblockAction(blockedId: string) {
  const viewer = await requireViewer("/settings/account");
  if (!socialAvailable()) return;
  await unblockUser(getDb(), viewer.id, blockedId);
  revalidatePath("/", "layout");
}

/** The weekly email, on or off (opt-in: off until the player turns it on). */
export async function setWeeklyEmailAction(weekly: boolean) {
  const viewer = await requireViewer("/settings/notifications");
  // Nothing could send it: don't store a subscription that never arrives.
  if (!digestAvailable() || !emailAvailable()) return;
  await setDigestPreference(getDb(), viewer.id, weekly);
  revalidatePath("/settings/notifications");
}

/**
 * Changes the password: the current one first, checked against the same five
 * tries an hour as deleting the account. Every other device is signed out and
 * stops getting notifications, and AI assistants have to be connected again.
 */
export async function changePasswordAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings/account");
  const db = getDb();
  if (!(await hasPassword(db, viewer.id))) return { ok: false, message: t("errors.generic") };
  const current = data.get("current");
  const next = data.get("next");
  const confirm = data.get("confirm");
  if (typeof current !== "string" || current === "")
    return { ok: false, fields: { current: t("account.currentPasswordRequired") } };
  if (typeof next !== "string" || next.length < 8)
    return { ok: false, fields: { next: t("auth.passwordTooShort") } };
  if (next.length > 128) return { ok: false, fields: { next: t("account.passwordTooLong") } };
  if (next !== confirm) return { ok: false, fields: { confirm: t("account.passwordsDontMatch") } };

  const attempt = await reserveDeleteAttempt(db, viewer.id);
  if (!attempt) return { ok: false, message: t("account.tooManyAttempts") };
  try {
    await (await loadAuth()).api.changePassword({
      body: { currentPassword: current, newPassword: next, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch (error) {
    const code =
      error instanceof APIError ? (error.body as { code?: string } | undefined)?.code : undefined;
    // Only a wrong password uses up a check.
    if (code === "INVALID_PASSWORD")
      return { ok: false, fields: { current: t("account.wrongPassword") } };
    await releaseDeleteAttempt(db, attempt);
    if (!(error instanceof APIError)) throw error;
    return { ok: false, message: t("errors.generic") };
  }
  await releaseDeleteAttempt(db, attempt);
  await disconnectAllApps(db, viewer.id);
  if (pushAvailable()) await removeAllPushDevices(db, viewer.id, await deviceHere());
  await clearEmailChange(db, viewer.id);
  return { ok: true };
}

/**
 * That whoever is asking is the player, and not someone with their open session: null, or what to
 * tell them. Five wrong passwords an hour, the same ones as for deleting the account; without a
 * password, they have to have signed in within the last day.
 */
async function proveItsThem(userId: string, data: FormData): Promise<FormState> {
  const db = getDb();
  if (!(await hasPassword(db, userId)))
    return (await signedInLately()) ? null : { ok: false, message: t("steamSignIn.signInAgain") };
  const password = data.get("password");
  if (typeof password !== "string" || password === "")
    return { ok: false, fields: { password: t("account.currentPasswordRequired") } };
  const attempt = await reserveDeleteAttempt(db, userId);
  if (!attempt) return { ok: false, message: t("account.tooManyAttempts") };
  try {
    await (await loadAuth()).api.verifyPassword({ body: { password }, headers: await headers() });
  } catch (error) {
    const code =
      error instanceof APIError ? (error.body as { code?: string } | undefined)?.code : undefined;
    // Only a wrong password uses up a check.
    if (code === "INVALID_PASSWORD")
      return { ok: false, fields: { password: t("account.wrongPassword") } };
    await releaseDeleteAttempt(db, attempt);
    if (!(error instanceof APIError)) throw error;
    return { ok: false, message: t("errors.generic") };
  }
  await releaseDeleteAttempt(db, attempt);
  return null;
}

/** Lets the Steam account they've connected sign them in (core/steam-sign-in.ts). */
export async function allowSteamSignInAction(
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  const refused = await proveItsThem(viewer.id, data);
  if (refused) return refused;
  const state = await toFormState(() => allowSteamSignIn(getDb(), viewer.id));
  if (state?.ok) revalidatePath("/settings/connections");
  return state;
}

export async function stopSteamSignInAction(): Promise<FormState> {
  const viewer = await requireViewer("/settings/connections");
  const state = await toFormState(() => stopSteamSignIn(getDb(), viewer.id));
  if (state?.ok) revalidatePath("/settings/connections");
  return state;
}

/**
 * Asks to change the email address: the password first (the same five tries an
 * hour as above), then a link to the new address, which makes the change.
 */
export async function changeEmailAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings/account");
  const db = getDb();
  // Without a password, only an address that was typed and never proven can change: with a proven
  // one, a password can be set.
  if (
    !emailAvailable() ||
    !((await hasPassword(db, viewer.id)) || (await getPendingVerification()))
  )
    return { ok: false, message: t("errors.generic") };
  const refused = await proveItsThem(viewer.id, data);
  if (refused) return refused;
  const state = await toFormState(async () => {
    const change = await requestEmailChange(db, viewer.id, formString(data, "email") ?? "");
    // After the response, whether or not the address is free: neither tells the other.
    if (change)
      after(() =>
        sendEmailChangeEmail(change).catch((error) =>
          console.error("Email change message failed:", error),
        ),
      );
  });
  if (state?.fields?.email) return { ok: false, fields: state.fields };
  return state?.ok ? { ok: true, message: t("account.emailSent") } : state;
}
