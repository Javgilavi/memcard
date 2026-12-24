"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/actions";
import { todayIso } from "@/lib/format";
import { t } from "@/lib/i18n";
import { RatingInput } from "../game/rating-input";
import { FieldError, Input, Label, Select, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

const STATUSES = ["finished", "playing", "paused", "dropped"] as const;
type SaveStatus = (typeof STATUSES)[number];

export interface SaveFormValues {
  status?: SaveStatus;
  platformId?: string | null;
  startedOn?: string | null;
  finishedOn?: string | null;
  rating?: number | null;
  isReplay?: boolean;
  review?: { body: string; hasSpoilers: boolean } | null;
}

/**
 * The form behind "Save a play" and "Edit save". Defaults are tuned so logging
 * a finished game is: open, tap a rating, save.
 */
export function SaveForm({
  action,
  platforms,
  initial = {},
  onCancel,
  reviewLocked = null,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  platforms: { id: string; name: string }[];
  initial?: SaveFormValues;
  onCancel?: () => void;
  /** Reviews are public: they wait until the email is verified, or a suspension is over. */
  reviewLocked?: "unverified" | "suspended" | null;
}) {
  const [state, formAction] = useActionState(action, null);
  const [status, setStatus] = useState<SaveStatus>(initial.status ?? "finished");
  const errors = state?.fields ?? {};
  const isNew = initial.status === undefined;

  return (
    <form action={formAction} className="space-y-5">
      <fieldset>
        <legend className="text-sm font-semibold">{t("save.status")}</legend>
        <div className="mt-2 grid grid-cols-4 gap-1 rounded-sm border border-line p-1">
          {STATUSES.map((s) => (
            <label
              key={s}
              className={`cursor-pointer rounded-sm px-2 py-2 text-center text-sm font-semibold ${status === s ? "bg-ink text-paper" : "text-ink-muted hover:text-ink"}`}
            >
              <input
                type="radio"
                name="status"
                value={s}
                checked={status === s}
                onChange={() => setStatus(s)}
                className="sr-only"
              />
              {t(`status.${s}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <Label htmlFor="rating-field">{t("save.rating")}</Label>
        <div id="rating-field" className="mt-2">
          <RatingInput name="rating" defaultValue={initial.rating} />
        </div>
        <FieldError message={errors.rating} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="startedOn">{t("save.startedOn")}</Label>
          <Input
            type="date"
            id="startedOn"
            name="startedOn"
            defaultValue={initial.startedOn ?? ""}
            max={todayIso()}
          />
          <FieldError message={errors.startedOn} />
        </div>
        <div>
          <Label htmlFor="finishedOn">{t("save.finishedOn")}</Label>
          <Input
            type="date"
            id="finishedOn"
            name="finishedOn"
            // A new finished save defaults to today; other statuses leave it blank.
            key={isNew ? status : "edit"}
            defaultValue={
              isNew ? (status === "finished" ? todayIso() : "") : (initial.finishedOn ?? "")
            }
            max={todayIso()}
          />
          <FieldError message={errors.finishedOn} />
        </div>
      </div>

      <div className="grid grid-cols-2 items-end gap-3">
        <div>
          <Label htmlFor="platformId">{t("save.platform")}</Label>
          <Select id="platformId" name="platformId" defaultValue={initial.platformId ?? ""}>
            <option value="">{t("save.anyPlatform")}</option>
            {platforms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input
            type="checkbox"
            name="isReplay"
            defaultChecked={initial.isReplay}
            className="size-4 accent-signal"
          />
          {t("save.replay")}
        </label>
      </div>

      {reviewLocked ? (
        <div>
          <p className="text-sm font-semibold">{t("save.review")}</p>
          <p className="mt-1 text-sm text-ink-muted">
            {t(
              reviewLocked === "unverified"
                ? "verify.reviewLocked"
                : initial.review
                  ? "decision.reviewLockedEdit"
                  : "decision.reviewLocked",
            )}
          </p>
          {/* The review they already have goes along unchanged, or saving would remove it. */}
          {initial.review ? (
            <>
              <input type="hidden" name="review" value={initial.review.body} />
              {initial.review.hasSpoilers ? (
                <input type="hidden" name="hasSpoilers" value="on" />
              ) : null}
            </>
          ) : null}
        </div>
      ) : (
        <div>
          <Label htmlFor="review">{t("save.review")}</Label>
          <Textarea
            id="review"
            name="review"
            rows={4}
            placeholder={t("save.reviewPlaceholder")}
            defaultValue={initial.review?.body ?? ""}
          />
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="hasSpoilers"
              defaultChecked={initial.review?.hasSpoilers}
              className="size-4 accent-signal"
            />
            {t("save.spoilers")}
          </label>
          <FieldError message={errors["review.body"]} />
        </div>
      )}

      {state && !state.ok && Object.keys(errors).length === 0 ? (
        <FieldError message={state.message} />
      ) : null}

      <div className="flex justify-end gap-2">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-semibold text-ink-muted"
          >
            {t("save.cancel")}
          </button>
        ) : null}
        <SubmitButton>{t("save.submit")}</SubmitButton>
      </div>
    </form>
  );
}
