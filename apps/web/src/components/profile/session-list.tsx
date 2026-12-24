import type { PlaySessionEntry } from "@memcard/core";
import Link from "@/components/ui/link";
import { formatDate, formatMinutes } from "@/lib/format";
import { t } from "@/lib/i18n";
import { GameCard } from "../game/game-card";
import { Mono } from "../ui/primitives";
import { SessionHours } from "./session-hours";

const DAY = 86_400_000;

function dayLabel(day: string, today: string) {
  const ago = Math.round((Date.parse(today) - Date.parse(day)) / DAY);
  // A day ahead: it's already tomorrow where they are.
  if (ago <= 0) return t("sessions.today");
  if (ago === 1) return t("sessions.yesterday");
  return formatDate(day, "short");
}

/** Play sessions by day, newest first: what they played and for how long. */
export function SessionList({ sessions, today }: { sessions: PlaySessionEntry[]; today: string }) {
  const days = new Map<string, PlaySessionEntry[]>();
  for (const session of sessions) {
    const label = dayLabel(session.playedOn, today);
    days.set(label, [...(days.get(label) ?? []), session]);
  }
  return (
    <div className="space-y-4">
      {[...days.entries()].map(([day, items]) => (
        <section key={day}>
          <h3 className="mb-1 font-mono text-xs tracking-widest text-ink-muted uppercase">{day}</h3>
          <ul className="appear divide-y divide-line border-y border-line">
            {items.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2">
                <GameCard game={s.game} size="sm" link={false} />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/saves/${s.saveId}`}
                    className="font-game text-[15px] hover:text-signal-text"
                  >
                    {s.game.title}
                  </Link>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <SessionHours from={s.startedAt} to={s.endedAt} />
                    {s.source !== "manual" ? (
                      <Mono>
                        {t("sessions.from", {
                          source:
                            s.source === "steam" ? t("save.sourceSteam") : t("save.sourceRiot"),
                        })}
                      </Mono>
                    ) : null}
                    {s.note ? (
                      <span className="line-clamp-1 text-sm text-ink-muted">{s.note}</span>
                    ) : null}
                  </div>
                </div>
                {s.minutes ? (
                  <span className="font-display text-lg font-semibold whitespace-nowrap">
                    {formatMinutes(s.minutes)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
