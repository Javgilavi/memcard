"use client";

import { type ComponentProps, useState } from "react";
import { t } from "@/lib/i18n";
import { Input } from "./primitives";

/**
 * A password field with an eye button that shows or hides what was typed, so a
 * mistyped password can be checked before sending. Back to hidden on every
 * visit; the button never submits the form.
 */
export function PasswordInput(props: Omit<ComponentProps<"input">, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input
        {...props}
        type={shown ? "text" : "password"}
        className={`pr-11 ${props.className ?? ""}`}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-pressed={shown}
        aria-label={shown ? t("auth.hidePassword") : t("auth.showPassword")}
        aria-controls={props.id}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-ink-muted hover:text-ink"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {shown ? null : <path d="M4 4l16 16" />}
        </svg>
      </button>
    </div>
  );
}
