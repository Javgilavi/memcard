"use client";

import { type ComponentProps, useRef } from "react";
import { useAttempt } from "./use-send";

/**
 * A form that's only its button (Delete, Follow, Move up): when it can't be sent a message says so,
 * and the page stays. Pressing again before the answer doesn't send it twice.
 */
export function ActionForm({
  action,
  ...form
}: Omit<ComponentProps<"form">, "action"> & { action: () => Promise<void> }) {
  const attempt = useAttempt();
  const busy = useRef(false);
  return (
    <form
      {...form}
      action={async () => {
        if (busy.current) return;
        busy.current = true;
        try {
          await attempt(action);
        } finally {
          busy.current = false;
        }
      }}
    />
  );
}
