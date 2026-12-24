"use client";

import type { ReportReason } from "@memcard/core";
import { type ReactNode, useActionState } from "react";
import type { DraftState, FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Label, Select, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { ReasonOptions } from "./reason-options";

const small = { variant: "secondary", className: "px-3 py-1.5" } as const;

/**
 * What to do about a report: dismiss it, or hide what it's about, with a few words for whoever wrote
 * it (which law it breaks, when that's the reason). A discussion can also be closed to new replies.
 */
export function DecideForm({
  action,
  report,
  hide,
  lock = false,
}: {
  action: (state: DraftState, data: FormData) => Promise<DraftState>;
  report: { id: string; author: string; reason: ReportReason };
  hide: string;
  lock?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const { author, reason } = report;
  const id = `note-${report.id}`;
  const error = state?.ok ? undefined : state?.message;
  return (
    <form action={formAction} className="space-y-3">
      <div>
        <Label htmlFor={id}>
          {reason === "illegal"
            ? t("moderation.hideWhyIllegal", { author })
            : t("moderation.hideNote", { author })}
        </Label>
        <Textarea
          id={id}
          name="note"
          rows={2}
          maxLength={1000}
          defaultValue={state?.draft}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <FieldError id={`${id}-error`} message={error} />
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton {...small} name="decision" value="dismiss">
          {t("community.dismiss")}
        </SubmitButton>
        <SubmitButton {...small} name="decision" value="hide">
          {hide}
        </SubmitButton>
        {lock ? (
          <SubmitButton {...small} name="decision" value="lock">
            {t("community.lock")}
          </SubmitButton>
        ) : null}
      </div>
    </form>
  );
}

/** Answers an appeal: a few words if the moderator likes, and the decision stays or is taken back. */
export function AnswerForm({
  action,
  id,
  author,
}: {
  action: (state: DraftState, data: FormData) => Promise<DraftState>;
  id: string;
  author: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3">
      <div>
        <Label htmlFor={id}>{t("moderation.answerLabel", { author })}</Label>
        <Textarea id={id} name="answer" rows={2} maxLength={1000} defaultValue={state?.draft} />
      </div>
      <FieldError message={state?.ok ? undefined : (state?.fields?.answer ?? state?.message)} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton {...small} name="decision" value="keep">
          {t("moderation.keep")}
        </SubmitButton>
        <SubmitButton {...small} name="decision" value="undo">
          {t("moderation.undo")}
        </SubmitButton>
      </div>
    </form>
  );
}

/** Takes a decision back, or lifts a suspension. */
export function TakeBackForm({
  action,
  children,
}: {
  action: (state: FormState) => Promise<FormState>;
  children: ReactNode;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-1">
      <SubmitButton {...small}>{children}</SubmitButton>
      <FieldError message={state?.ok ? undefined : state?.message} />
    </form>
  );
}

/** Suspends an account, or changes how long it lasts. */
export function SuspendForm({
  action,
  handle,
}: {
  action: (state: DraftState, data: FormData) => Promise<DraftState>;
  handle: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="suspend-reason">{t("community.reportReason")}</Label>
          <Select id="suspend-reason" name="reason" required defaultValue="harassment">
            <ReasonOptions />
          </Select>
        </div>
        <div>
          <Label htmlFor="suspend-days">{t("moderation.suspendDays")}</Label>
          <Select id="suspend-days" name="days" required defaultValue="7">
            <option value="1">{t("moderation.day")}</option>
            <option value="7">{t("moderation.days7")}</option>
            <option value="30">{t("moderation.days30")}</option>
            <option value="open">{t("moderation.open")}</option>
          </Select>
        </div>
      </div>
      <div>
        <Label htmlFor="suspend-note">{t("moderation.suspendNote")}</Label>
        <Textarea
          id="suspend-note"
          name="note"
          rows={3}
          maxLength={1000}
          defaultValue={state?.ok ? "" : state?.draft}
        />
      </div>
      <FieldError message={state?.ok ? undefined : (state?.fields?.note ?? state?.message)} />
      <SubmitButton variant="danger">{t("moderation.suspendButton", { handle })}</SubmitButton>
    </form>
  );
}
