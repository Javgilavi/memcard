import { getDailyReminder, getDigestPreference, getSaleAlerts } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { ReminderSettings } from "@/components/daily/reminder-settings";
import { PushSettings } from "@/components/profile/push-settings";
import { SaleSettings } from "@/components/sales/sale-settings";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { countryOptions, guessCountry } from "@/lib/countries";
import { digestAvailable } from "@/lib/digest";
import { emailAvailable } from "@/lib/email";
import { t } from "@/lib/i18n";
import { dailyReminderAvailable, pushSettings } from "@/lib/push";
import { salesAvailable } from "@/lib/sales";
import { requireViewer } from "@/lib/session";
import { setWeeklyEmailAction } from "../../actions";
import { turnOffDailyReminderAction, turnOnDailyReminderAction } from "../../daily-actions";
import { turnOffPushAction, turnOnPushAction } from "../../push-actions";
import { turnOffSalesAction, turnOnSalesAction } from "../../sales-actions";

export const metadata: Metadata = {
  title: `${t("settings.tabs.notifications")} · ${t("settings.title")}`,
};

/** What memcard tells the player, and where. All of it is off until they turn it on. */
export default async function NotificationSettingsPage() {
  const viewer = await requireViewer("/settings/notifications");
  const digest = digestAvailable();
  const [push, reminder, sales, weeklyEmail] = await Promise.all([
    pushSettings(viewer.id),
    dailyReminderAvailable() ? getDailyReminder(getDb(), viewer.id) : Promise.resolve(null),
    salesAvailable() ? getSaleAlerts(getDb(), viewer.id) : Promise.resolve(null),
    digest ? getDigestPreference(getDb(), viewer.id) : Promise.resolve(false),
  ]);
  return (
    <PageTransition>
      <div className="space-y-12">
        {push ? (
          <section id="notifications" className="space-y-4">
            <SectionTitle>{t("push.title")}</SectionTitle>
            <p className="text-sm text-ink-muted">{t("push.hint")}</p>
            <PushSettings {...push} turnOn={turnOnPushAction} turnOff={turnOffPushAction} />
          </section>
        ) : null}
        {push && dailyReminderAvailable() ? (
          <section id="daily" className="space-y-4">
            <SectionTitle>{t("daily.reminder.title")}</SectionTitle>
            <p className="text-sm text-ink-muted">{t("daily.reminder.hint")}</p>
            {reminder || push.here || push.others.length > 0 ? (
              <ReminderSettings
                on={reminder !== null}
                turnOn={turnOnDailyReminderAction}
                turnOff={turnOffDailyReminderAction}
              />
            ) : null}
            {push.here || push.others.length > 0 ? null : (
              <p className="font-semibold">{t("daily.reminder.needsPush")}</p>
            )}
          </section>
        ) : null}
        {salesAvailable() ? (
          <section id="sales" className="space-y-4">
            <SectionTitle>{t("sales.title")}</SectionTitle>
            <p className="text-sm text-ink-muted">{t("sales.hint")}</p>
            <SaleSettings
              country={sales?.country}
              suggested={guessCountry(await headers())}
              countries={countryOptions()}
              turnOn={turnOnSalesAction}
              turnOff={turnOffSalesAction}
            />
          </section>
        ) : null}
        {digest ? (
          <section id="email" className="space-y-4">
            <SectionTitle>{t("digest.settingsTitle")}</SectionTitle>
            <p className="text-sm text-ink-muted">{t("digest.settingsHint")}</p>
            {emailAvailable() ? (
              <form
                action={setWeeklyEmailAction.bind(null, !weeklyEmail)}
                className="flex flex-wrap items-center gap-3"
              >
                <p role="status" className="font-semibold">
                  {weeklyEmail ? t("digest.on") : t("digest.off")}
                </p>
                <button
                  type="submit"
                  className={buttonClass(weeklyEmail ? "secondary" : "primary")}
                >
                  {weeklyEmail ? t("digest.turnOff") : t("digest.turnOn")}
                </button>
              </form>
            ) : (
              <p className="text-ink-muted">{t("digest.unavailable")}</p>
            )}
          </section>
        ) : null}
      </div>
    </PageTransition>
  );
}
