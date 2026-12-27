"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";

/** Looks for sales with one country's prices, now and every day from then on. */
export function LookForSales({
  country,
  act,
}: {
  country: string;
  act: (country: string) => Promise<FormState>;
}) {
  const toast = useToast();
  const [pending, send] = useSend();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        send(async () => {
          const result = await act(country);
          if (result?.ok && result.message) toast(result.message);
          return result;
        })
      }
      className={buttonClass("secondary", "px-3 py-1.5")}
    >
      {t(pending ? "sales.looking" : "sales.look")}
    </button>
  );
}
