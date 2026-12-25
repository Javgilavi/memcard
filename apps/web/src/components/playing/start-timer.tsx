"use client";

import { type ReactNode, useTransition } from "react";
import { startTimerAction } from "@/app/playing/actions";
import { useToast } from "../ui/toast";

/** Starts the clock on a game, which opens its page; or says why it couldn't. */
export function useStartTimer() {
  const toast = useToast();
  const [starting, run] = useTransition();
  const start = (gameId: string) =>
    run(async () => {
      const problem = await startTimerAction(gameId);
      if (problem) toast(problem.message, "error");
    });
  return { starting, start };
}

/** A triangle, as on any player's "play" button. */
export function PlayIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
      <path d="M3.5 1.8v12.4c0 .8.9 1.3 1.6.9l9.6-6.2c.6-.4.6-1.4 0-1.8L5.1.9c-.7-.4-1.6 0-1.6.9z" />
    </svg>
  );
}

/** "I'm playing this now". Without words of its own (`children`), `label` says what it does. */
export function StartTimer({
  gameId,
  label,
  className,
  children,
}: {
  gameId: string;
  label?: string;
  className: string;
  children: ReactNode;
}) {
  const { starting, start } = useStartTimer();
  return (
    <button
      type="button"
      disabled={starting}
      onClick={() => start(gameId)}
      aria-label={label}
      title={label}
      className={`${className} disabled:opacity-60`}
    >
      {children}
    </button>
  );
}
