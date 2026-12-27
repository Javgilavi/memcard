"use client";

import { useEffect, useRef } from "react";
import { keepTickedAction } from "@/app/checklists/actions";
import { useToast } from "@/components/ui/toast";
import { useSend } from "@/components/ui/use-send";
import { tn } from "@/lib/i18n";
import { allTicks, forgetTicks } from "./ticks";

/** Gives a player the games they ticked in this browser before they signed in. Shows nothing. */
export function BringTicks({ onBrought }: { onBrought?: (gameIds: string[]) => void }) {
  const toast = useToast();
  const [, send] = useSend();
  const looked = useRef(false);

  useEffect(() => {
    if (looked.current) return;
    looked.current = true;
    const ticked = allTicks();
    if (ticked.length === 0) return;
    send(async () => {
      // Left where they are if this fails: the next visit tries again.
      const kept = await keepTickedAction(ticked).catch(() => null);
      if (!kept?.ok) return;
      forgetTicks();
      onBrought?.(ticked);
      if (kept.added > 0) toast(tn("checklists.brought", kept.added));
    });
  }, [toast, send, onBrought]);

  return null;
}
