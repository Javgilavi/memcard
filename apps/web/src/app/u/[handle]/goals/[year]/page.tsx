import {
  countFinishedInYear,
  goalYears,
  listFinishedInYear,
  listFollowedGoals,
  listUndatedFinishes,
  listYearGoals,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { removeGoalAction } from "@/app/goals/actions";
import { FinishDates } from "@/components/goals/finish-dates";
import { FollowedGoals } from "@/components/goals/followed-goals";
import { GoalForm } from "@/components/goals/goal-form";
import { GoalInvite } from "@/components/goals/goal-invite";
import { GoalSlots } from "@/components/goals/goal-slots";
import { ProfileBar } from "@/components/profile/profile-bar";
import { StartYours } from "@/components/profile/start-yours";
import { ActionForm } from "@/components/ui/action-form";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition, TAB_TRANSITION } from "@/components/ui/transitions";
import { goalPaceText, goalPath, goalYearToSet } from "@/lib/goals";
import { t, tn } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { loadGoalYear } from "../load";

type Props = { params: Promise<{ handle: string; year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await loadGoalYear(params);
  if (!found) return MISSING;
  const { profile, year, goal } = found;
  const path = goalPath(profile.handle, year);
  const title = goal
    ? tn("goals.shareText", goal.target, { name: profile.name, year })
    : t("goals.metaTitle", { name: profile.name, year });
  const description = goal
    ? t("goals.metaDescription", { finished: goal.finished, target: goal.target })
    : t("goals.inviteBody");
  return {
    title,
    description,
    alternates: { canonical: path },
    // Without a goal there's nothing to find here yet.
    robots: goal ? undefined : { index: false },
    openGraph: { ...openGraphBase, title, description, url: path },
  };
}

/** A player's goal for a year: a memory card that fills with the games they finish. Public. */
export default async function GoalPage({ params }: Props) {
  const found = await loadGoalYear(params);
  if (!found) notFound();
  const { profile, year, goal, goals, today } = found;
  const db = getDb();
  const viewer = await getViewer();
  const isMe = viewer?.id === profile.id;
  const settable = goalYears(today);
  // Its owner can set or change it until the year ends.
  const open = isMe && settable.includes(year);
  const [games, undated, followed, lastYear, viewerGoals] = await Promise.all([
    goal ? listFinishedInYear(db, profile.id, year) : [],
    open && goal ? listUndatedFinishes(db, profile.id, year) : [],
    isMe ? listFollowedGoals(db, profile.id, year) : [],
    open && !goal ? countFinishedInYear(db, profile.id, year - 1) : 0,
    viewer && !isMe ? listYearGoals(db, viewer.id) : [],
  ]);
  const yearToSet = goalYearToSet(today);
  const years = [...new Set([...goals.map((g) => g.year), ...(isMe ? settable : []), year])].sort(
    (a, b) => b - a,
  );

  return (
    <PageTransition>
      <article className="space-y-6 sm:space-y-8">
        <ProfileBar profile={profile} />
        <header className="notch relative overflow-hidden border border-line bg-surface px-6 py-8 sm:px-10">
          <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
            {t("goals.kicker")}
          </p>
          <h1>
            <span
              aria-hidden="true"
              className="mt-2 block font-display text-6xl leading-none font-bold tracking-tight text-signal-text sm:text-8xl"
            >
              {year}
            </span>
            <span className="mt-3 block text-xl font-bold">
              {goal
                ? tn("goals.title", goal.target, { name: profile.name })
                : open
                  ? t("goals.formTitle", { year })
                  : t("goals.metaTitle", { name: profile.name, year })}
            </span>
          </h1>
          {goal ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-3">
              <p>
                <span className="font-semibold">
                  {t("goals.progressLong", { finished: goal.finished, target: goal.target })}
                </span>
                {/* How far behind someone is, is their own business; reaching it is for everyone. */}
                {isMe || goal.finished >= goal.target ? (
                  <span className="text-ink-muted">{` ${goalPaceText(goal, today)}`}</span>
                ) : null}
              </p>
              <ShareButton
                path={goalPath(profile.handle, year)}
                text={tn("goals.shareText", goal.target, { name: profile.name, year })}
              />
            </div>
          ) : null}
          {years.length > 1 ? (
            <nav aria-label={t("goals.years")} className="mt-5 flex flex-wrap gap-2">
              {years.map((y) => (
                <Link
                  key={y}
                  href={goalPath(profile.handle, y)}
                  scroll={false}
                  transitionTypes={TAB_TRANSITION}
                  aria-current={y === year ? "page" : undefined}
                  className={buttonClass(
                    y === year ? "primary" : "secondary",
                    "px-3 py-1 font-mono text-xs",
                  )}
                >
                  {y}
                </Link>
              ))}
            </nav>
          ) : null}
        </header>

        {goal ? (
          <GoalSlots
            goal={goal}
            games={games}
            playNext={open && today.slice(0, 4) === String(year)}
          />
        ) : open ? (
          <section className="space-y-4">
            {lastYear > 0 ? <p>{tn("goals.lastYear", lastYear, { year: year - 1 })}</p> : null}
            <GoalForm year={year} />
          </section>
        ) : (
          <EmptyState title={t("goals.emptyTitle", { year })} />
        )}

        {undated.length > 0 ? <FinishDates games={undated} year={year} today={today} /> : null}

        {open && goal ? (
          <details className="group">
            <summary className={buttonClass("secondary", "cursor-pointer px-3 py-1.5")}>
              {t("goals.change")}
            </summary>
            <div className="mt-4 space-y-4">
              <GoalForm year={year} current={goal} />
              <ActionForm action={removeGoalAction.bind(null, year)}>
                <ConfirmButton
                  message={t("goals.removeConfirm", { year })}
                  className={buttonClass("danger", "px-3 py-1.5")}
                >
                  {t("goals.remove")}
                </ConfirmButton>
              </ActionForm>
            </div>
          </details>
        ) : null}

        {open ? <p className="text-sm text-ink-muted">{t("goals.rules", { year })}</p> : null}

        {followed.length > 0 ? <FollowedGoals goals={followed} /> : null}

        {viewer ? (
          isMe || viewerGoals.some((g) => g.year === yearToSet) ? null : (
            <GoalInvite year={yearToSet} href={goalPath(viewer.handle, yearToSet)} />
          )
        ) : (
          <StartYours text={t("goals.startYours")} />
        )}
      </article>
    </PageTransition>
  );
}
