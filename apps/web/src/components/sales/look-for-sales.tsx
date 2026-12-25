"use client";

import { useTransition } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";

/** Looks for sales with one country's prices, now and every day from then on. */
export function LookForSales({
  country,
  act,
}: {
  country: string;
  act: (country: string) => Promise<FormState>;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await act(country);
          if (result?.message) toast(result.message, result.ok ? "success" : "error");
        })
      }
      className={buttonClass("secondary", "px-3 py-1.5")}
    >
      {t(pending ? "sales.looking" : "sales.look")}
    </button>
  );
}
