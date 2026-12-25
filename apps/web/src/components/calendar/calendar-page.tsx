import { FIRST_YEAR } from "@memcard/core";
import type { ReactNode } from "react";
import { BrowseTabs } from "@/components/layout/browse-tabs";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition } from "@/components/ui/transitions";
import { formatMonthName } from "@/lib/format";
import { MonthNav } from "./month-nav";
import { TimeMachine } from "./time-machine";

const MONTHS = Array.from({ length: 12 }, (_, i) => formatMonthName(i + 1));

/** What the calendar's pages have around their games: titles, months and the way to the past. */
export function CalendarPage({
  title,
  lead,
  path,
  months,
  current,
  today,
  children,
}: {
  title: string;
  lead: string | null;
  path: string;
  months: { month: string; games: number }[];
  current: string | null;
  today: string;
  children: ReactNode;
}) {
  const thisYear = Number(today.slice(0, 4));
  return (
    <PageTransition>
      <div className="space-y-6">
        <BrowseTabs active="releases" />
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-4xl font-bold [text-wrap:balance]">{title}</h1>
            {lead ? <p className="mt-1 max-w-2xl text-ink-muted">{lead}</p> : null}
          </div>
          <ShareButton path={path} text={title} />
        </header>
        <MonthNav months={months} current={current} today={today} />
        {children}
        <TimeMachine
          months={MONTHS}
          years={Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => thisYear - i)}
          current={current && current < today.slice(0, 7) ? current : undefined}
        />
      </div>
    </PageTransition>
  );
}
