import { Strip, StripText } from "@/components/home/strip";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";

/** Invites a player to set a goal for `year`. On Home it can be closed for good. */
export function GoalInvite({
  year,
  href,
  closable = false,
}: {
  year: number;
  href: string;
  closable?: boolean;
}) {
  return (
    <Strip
      label={t("goals.strip", { year })}
      closing={
        closable ? { strip: "goal", value: String(year), label: t("goals.inviteClose") } : undefined
      }
      className="border-dashed"
    >
      <EmptySlots />
      <StripText title={t("goals.invite", { year })} body={t("goals.inviteBody")} />
      <Link href={href} className={buttonClass("primary", "shrink-0 px-3 py-1.5")}>
        {t("goals.inviteAction")}
      </Link>
    </Strip>
  );
}

/** A tiny memory card with its first slots taken. Decorative. */
function EmptySlots() {
  return (
    <span aria-hidden="true" className="hidden shrink-0 grid-cols-3 gap-1 min-[380px]:grid">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={`h-4 w-3 rounded-[2px] ${i < 2 ? "bg-signal" : "border border-dashed border-ink-muted"}`}
        />
      ))}
    </span>
  );
}
