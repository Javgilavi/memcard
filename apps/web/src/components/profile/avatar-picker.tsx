"use client";

import { AVATAR_PRESETS, avatarPresetFor, presetImage, presetUrl } from "@memcard/core/avatars";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useToast } from "../ui/toast";
import { Avatar } from "./avatar";

/**
 * Choose a built-in pixel avatar (one tap, saved immediately) or upload a
 * picture from this device. Shows a live preview of the current choice.
 */
export function AvatarPicker({
  user,
  choosePreset,
  upload,
}: {
  user: { name: string; image: string | null };
  choosePreset: (image: string) => Promise<FormState>;
  upload: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const toast = useToast();
  const [current, setCurrent] = useState(user.image);
  const [pending, startTransition] = useTransition();
  const [uploadState, uploadAction] = useActionState(upload, null);
  const [fileName, setFileName] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (uploadState?.ok) {
      toast(t("settings.avatarSaved"));
      form.current?.reset();
      setFileName(null);
    }
  }, [uploadState, toast]);

  // The server has the final say after an upload; keep the preview in sync.
  useEffect(() => setCurrent(user.image), [user.image]);

  function pick(image: string) {
    const previous = current;
    setCurrent(image);
    startTransition(async () => {
      const result = await choosePreset(image);
      if (result?.ok) toast(t("settings.avatarSaved"));
      else {
        setCurrent(previous);
        toast(result?.message ?? t("errors.generic"), "error");
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        {/* A new key each time, so the picture you chose lands with a little bounce. */}
        <Avatar
          key={current}
          user={{ name: user.name, image: current }}
          size={88}
          className={current === user.image ? "" : "avatar-land"}
          named
        />
        <p className="text-sm text-ink-muted">{t("settings.avatarHint")}</p>
      </div>

      <fieldset disabled={pending}>
        <legend className="mb-2 text-sm font-semibold">{t("settings.avatarPresets")}</legend>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-9">
          {AVATAR_PRESETS.map((preset) => {
            const image = presetImage(preset.id);
            const selected = avatarPresetFor(current)?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => pick(image)}
                aria-pressed={selected}
                aria-label={preset.label}
                title={preset.label}
                className={`avatar-choice rounded-[5px] border-2 p-0.5 ${
                  selected ? "border-signal" : "border-transparent hover:border-line"
                }`}
              >
                {/* biome-ignore lint/performance/noImgElement: a 1 KB SVG */}
                <img
                  src={presetUrl(preset)}
                  alt=""
                  width={64}
                  height={64}
                  className="notch-sm block aspect-square h-auto w-full rounded-[3px]"
                />
              </button>
            );
          })}
        </div>
      </fieldset>

      <form ref={form} action={uploadAction} className="flex flex-wrap items-center gap-3">
        <label className="cursor-pointer rounded-sm border border-line bg-surface px-3 py-2 text-sm font-semibold hover:border-ink-muted">
          {t("settings.avatarUpload")}
          <input
            type="file"
            name="avatar"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            className="sr-only"
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
          />
        </label>
        {fileName ? (
          <>
            <span className="max-w-48 truncate font-mono text-xs text-ink-muted">{fileName}</span>
            <SubmitButton variant="primary" pendingLabel={t("settings.avatarUploading")}>
              {t("settings.avatarUse")}
            </SubmitButton>
          </>
        ) : null}
      </form>
      <FieldError message={uploadState && !uploadState.ok ? uploadState.message : undefined} />
    </div>
  );
}
