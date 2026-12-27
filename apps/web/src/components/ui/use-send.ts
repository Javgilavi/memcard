"use client";

import { useCallback, useTransition } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { whyUnanswered } from "@/lib/unanswered";
import { useToast } from "./toast";

type Answer = FormState | { ok?: undefined } | undefined | void;

/**
 * Runs what a tap asks of the server. If it's refused, or there's no answer, a message says why
 * (`tell`, or a toast) and `undo` puts back what the page had already shown.
 */
export function useAttempt(tell?: (message: string) => void) {
  const toast = useToast();
  return useCallback(
    async (work: () => Answer | Promise<Answer>, undo?: () => void) => {
      const fail = (message: string) => {
        undo?.();
        if (tell) tell(message);
        else toast(message, "error");
      };
      try {
        const answer = await work();
        if (answer?.ok === false) fail(answer.message ?? t("errors.generic"));
      } catch (error) {
        fail(whyUnanswered(error));
      }
    },
    [toast, tell],
  );
}

/**
 * In place of React's `useTransition` for buttons: without a connection, that one replaces the
 * whole page with an error. What `useOptimistic` shows goes back by itself.
 */
export function useSend(tell?: (message: string) => void) {
  const [pending, startTransition] = useTransition();
  const attempt = useAttempt(tell);
  const send = useCallback(
    (...tap: Parameters<typeof attempt>) => startTransition(() => attempt(...tap)),
    [attempt],
  );
  return [pending, send] as const;
}
