"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { t } from "@/lib/i18n";
import { buttonClass } from "./primitives";

export function SubmitButton({
  children,
  variant = "primary",
  pendingLabel = t("save.saving"),
  className = "",
  name,
  value,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary" | "danger";
  pendingLabel?: string;
  className?: string;
  /** For a form with several buttons: which one was pressed. */
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={buttonClass(variant, className)}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
