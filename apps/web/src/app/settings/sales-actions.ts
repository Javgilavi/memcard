"use server";

import { checkSales, listSales, setSaleAlerts, stopSaleAlerts } from "@memcard/core";
import { getDb } from "@memcard/db";
import { refresh } from "next/cache";
import { type FormState, formString, toFormState } from "@/lib/actions";
import { t, tn } from "@/lib/i18n";
import { askSales, salesAvailable } from "@/lib/sales";
import { requireViewer } from "@/lib/session";

/** Hears about sales with a country's prices from now on, and says what's on sale already. */
export async function lookForSalesAction(country: string): Promise<FormState> {
  const viewer = await requireViewer("/settings/notifications");
  if (!salesAvailable()) return { ok: false, message: t("errors.generic") };
  const db = getDb();
  const set = await toFormState(() => setSaleAlerts(db, viewer.id, country));
  if (!set?.ok) return set;
  try {
    await checkSales(db, askSales, { only: viewer.id });
  } catch (error) {
    // The next run asks again.
    console.error("[sales]", error);
    refresh();
    return { ok: true, message: t("sales.waiting") };
  }
  const { length } = await listSales(db, viewer.id);
  refresh();
  return { ok: true, message: length > 0 ? tn("sales.found", length) : t("sales.foundNone") };
}

export const turnOnSalesAction = async (_state: FormState, data: FormData) =>
  lookForSalesAction(formString(data, "country") ?? "");

export async function turnOffSalesAction() {
  const viewer = await requireViewer("/settings/notifications");
  if (salesAvailable()) await stopSaleAlerts(getDb(), viewer.id);
  refresh();
}
